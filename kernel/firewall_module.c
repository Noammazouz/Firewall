// SPDX-License-Identifier: GPL-2.0
/*
 * firewall_module.c - Netfilter IPv4 packet filter driven by a runtime
 * ruleset.
 *
 * The module enforces one "active ruleset": three sorted lists of blocked
 * IPv4 addresses (by direction: any, source only, destination only) and a
 * sorted list of blocked destination ports. It starts with an
 * empty set, which accepts everything. The set is replaced as a whole: a new
 * one is built and validated first, then swapped in under RCU, so the packet
 * path never sees a half-built set. Nothing here does HTTP, JSON, file or
 * database work; that belongs to the user-space agent.
 *
 * User space replaces the set with one Generic Netlink command,
 * FIREWALL_CMD_REPLACE_RULES (contract: firewall_protocol.h). The handler
 * validates the whole message before it allocates anything, and a rejected
 * message leaves the active set untouched.
 */

/* Prefix every message in this file with the module name, so the whole
 * firewall's output is greppable as `dmesg | grep firewall_module`.
 * Must be defined before any header that pulls in printk.
 */
#define pr_fmt(fmt) KBUILD_MODNAME ": " fmt

#include <linux/module.h>
#include <linux/init.h>
#include <linux/kernel.h>
#include <linux/types.h>
#include <linux/cache.h>
#include <linux/bug.h>
#include <linux/netlink.h>
#include <linux/netfilter.h>
#include <linux/netfilter_ipv4.h>
#include <linux/skbuff.h>
#include <linux/ip.h>
#include <linux/in.h>
#include <linux/slab.h>
#include <linux/mutex.h>
#include <linux/rcupdate.h>
#include <linux/sort.h>
#include <linux/bsearch.h>
#include <net/ip.h>
#include <net/netlink.h>
#include <net/genetlink.h>
#include "firewall_protocol.h"

/*
 * One immutable snapshot of the rules. Once published it is never modified;
 * a change means building a new one and swapping the pointer.
 */
struct firewall_ruleset {
	u32 generation;		/* 0 = the empty set installed at load */
	u32 n_ips_any, n_ips_src, n_ips_dst, n_ports;
	__be32 *ips_any;	/* sorted, NULL if n_ips_any == 0 */
	__be32 *ips_src;	/* sorted, NULL if n_ips_src == 0 */
	__be32 *ips_dst;	/* sorted, NULL if n_ips_dst == 0 */
	u16 *ports;		/* sorted, host order, NULL if n_ports == 0 */
};

/* Which of the four arrays a parsed rule goes into. Kernel-internal: never on
 * the wire, so it is not in firewall_protocol.h.
 */
enum firewall_set {
	FIREWALL_SET_IP_ANY,
	FIREWALL_SET_IP_SRC,
	FIREWALL_SET_IP_DST,
	FIREWALL_SET_PORT,
};

/* The first four bytes of both a TCP and a UDP header. */
struct firewall_l4_ports {
	__be16 source;
	__be16 dest;
};

static struct firewall_ruleset __rcu *active_ruleset;
static DEFINE_MUTEX(ruleset_lock);	/* serialises writers; readers never take it */
static u32 ruleset_generation;		/* protected by ruleset_lock */

/* Comparators shared by sort() and bsearch() so the two can never disagree. */
static int firewall_cmp_ip(const void *a, const void *b)
{
	u32 x = (__force u32)*(const __be32 *)a;
	u32 y = (__force u32)*(const __be32 *)b;

	return cmp_int(x, y);
}

static int firewall_cmp_port(const void *a, const void *b)
{
	u16 x = *(const u16 *)a;
	u16 y = *(const u16 *)b;

	return cmp_int(x, y);
}

/* Frees a set no reader can still see (never published, or past a grace
 * period). NULL-safe.
 */
static void firewall_ruleset_free(struct firewall_ruleset *rs)
{
	if (!rs)
		return;
	kvfree(rs->ips_any);
	kvfree(rs->ips_src);
	kvfree(rs->ips_dst);
	kvfree(rs->ports);
	kfree(rs);
}

/*
 * Returns a zeroed ruleset with room for n_any / n_src / n_dst IP entries and
 * n_ports port entries, or NULL (over the cap or out of memory; nothing is
 * leaked). FIREWALL_MAX_RULES caps the TOTAL. The caller fills the arrays and
 * then calls firewall_ruleset_finalize().
 */
