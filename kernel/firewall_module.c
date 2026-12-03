/* Prefix every message in this file with the module name, so the whole
 * firewall's output is greppable as `dmesg | grep firewall_module`.
 * Must be defined before any header that pulls in printk.
 */
#define pr_fmt(fmt) KBUILD_MODNAME ": " fmt

#include <linux/module.h>
#include <linux/init.h>
#include <linux/kernel.h>
#include <linux/netfilter.h>
#include <linux/netfilter_ipv4.h>
#include <linux/skbuff.h>
#include <linux/ip.h>
#include <linux/inet.h>
#include <net/genetlink.h>
#include "firewall_protocol.h"

#define MAX_BLOCKED_IPS 16

/* Human-readable rules, parsed into __be32 once at load time so the hot path
 * only ever compares integers. Each list is capped at MAX_BLOCKED_IPS, which
 * firewall_module_init() enforces at build time.
 */
static const char * const blocked_source_strs[] = { "8.8.8.8" };
static __be32 blocked_sources[MAX_BLOCKED_IPS];
static int num_blocked_sources;

static const char * const blocked_dest_strs[] = { "192.168.56.101" };
static __be32 blocked_destinations[MAX_BLOCKED_IPS];
static int num_blocked_destinations;

/* Both addresses are compared in network byte order, so no conversion is
 * needed here. An empty list (count of zero) never enters the loop and so
 * matches nothing, which is what makes a blocklist of zero addresses accept
 * everything rather than reject it.
 */
static bool ip_in_list(__be32 addr, const __be32 *list, int count)
{
    int index;

    for (index = 0; index < count; index++) {
        if (list[index] == addr) {
            return true;
        }
    }

    return false;
}

static unsigned int firewall_hook_func(void *priv, struct sk_buff *skb, const struct nf_hook_state *state)
{
    struct iphdr *iph;

    /* Make sure a full IPv4 header is readable at skb->data before touching
     * any of its fields. A truncated or non-linear packet may report a large
     * skb->len while holding fewer bytes in its linear area, so length alone
     * is not enough. If the header cannot be read safely, accept and move on.
     */
    if (!pskb_may_pull(skb, sizeof(struct iphdr))) {
        return NF_ACCEPT;
    }

    iph = ip_hdr(skb);

    if (ip_in_list(iph->saddr, blocked_sources, num_blocked_sources)) {
        pr_info_ratelimited("dropped packet from %pI4\n", &iph->saddr);
        return NF_DROP;
    }

    if (ip_in_list(iph->daddr, blocked_destinations, num_blocked_destinations)) {
        pr_info_ratelimited("dropped packet to %pI4\n", &iph->daddr);
        return NF_DROP;
    }

    pr_info_ratelimited("src=%pI4 dst=%pI4\n", &iph->saddr, &iph->daddr);

    return NF_ACCEPT;
}

/* NF_IP_PRI_FIRST places this hook ahead of connection tracking and the nat
 * and mangle tables, so packets are inspected as they arrive rather than after
 * another subsystem has rewritten their addresses.
 */
static struct nf_hook_ops firewall_hook = {
    .hook     = firewall_hook_func,
    .pf       = NFPROTO_IPV4,
    .hooknum  = NF_INET_PRE_ROUTING,
    .priority = NF_IP_PRI_FIRST,
};

static int __init firewall_module_init(void)
{
    int ret;
    int index;

    /* Fail the build, not a packet, if either hardcoded list outgrows the
     * fixed arrays it is parsed into.
     */
    BUILD_BUG_ON(ARRAY_SIZE(blocked_source_strs) > MAX_BLOCKED_IPS);
    BUILD_BUG_ON(ARRAY_SIZE(blocked_dest_strs) > MAX_BLOCKED_IPS);
    /* The shared protocol header must compile kernel-side, and the family
     * name must fit a Generic Netlink name.
     */
    BUILD_BUG_ON(sizeof(FIREWALL_GENL_FAMILY_NAME) > GENL_NAMSIZ);

    num_blocked_sources = ARRAY_SIZE(blocked_source_strs);
    for (index = 0; index < num_blocked_sources; index++) {
        blocked_sources[index] = in_aton(blocked_source_strs[index]);
    }

    num_blocked_destinations = ARRAY_SIZE(blocked_dest_strs);
    for (index = 0; index < num_blocked_destinations; index++) {
        blocked_destinations[index] = in_aton(blocked_dest_strs[index]);
    }

    ret = nf_register_net_hook(&init_net, &firewall_hook);
    if (ret) {
        pr_err("failed to register netfilter hook: %d\n", ret);
        return ret;
    }

    pr_info("hello world\n");
    pr_info("loaded\n");
    return 0;
}

static void __exit firewall_module_exit(void)
{
    nf_unregister_net_hook(&init_net, &firewall_hook);
    pr_info("unloaded\n");
}

module_init(firewall_module_init);
module_exit(firewall_module_exit);
MODULE_LICENSE("GPL");
MODULE_AUTHOR("Noam Mazouz");
MODULE_DESCRIPTION("A simple firewall module");
MODULE_VERSION("0.3");