static struct firewall_ruleset *firewall_ruleset_alloc(u32 n_any, u32 n_src,
						       u32 n_dst, u32 n_ports)
{
	const u32 max_rules = FIREWALL_MAX_RULES;
	struct firewall_ruleset *rs;

	/* Each term is checked first, so the four-term sum below is at most
	 * 4 * 1024 and cannot wrap a u32.
	 */
	if (n_any > max_rules || n_src > max_rules || n_dst > max_rules ||
	    n_ports > max_rules ||
	    n_any + n_src + n_dst + n_ports > max_rules)
		return NULL;

	rs = kzalloc(sizeof(*rs), GFP_KERNEL);
	if (!rs)
		return NULL;

	if (n_any) {
		rs->ips_any = kvmalloc_array(n_any, sizeof(*rs->ips_any),
					     GFP_KERNEL);
		if (!rs->ips_any)
			goto fail;
	}
	if (n_src) {
		rs->ips_src = kvmalloc_array(n_src, sizeof(*rs->ips_src),
					     GFP_KERNEL);
		if (!rs->ips_src)
			goto fail;
	}
	if (n_dst) {
		rs->ips_dst = kvmalloc_array(n_dst, sizeof(*rs->ips_dst),
					     GFP_KERNEL);
		if (!rs->ips_dst)
			goto fail;
	}
	if (n_ports) {
		rs->ports = kvmalloc_array(n_ports, sizeof(*rs->ports),
					   GFP_KERNEL);
		if (!rs->ports)
			goto fail;
	}
	rs->n_ips_any = n_any;
	rs->n_ips_src = n_src;
	rs->n_ips_dst = n_dst;
	rs->n_ports = n_ports;
	return rs;

fail:
	firewall_ruleset_free(rs);	/* kvfree(NULL) is fine */
	return NULL;
}

/*
 * Sort all four arrays so lookups can bsearch(). Called once, before the set
 * is published; the set is still private to the caller, so no locking.
 * Used by the Netlink handler and the self-test.
 */
static void firewall_ruleset_finalize(struct firewall_ruleset *rs)
{
	if (rs->n_ips_any)
		sort(rs->ips_any, rs->n_ips_any, sizeof(*rs->ips_any),
		     firewall_cmp_ip, NULL);
	if (rs->n_ips_src)
		sort(rs->ips_src, rs->n_ips_src, sizeof(*rs->ips_src),
		     firewall_cmp_ip, NULL);
	if (rs->n_ips_dst)
		sort(rs->ips_dst, rs->n_ips_dst, sizeof(*rs->ips_dst),
		     firewall_cmp_ip, NULL);
	if (rs->n_ports)
		sort(rs->ports, rs->n_ports, sizeof(*rs->ports),
		     firewall_cmp_port, NULL);
}

/*
 * Make new_rs the active set and free the old one. Cannot fail.
 *
 * We wait with synchronize_rcu() rather than call_rcu()/kfree_rcu(): the set
 * is three separate allocations, the writer runs in process context, and
 * replacements are rare (one per poll). Waiting in the writer is the simplest
 * correct way to know no packet still reads the old set.
 *
 * Process context only: takes a mutex and sleeps in synchronize_rcu().
 */
static void firewall_ruleset_install(struct firewall_ruleset *new_rs)
{
	struct firewall_ruleset *old;
	u32 generation, n_any, n_src, n_dst, n_ports;

	mutex_lock(&ruleset_lock);
	new_rs->generation = ++ruleset_generation;
	/* Copy for the log line: once published, another writer may replace
	 * and free new_rs, so it must not be touched after the unlock.
	 */
	generation = new_rs->generation;
	n_any = new_rs->n_ips_any;
	n_src = new_rs->n_ips_src;
	n_dst = new_rs->n_ips_dst;
	n_ports = new_rs->n_ports;
	old = rcu_replace_pointer(active_ruleset, new_rs,
				  lockdep_is_held(&ruleset_lock));
	mutex_unlock(&ruleset_lock);

	synchronize_rcu();
	firewall_ruleset_free(old);

	pr_info("ruleset installed: generation %u, %u ip (%u any, %u src, %u dst), %u port\n",
		generation, n_any + n_src + n_dst, n_any, n_src, n_dst, n_ports);
}

/* Atomic context (RCU read side): no sleeping, no allocation.
 * bsearch one sorted address set.
 */
static bool firewall_match_addr(const __be32 *set, u32 n, __be32 addr)
{
	if (!n)
		return false;
	return bsearch(&addr, set, n, sizeof(*set), firewall_cmp_ip) != NULL;
}

/* Which IP set matched a packet; the order only decides what the log names. */
enum firewall_ip_hit {
	FIREWALL_IP_HIT_NONE,
	FIREWALL_IP_HIT_SRC,
	FIREWALL_IP_HIT_DST,
	FIREWALL_IP_HIT_ANY,
};

/*
 * The IP verdict for one packet, shared by the hook and the self-test.
 * Atomic context (RCU read side): no sleeping, no allocation. Returns the
 * first hit of: source in src, destination in dst, either in any.
 */
static enum firewall_ip_hit firewall_ip_match(const struct firewall_ruleset *rs,
					      __be32 saddr, __be32 daddr)
{
	if (firewall_match_addr(rs->ips_src, rs->n_ips_src, saddr))
		return FIREWALL_IP_HIT_SRC;
	if (firewall_match_addr(rs->ips_dst, rs->n_ips_dst, daddr))
		return FIREWALL_IP_HIT_DST;
	if (firewall_match_addr(rs->ips_any, rs->n_ips_any, saddr) ||
	    firewall_match_addr(rs->ips_any, rs->n_ips_any, daddr))
		return FIREWALL_IP_HIT_ANY;
	return FIREWALL_IP_HIT_NONE;
}

/* Name of the matching set, for the drop log line. */
static const char *firewall_ip_hit_name(enum firewall_ip_hit hit)
{
	switch (hit) {
	case FIREWALL_IP_HIT_SRC:
		return "src";
	case FIREWALL_IP_HIT_DST:
		return "dst";
	case FIREWALL_IP_HIT_ANY:
		return "any";
	case FIREWALL_IP_HIT_NONE:
		break;
	}
	return "none";
}

/* Atomic context (RCU read side). @port is in host byte order. */
static bool firewall_match_port(const struct firewall_ruleset *rs, u16 port)
{
	if (!rs->n_ports)
		return false;
	return bsearch(&port, rs->ports, rs->n_ports, sizeof(*rs->ports),
		       firewall_cmp_port) != NULL;
}

static unsigned int firewall_hook_func(void *priv, struct sk_buff *skb,
				       const struct nf_hook_state *state)
{
	unsigned int verdict = NF_ACCEPT;
	const struct firewall_ruleset *rs;
	const struct firewall_l4_ports *l4;
	struct firewall_l4_ports l4_copy;
	const struct iphdr *iph;
	enum firewall_ip_hit hit;

	/* Make sure a full IPv4 header is readable at skb->data before touching
	 * any of its fields. A truncated or non-linear packet may report a large
	 * skb->len while holding fewer bytes in its linear area, so length alone
	 * is not enough. If the header cannot be read safely, accept and move on
	 * (fail-open, unchanged from stage 11).
	 */
	if (!pskb_may_pull(skb, sizeof(struct iphdr)))
		return NF_ACCEPT;

	iph = ip_hdr(skb);

	/* A header shorter than 20 bytes is malformed; the IP stack drops it. */
	if (iph->ihl < 5)
		return NF_ACCEPT;

	rcu_read_lock();
	rs = rcu_dereference(active_ruleset);
	if (!rs)
		goto out;

	/* IP rule: drop if the source is in src or any, or the destination is
	 * in dst or any.
	 */
	hit = firewall_ip_match(rs, iph->saddr, iph->daddr);
	if (hit != FIREWALL_IP_HIT_NONE) {
		pr_info_ratelimited("dropped %pI4 -> %pI4 (ip rule: %s)\n",
				    &iph->saddr, &iph->daddr,
				    firewall_ip_hit_name(hit));
		verdict = NF_DROP;
		goto out;
	}

	/* Port rule: only TCP/UDP, and never a non-first fragment (it carries
	 * no transport header). skb_header_pointer() copes with a header that
	 * is not in the linear area and returns NULL when the packet is too
	 * short, in which case there is no match.
	 */
	if ((iph->protocol == IPPROTO_TCP || iph->protocol == IPPROTO_UDP) &&
	    !(iph->frag_off & htons(IP_OFFSET))) {
		l4 = skb_header_pointer(skb,
					skb_network_offset(skb) +
					(int)iph->ihl * 4,
					sizeof(l4_copy), &l4_copy);
		if (l4 && firewall_match_port(rs, ntohs(l4->dest))) {
			pr_info_ratelimited("dropped %pI4 -> %pI4 dport %u (port rule)\n",
					    &iph->saddr, &iph->daddr,
					    (unsigned int)ntohs(l4->dest));
			verdict = NF_DROP;
		}
	}

out:
	rcu_read_unlock();
	return verdict;
}

/* The same function runs at two points:
 *
 * The PRE_ROUTING point sees packets arriving at this machine.
 * The LOCAL_OUT point sees packets this machine itself sends; only there can
 * a "dst" rule stop our own traffic to an address.
 *
 * The first-priority value places both ahead of connection tracking and the
 * nat and mangle tables, so packets are inspected before another subsystem has
 * rewritten their addresses.
 *
 * Side effects of the second hook:
 * - an "any" rule now blocks outgoing packets at once (the sender gets
 *   EPERM), not only the replies coming back;
 * - port rules also apply to our own outgoing packets to that destination
 *   port, so a port rule on the API's port cuts the agent off from the API;
 * - loopback traffic passes the function twice (LOCAL_OUT, then
 *   PRE_ROUTING on lo) with the same verdict both times.
 */
static struct nf_hook_ops firewall_hooks[] = {
	{
		.hook     = firewall_hook_func,
		.pf       = NFPROTO_IPV4,
		.hooknum  = NF_INET_PRE_ROUTING,
		.priority = NF_IP_PRI_FIRST,
	},
	{
		.hook     = firewall_hook_func,
		.pf       = NFPROTO_IPV4,
		.hooknum  = NF_INET_LOCAL_OUT,
		.priority = NF_IP_PRI_FIRST,
	},
};

/*
 * Generic Netlink: FIREWALL_CMD_REPLACE_RULES.
 *
 * The genetlink core parses the top-level attributes against
 * firewall_attr_policy (strict: unknown types, bad lengths and trailing
 * bytes are rejected) before the handler runs, and the nested-array policy
 * validates every entry's payload. It does NOT check an entry's own
 * attribute type or count the entries, so the handler does both.
 */
static const struct nla_policy firewall_rule_policy[FIREWALL_RULE_ATTR_MAX + 1] = {
	[FIREWALL_RULE_ATTR_ID]   = { .type = NLA_U32 },
	[FIREWALL_RULE_ATTR_TYPE] = NLA_POLICY_RANGE(NLA_U8, FIREWALL_RULE_TYPE_IP,
						     FIREWALL_RULE_TYPE_MAX),
	[FIREWALL_RULE_ATTR_IPV4] = { .type = NLA_BE32 },
	[FIREWALL_RULE_ATTR_PORT] = NLA_POLICY_MIN(NLA_U16, FIREWALL_PORT_MIN),
	[FIREWALL_RULE_ATTR_DIRECTION] = NLA_POLICY_RANGE(NLA_U8, FIREWALL_DIR_ANY,
							  FIREWALL_DIR_DST),
};

static const struct nla_policy firewall_attr_policy[FIREWALL_ATTR_MAX + 1] = {
	[FIREWALL_ATTR_RULE_COUNT] = NLA_POLICY_MAX(NLA_U32, FIREWALL_MAX_RULES),
	[FIREWALL_ATTR_RULES]      = NLA_POLICY_NESTED_ARRAY(firewall_rule_policy),
};

/*
 * Parse one entry of FIREWALL_ATTR_RULES into tb and check that its fields
 * match its type. Returns the enum firewall_set the rule belongs in (an IP
 * rule's direction picks its set; a missing direction means ANY), or a
 * negative errno. Allocates nothing; extack may be NULL.
 */
static int firewall_parse_rule(const struct nlattr *entry, struct nlattr **tb,
			       struct netlink_ext_ack *extack)
{
	u8 type;
	int err;

	if (nla_type(entry) != FIREWALL_RULES_ATTR_RULE) {
		NL_SET_ERR_MSG(extack, "rule entry has the wrong attribute type");
		return -EINVAL;
	}

	/* Strict: NLA_F_NESTED required, unknown types / trailing bytes
	 * rejected, every field checked against firewall_rule_policy.
	 */
	err = nla_parse_nested(tb, FIREWALL_RULE_ATTR_MAX, entry,
			       firewall_rule_policy, extack);
	if (err)
		return err;

	if (!tb[FIREWALL_RULE_ATTR_ID] || !tb[FIREWALL_RULE_ATTR_TYPE]) {
		NL_SET_ERR_MSG(extack, "rule id and type are mandatory");
		return -EINVAL;
	}

	type = nla_get_u8(tb[FIREWALL_RULE_ATTR_TYPE]);
	if (type == FIREWALL_RULE_TYPE_IP &&
	    tb[FIREWALL_RULE_ATTR_IPV4] && !tb[FIREWALL_RULE_ATTR_PORT]) {
		if (!tb[FIREWALL_RULE_ATTR_DIRECTION])
			return FIREWALL_SET_IP_ANY;
		/* The policy already limits it to ANY..DST; this switch is the
		 * explicit check, and its default is never reached in practice.
		 */
		switch (nla_get_u8(tb[FIREWALL_RULE_ATTR_DIRECTION])) {
		case FIREWALL_DIR_ANY:
			return FIREWALL_SET_IP_ANY;
		case FIREWALL_DIR_SRC:
			return FIREWALL_SET_IP_SRC;
		case FIREWALL_DIR_DST:
			return FIREWALL_SET_IP_DST;
		default:
			NL_SET_ERR_MSG(extack, "rule direction out of range");
			return -EINVAL;
		}
	}
	if (type == FIREWALL_RULE_TYPE_PORT &&
	    tb[FIREWALL_RULE_ATTR_PORT] && !tb[FIREWALL_RULE_ATTR_IPV4]) {
		if (tb[FIREWALL_RULE_ATTR_DIRECTION]) {
			NL_SET_ERR_MSG(extack,
				       "direction is only valid on ip rules");
			return -EINVAL;
		}
		return FIREWALL_SET_PORT;
	}

	NL_SET_ERR_MSG(extack, "rule fields do not match its type");
	return -EINVAL;
}

/*
 * Replace the active ruleset with the one in the message, or change nothing.
 *
 * Process context: genetlink runs doit from the sender's sendmsg() with
 * cb_lock held for reading (a sleeping rwsem), so GFP_KERNEL allocation,
 * the mutex and synchronize_rcu() in firewall_ruleset_install() are allowed.
 */
static int firewall_genl_replace_rules(struct sk_buff *skb,
				       struct genl_info *info)
{
	struct nlattr *tb[FIREWALL_RULE_ATTR_MAX + 1];
	struct firewall_ruleset *rs;
	const struct nlattr *entry;
	struct nlattr *rules;
	u32 count, seen = 0, n_ports = 0, p = 0;
	u32 n_any = 0, n_src = 0, n_dst = 0, a = 0, s = 0, d = 0;
	int rem, ret;

	/* Pass 1: validate and count. Nothing is allocated until it ends. */
	if (info->genlhdr->version != FIREWALL_GENL_VERSION) {
		NL_SET_ERR_MSG(info->extack, "unsupported protocol version");
		ret = -EINVAL;
		goto reject_version;
	}

	if (GENL_REQ_ATTR_CHECK(info, FIREWALL_ATTR_RULE_COUNT)) {
		ret = -EINVAL;
		goto reject_count;
	}
	/* The policy already capped it at FIREWALL_MAX_RULES. */
	count = nla_get_u32(info->attrs[FIREWALL_ATTR_RULE_COUNT]);

	rules = info->attrs[FIREWALL_ATTR_RULES];
	if (count && !rules) {
		NL_SET_ERR_MSG(info->extack, "rule count > 0 but no rules");
		ret = -EINVAL;
		goto reject_rules;
	}

	if (rules) {
		/* count == 0 with entries is caught by the first iteration. */
		nla_for_each_nested(entry, rules, rem) {
			if (seen == count) {	/* an entry remains past count */
				NL_SET_ERR_MSG(info->extack,
					       "more rule entries than rule count");
				ret = -EINVAL;
				goto reject_rules;
			}
			ret = firewall_parse_rule(entry, tb, info->extack);
			if (ret < 0)
				goto reject_rules;
			seen++;
			switch (ret) {
			case FIREWALL_SET_IP_ANY:
				n_any++;
				break;
			case FIREWALL_SET_IP_SRC:
				n_src++;
				break;
			case FIREWALL_SET_IP_DST:
				n_dst++;
				break;
			default:
				n_ports++;
				break;
			}
		}
		if (rem != 0) {
			NL_SET_ERR_MSG(info->extack,
				       "trailing bytes after the rule entries");
			ret = -EINVAL;
			goto reject_rules;
		}
	}

	/* seen <= count <= FIREWALL_MAX_RULES, so the sum cannot wrap. */
	if (n_any + n_src + n_dst + n_ports != count) {
		NL_SET_ERR_MSG(info->extack, "rule count does not match entries");
		ret = -EINVAL;
		goto reject_rules;
	}

	/* Allocate: the shape is now known to be valid. */
	rs = firewall_ruleset_alloc(n_any, n_src, n_dst, n_ports);
	if (!rs) {
		ret = -ENOMEM;
		goto reject_alloc;
	}

	/* Pass 2: fill. Pass 1 guarantees the shape; the index checks are
	 * defence in depth and must never fire.
	 */
	if (rules) {
		nla_for_each_nested(entry, rules, rem) {
			ret = firewall_parse_rule(entry, tb, NULL);
			if (ret == FIREWALL_SET_IP_ANY) {
				if (WARN_ON_ONCE(a >= n_any))
					goto reject_fill;
				rs->ips_any[a++] =
					nla_get_be32(tb[FIREWALL_RULE_ATTR_IPV4]);
			} else if (ret == FIREWALL_SET_IP_SRC) {
				if (WARN_ON_ONCE(s >= n_src))
					goto reject_fill;
				rs->ips_src[s++] =
					nla_get_be32(tb[FIREWALL_RULE_ATTR_IPV4]);
			} else if (ret == FIREWALL_SET_IP_DST) {
				if (WARN_ON_ONCE(d >= n_dst))
					goto reject_fill;
				rs->ips_dst[d++] =
					nla_get_be32(tb[FIREWALL_RULE_ATTR_IPV4]);
			} else if (ret == FIREWALL_SET_PORT) {
				if (WARN_ON_ONCE(p >= n_ports))
					goto reject_fill;
				rs->ports[p++] =
					nla_get_u16(tb[FIREWALL_RULE_ATTR_PORT]);
			} else {
				WARN_ON_ONCE(1);
				goto reject_fill;
			}
		}
	}
	if (WARN_ON_ONCE(a != n_any || s != n_src || d != n_dst ||
			 p != n_ports))
		goto reject_fill;

	/* Install: cannot fail; frees the old set after a grace period. */
	firewall_ruleset_finalize(rs);
	firewall_ruleset_install(rs);
	return 0;

reject_fill:
	firewall_ruleset_free(rs);	/* never published */
	ret = -EINVAL;
	pr_warn_ratelimited("replace rejected (fill): %d\n", ret);
	return ret;
reject_alloc:
	pr_warn_ratelimited("replace rejected (alloc): %d\n", ret);
	return ret;
reject_rules:
	pr_warn_ratelimited("replace rejected (rules): %d\n", ret);
	return ret;
reject_count:
	pr_warn_ratelimited("replace rejected (count): %d\n", ret);
	return ret;
reject_version:
	pr_warn_ratelimited("replace rejected (version): %d\n", ret);
	return ret;
}

static const struct genl_small_ops firewall_genl_ops[] = {
	{
		.cmd	= FIREWALL_CMD_REPLACE_RULES,
		.doit	= firewall_genl_replace_rules,
		.flags	= GENL_ADMIN_PERM,	/* CAP_NET_ADMIN in init_user_ns */
	},
};

static struct genl_family firewall_genl_family __ro_after_init = {
	.name		= FIREWALL_GENL_FAMILY_NAME,
	.version	= FIREWALL_GENL_VERSION,
	.maxattr	= FIREWALL_ATTR_MAX,
	.policy		= firewall_attr_policy,
	.module		= THIS_MODULE,
	.small_ops	= firewall_genl_ops,
	.n_small_ops	= ARRAY_SIZE(firewall_genl_ops),
	.netnsok	= false,	/* init_net only, like the hook */
	/* include/net/genetlink.h (v7.0): "first operation for which reserved
	 * fields of the header can be validated and policies are required;
	 * new families should leave this field at zero". With 0 every command
	 * (REPLACE_RULES included) is parsed with NL_VALIDATE_STRICT and gets
	 * its genlmsghdr.reserved and nlmsg_flags checked.
	 */
	.resv_start_op	= 0,
};

#ifdef FIREWALL_SELFTEST
/*
 * Build-time self-test (make SELFTEST=1): exercises alloc / finalize / match
 * on private rulesets, never touching the active one.
 */
static int selftest_cases;

#define ST_CHECK(cond, name)						\
	do {								\
		if (!(cond)) {						\
			pr_err("selftest failed: %s\n", name);		\
			ret = -EINVAL;					\
			goto out;					\
		}							\
		selftest_cases++;					\
	} while (0)

#define ST_IP(a, b, c, d) \
	cpu_to_be32(((u32)(a) << 24) | ((u32)(b) << 16) | ((u32)(c) << 8) | (u32)(d))

static struct firewall_ruleset *selftest_build(const __be32 *any, u32 n_any,
					       const __be32 *src, u32 n_src,
					       const __be32 *dst, u32 n_dst,
					       const u16 *ports, u32 n_ports)
{
	struct firewall_ruleset *rs;

	rs = firewall_ruleset_alloc(n_any, n_src, n_dst, n_ports);
	if (!rs)
		return NULL;
	if (n_any)
		memcpy(rs->ips_any, any, n_any * sizeof(*any));
	if (n_src)
		memcpy(rs->ips_src, src, n_src * sizeof(*src));
	if (n_dst)
		memcpy(rs->ips_dst, dst, n_dst * sizeof(*dst));
	if (n_ports)
		memcpy(rs->ports, ports, n_ports * sizeof(*ports));
	firewall_ruleset_finalize(rs);
	return rs;
}

static int __init firewall_selftest(void)
{
	const __be32 unsorted[] = {
		ST_IP(8, 8, 8, 8), ST_IP(1, 1, 1, 1), ST_IP(255, 255, 255, 255),
		ST_IP(0, 0, 0, 0), ST_IP(192, 168, 56, 1),
	};
	const __be32 dups[] = { ST_IP(8, 8, 8, 8), ST_IP(8, 8, 8, 8) };
	const u16 ports[] = { 65535, 1, 5555, 22 };
	/* A, B, C for the direction cases */
	const __be32 ip_a[] = { ST_IP(1, 1, 1, 1) };
	const __be32 ip_b[] = { ST_IP(8, 8, 4, 4) };
	const __be32 ip_c[] = { ST_IP(9, 9, 9, 9) };
	struct firewall_ruleset *rs = NULL;
	__be32 *many = NULL;
	u32 i;
	int ret = 0;

	/* empty set matches nothing */
	rs = selftest_build(NULL, 0, NULL, 0, NULL, 0, NULL, 0);
	ST_CHECK(rs, "empty alloc");
	ST_CHECK(!firewall_match_addr(rs->ips_any, rs->n_ips_any, ST_IP(0, 0, 0, 0)),
		 "empty ip 0.0.0.0");
	ST_CHECK(!firewall_match_addr(rs->ips_any, rs->n_ips_any,
				      ST_IP(255, 255, 255, 255)),
		 "empty ip 255.255.255.255");
	ST_CHECK(!firewall_match_port(rs, 1), "empty port 1");
	ST_CHECK(!firewall_match_port(rs, 65535), "empty port 65535");
	firewall_ruleset_free(rs);
	rs = NULL;

	/* unsorted IPs all match after finalize */
	rs = selftest_build(unsorted, ARRAY_SIZE(unsorted), NULL, 0, NULL, 0,
			    NULL, 0);
	ST_CHECK(rs, "unsorted alloc");
	for (i = 0; i < ARRAY_SIZE(unsorted); i++)
		ST_CHECK(firewall_match_addr(rs->ips_any, rs->n_ips_any, unsorted[i]),
			 "unsorted ip match");
	ST_CHECK(!firewall_match_addr(rs->ips_any, rs->n_ips_any, ST_IP(8, 8, 4, 4)),
		 "unsorted 8.8.4.4");
	ST_CHECK(!firewall_match_addr(rs->ips_any, rs->n_ips_any, ST_IP(1, 1, 1, 2)),
		 "unsorted 1.1.1.2");
	firewall_ruleset_free(rs);
	rs = NULL;

	/* duplicates still match; a neighbour does not */
	rs = selftest_build(dups, ARRAY_SIZE(dups), NULL, 0, NULL, 0, NULL, 0);
	ST_CHECK(rs, "dups alloc");
	ST_CHECK(firewall_match_addr(rs->ips_any, rs->n_ips_any, ST_IP(8, 8, 8, 8)),
		 "dups match");
	ST_CHECK(!firewall_match_addr(rs->ips_any, rs->n_ips_any, ST_IP(8, 8, 8, 9)),
		 "dups neighbour");
	firewall_ruleset_free(rs);
	rs = NULL;

	/* unsorted ports */
	rs = selftest_build(NULL, 0, NULL, 0, NULL, 0, ports,
			    ARRAY_SIZE(ports));
	ST_CHECK(rs, "ports alloc");
	for (i = 0; i < ARRAY_SIZE(ports); i++)
		ST_CHECK(firewall_match_port(rs, ports[i]), "ports match");
	ST_CHECK(!firewall_match_port(rs, 5556), "port 5556");
	ST_CHECK(!firewall_match_port(rs, 2), "port 2");
	firewall_ruleset_free(rs);
	rs = NULL;

	/* the maximum number of IPs: 10.0.x.y */
	many = kvmalloc_array(FIREWALL_MAX_RULES, sizeof(*many), GFP_KERNEL);
	if (!many) {
		pr_err("selftest failed: out of memory\n");
		return -ENOMEM;
	}
	for (i = 0; i < FIREWALL_MAX_RULES; i++)
		many[i] = ST_IP(10, 0, i >> 8, i & 0xff);
	rs = selftest_build(many, FIREWALL_MAX_RULES, NULL, 0, NULL, 0, NULL,
			    0);
	ST_CHECK(rs, "1024 alloc");
	ST_CHECK(firewall_match_addr(rs->ips_any, rs->n_ips_any, ST_IP(10, 0, 0, 0)),
		 "1024 first");
	ST_CHECK(firewall_match_addr(rs->ips_any, rs->n_ips_any, ST_IP(10, 0, 1, 128)),
		 "1024 middle");
	ST_CHECK(firewall_match_addr(rs->ips_any, rs->n_ips_any, ST_IP(10, 0, 3, 255)),
		 "1024 last");
	ST_CHECK(!firewall_match_addr(rs->ips_any, rs->n_ips_any, ST_IP(10, 0, 4, 0)),
		 "1024 past end");
	firewall_ruleset_free(rs);
	rs = NULL;

	/* the cap */
	rs = firewall_ruleset_alloc(FIREWALL_MAX_RULES, 0, 0, 1);
	ST_CHECK(!rs, "over the cap is rejected");
	rs = firewall_ruleset_alloc(0, 0, 0, 0);
	ST_CHECK(rs, "(0,0) is accepted");
	firewall_ruleset_free(rs);
	rs = NULL;

	/* src only: the source matches, the destination does not */
	rs = selftest_build(NULL, 0, ip_a, 1, NULL, 0, NULL, 0);
	ST_CHECK(rs, "src alloc");
	ST_CHECK(firewall_ip_match(rs, ip_a[0], ip_b[0]) == FIREWALL_IP_HIT_SRC,
		 "src: A -> B hits src");
	ST_CHECK(firewall_ip_match(rs, ip_b[0], ip_a[0]) == FIREWALL_IP_HIT_NONE,
		 "src: B -> A does not hit");
	firewall_ruleset_free(rs);
	rs = NULL;

	/* dst only: the destination matches, the source does not */
	rs = selftest_build(NULL, 0, NULL, 0, ip_a, 1, NULL, 0);
	ST_CHECK(rs, "dst alloc");
	ST_CHECK(firewall_ip_match(rs, ip_b[0], ip_a[0]) == FIREWALL_IP_HIT_DST,
		 "dst: B -> A hits dst");
	ST_CHECK(firewall_ip_match(rs, ip_a[0], ip_b[0]) == FIREWALL_IP_HIT_NONE,
		 "dst: A -> B does not hit");
	firewall_ruleset_free(rs);
	rs = NULL;

	/* any: either end matches */
	rs = selftest_build(ip_a, 1, NULL, 0, NULL, 0, NULL, 0);
	ST_CHECK(rs, "any alloc");
	ST_CHECK(firewall_ip_match(rs, ip_a[0], ip_b[0]) == FIREWALL_IP_HIT_ANY,
		 "any: A -> B hits any");
	ST_CHECK(firewall_ip_match(rs, ip_b[0], ip_a[0]) == FIREWALL_IP_HIT_ANY,
		 "any: B -> A hits any");
	ST_CHECK(firewall_ip_match(rs, ip_b[0], ip_c[0]) == FIREWALL_IP_HIT_NONE,
		 "any: B -> C does not hit");
	firewall_ruleset_free(rs);
	rs = NULL;

	/* the same address in src and dst: each side picks its own set */
	rs = selftest_build(NULL, 0, ip_a, 1, ip_a, 1, NULL, 0);
	ST_CHECK(rs, "src+dst alloc");
	ST_CHECK(firewall_ip_match(rs, ip_a[0], ip_b[0]) == FIREWALL_IP_HIT_SRC,
		 "src+dst: A -> B hits src");
	ST_CHECK(firewall_ip_match(rs, ip_b[0], ip_a[0]) == FIREWALL_IP_HIT_DST,
		 "src+dst: B -> A hits dst");
	firewall_ruleset_free(rs);
	rs = NULL;

	/* the same address in src and any: src is checked first */
	rs = selftest_build(ip_a, 1, ip_a, 1, NULL, 0, NULL, 0);
	ST_CHECK(rs, "src+any alloc");
	ST_CHECK(firewall_ip_match(rs, ip_a[0], ip_b[0]) == FIREWALL_IP_HIT_SRC,
		 "src+any: A -> B hits src first");
	ST_CHECK(firewall_ip_match(rs, ip_b[0], ip_a[0]) == FIREWALL_IP_HIT_ANY,
		 "src+any: B -> A hits any");
	firewall_ruleset_free(rs);
	rs = NULL;

	/* an empty ruleset matches no IP pair */
	rs = selftest_build(NULL, 0, NULL, 0, NULL, 0, NULL, 0);
	ST_CHECK(rs, "empty ip-match alloc");
	ST_CHECK(firewall_ip_match(rs, ip_a[0], ip_b[0]) == FIREWALL_IP_HIT_NONE,
		 "empty: A -> B does not hit");
	firewall_ruleset_free(rs);
	rs = NULL;

	/* the cap counts the total across the three IP sets and the ports */
	rs = firewall_ruleset_alloc(342, 341, 341, 0);
	ST_CHECK(rs, "cap: sum 1024 is accepted");
	firewall_ruleset_free(rs);
	rs = firewall_ruleset_alloc(512, 512, 0, 1);
	ST_CHECK(!rs, "cap: sum 1025 is rejected");
	rs = firewall_ruleset_alloc(0, 0, 1025, 0);
	ST_CHECK(!rs, "cap: one set over 1024 is rejected");

out:
	firewall_ruleset_free(rs);
	rs = NULL;
	kvfree(many);
	if (!ret)
		pr_info("selftest passed: %d cases\n", selftest_cases);
	return ret;
}
#endif /* FIREWALL_SELFTEST */

static int __init firewall_module_init(void)
{
	struct firewall_ruleset *empty, *rs;
	int ret;

	/* The shared protocol header must compile kernel-side, and the family
	 * name must fit a Generic Netlink name.
	 */
	BUILD_BUG_ON(sizeof(FIREWALL_GENL_FAMILY_NAME) > GENL_NAMSIZ);

#ifdef FIREWALL_SELFTEST
	ret = firewall_selftest();
	if (ret)
		return ret;
#endif

	/* Start with an empty set: accept everything until the first sync. */
	empty = firewall_ruleset_alloc(0, 0, 0, 0);
	if (!empty)
		return -ENOMEM;
	rcu_assign_pointer(active_ruleset, empty);

	ret = genl_register_family(&firewall_genl_family);
	if (ret) {
		pr_err("failed to register generic netlink family: %d\n", ret);
		goto err_free;
	}

	/* Registration is the last step, so its failure needs no hook cleanup
	 * here: the register-hooks call unregisters the hooks it already
	 * registered before it returns an error.
	 */
	ret = nf_register_net_hooks(&init_net, firewall_hooks,
				    ARRAY_SIZE(firewall_hooks));
	if (ret) {
		pr_err("failed to register netfilter hooks: %d\n", ret);
		goto err_family;
	}

	pr_info("loaded\n");
	return 0;

err_family:
	/* A REPLACE_RULES may already have installed a set; once the family
	 * is gone no handler runs, so the set below is the last one.
	 */
	genl_unregister_family(&firewall_genl_family);
err_free:
	rs = rcu_replace_pointer(active_ruleset, NULL, true);
	synchronize_rcu();
	firewall_ruleset_free(rs);
	return ret;
}

static void __exit firewall_module_exit(void)
{
	struct firewall_ruleset *rs;

	/* Stop new packets reaching the set, then stop writers, then wait out
	 * readers already inside it, then free.
	 */
	nf_unregister_net_hooks(&init_net, firewall_hooks,
				ARRAY_SIZE(firewall_hooks));
	/* genl_unregister_family() removes the family while holding cb_lock
	 * for writing; every handler runs with cb_lock held for reading
	 * (genl_rcv()), so once it returns no REPLACE_RULES is running and
	 * none can start. The pointer below therefore has no other writer.
	 */
	genl_unregister_family(&firewall_genl_family);
	rs = rcu_replace_pointer(active_ruleset, NULL, true);
	synchronize_rcu();
	firewall_ruleset_free(rs);
	pr_info("unloaded\n");
}

module_init(firewall_module_init);
module_exit(firewall_module_exit);
MODULE_LICENSE("GPL");
MODULE_AUTHOR("Noam Mazouz");
MODULE_DESCRIPTION("IPv4 firewall enforcing a runtime ruleset (IPs by direction: any, src, dst; and destination ports)");
MODULE_VERSION("2.0.0");
