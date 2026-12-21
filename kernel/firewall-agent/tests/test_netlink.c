/* Unit tests for the REPLACE_RULES message builder (src/netlink.c).
 *
 * No kernel and no socket: each test builds a message with
 * fw_nl_build_replace() and parses it back with libnl, asserting the exact
 * wire layout the kernel's policies expect.
 */
#include <stdint.h>
#include <string.h>

#include <arpa/inet.h>

#include <linux/genetlink.h>

#include <netlink/attr.h>
#include <netlink/errno.h>
#include <netlink/genl/genl.h>
#include <netlink/msg.h>
#include <netlink/netlink.h>

#include "firewall_protocol.h"
#include "netlink.h"
#include "rules.h"
#include "test_harness.h"

#define TEST_FAMILY_ID 42

/* --- helpers (none of these start with "static void test_") ------------- */

/* Large (about 12 KiB): static, not on the stack; reset by each test. */
static struct fw_ruleset nl_rs;

static uint32_t ip_be(uint32_t a, uint32_t b, uint32_t c, uint32_t d)
{
	return htonl((a << 24) | (b << 16) | (c << 8) | d);
}

static void set_ip_rule(struct fw_rule *r, uint32_t id, uint32_t addr_be)
{
	memset(r, 0, sizeof(*r));
	r->id = id;
	r->type = FIREWALL_RULE_TYPE_IP;
	r->ipv4_be = addr_be;
	r->direction = FIREWALL_DIR_ANY;
}

static void set_port_rule(struct fw_rule *r, uint32_t id, uint16_t port)
{
	memset(r, 0, sizeof(*r));
	r->id = id;
	r->type = FIREWALL_RULE_TYPE_PORT;
	r->port = port;
}

/* Parse the top level of msg into tb; returns the libnl result. */
static int parse_top(struct nl_msg *msg, struct nlattr **tb)
{
	return genlmsg_parse(nlmsg_hdr(msg), 0, tb, FIREWALL_ATTR_MAX, NULL);
}

/* Number of entries inside the RULES nest (0 if absent). */
static int count_entries(struct nlattr *rules)
{
	struct nlattr *entry;
	int rem, n = 0;

	if (!rules)
		return 0;
	nla_for_each_nested(entry, rules, rem)
		n++;
	return n;
}

/* --- tests ---------------------------------------------------------------- */

/* N1: generic netlink header. */
static void test_genl_header(void)
{
	struct nl_msg *msg = NULL;
	struct nlmsghdr *nlh;
	struct genlmsghdr *ghdr;

	memset(&nl_rs, 0, sizeof(nl_rs));
	ASSERT_EQ_INT(fw_nl_build_replace(&nl_rs, TEST_FAMILY_ID, &msg), 0);
	ASSERT_TRUE(msg != NULL);
	if (!msg)
		return;

	nlh = nlmsg_hdr(msg);
	ghdr = genlmsg_hdr(nlh);
	ASSERT_EQ_INT(nlh->nlmsg_type, TEST_FAMILY_ID);
	ASSERT_EQ_INT(ghdr->cmd, FIREWALL_CMD_REPLACE_RULES);
	ASSERT_EQ_INT(ghdr->version, FIREWALL_GENL_VERSION);
	ASSERT_EQ_INT(ghdr->reserved, 0);
	nlmsg_free(msg);
}

/* N2: empty ruleset -> RULE_COUNT 0 and no RULES attribute. */
static void test_empty_ruleset(void)
{
	struct nlattr *tb[FIREWALL_ATTR_MAX + 1];
	struct nl_msg *msg = NULL;

	memset(&nl_rs, 0, sizeof(nl_rs));
	ASSERT_EQ_INT(fw_nl_build_replace(&nl_rs, TEST_FAMILY_ID, &msg), 0);
	if (!msg)
		return;

	ASSERT_EQ_INT(parse_top(msg, tb), 0);
	ASSERT_TRUE(tb[FIREWALL_ATTR_RULE_COUNT] != NULL);
	if (tb[FIREWALL_ATTR_RULE_COUNT])
		ASSERT_EQ_INT(nla_get_u32(tb[FIREWALL_ATTR_RULE_COUNT]), 0);
	ASSERT_TRUE(tb[FIREWALL_ATTR_RULES] == NULL);
	nlmsg_free(msg);
}

/* N3: one IP + one port: entry types, fields, exact IPv4 bytes. */
static void test_ip_and_port_entries(void)
{
	struct nlattr *tb[FIREWALL_ATTR_MAX + 1];
	struct nlattr *rt[FIREWALL_RULE_ATTR_MAX + 1];
	struct nlattr *entry;
	struct nl_msg *msg = NULL;
	const uint32_t addr = ip_be(8, 8, 8, 8);
	uint32_t got;
	int rem, idx = 0;

	memset(&nl_rs, 0, sizeof(nl_rs));
	set_ip_rule(&nl_rs.rules[0], 7, addr);
	set_port_rule(&nl_rs.rules[1], 9, 5555);
	nl_rs.count = 2;

	ASSERT_EQ_INT(fw_nl_build_replace(&nl_rs, TEST_FAMILY_ID, &msg), 0);
	if (!msg)
		return;
	ASSERT_EQ_INT(parse_top(msg, tb), 0);
	ASSERT_TRUE(tb[FIREWALL_ATTR_RULE_COUNT] != NULL);
	ASSERT_TRUE(tb[FIREWALL_ATTR_RULES] != NULL);
	if (!tb[FIREWALL_ATTR_RULE_COUNT] || !tb[FIREWALL_ATTR_RULES]) {
		nlmsg_free(msg);
		return;
	}
	ASSERT_EQ_INT(nla_get_u32(tb[FIREWALL_ATTR_RULE_COUNT]), 2);
	ASSERT_EQ_INT(count_entries(tb[FIREWALL_ATTR_RULES]), 2);
	ASSERT_TRUE(nla_is_nested(tb[FIREWALL_ATTR_RULES]));

	nla_for_each_nested(entry, tb[FIREWALL_ATTR_RULES], rem) {
		ASSERT_EQ_INT(nla_type(entry), FIREWALL_RULES_ATTR_RULE);
		ASSERT_TRUE(nla_is_nested(entry));
		ASSERT_EQ_INT(nla_parse_nested(rt, FIREWALL_RULE_ATTR_MAX,
					       entry, NULL), 0);
		ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_ID] != NULL);
		ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_TYPE] != NULL);
		if (!rt[FIREWALL_RULE_ATTR_ID] || !rt[FIREWALL_RULE_ATTR_TYPE])
			break;

		if (idx == 0) {
			ASSERT_EQ_INT(nla_get_u32(rt[FIREWALL_RULE_ATTR_ID]), 7);
			ASSERT_EQ_INT(nla_get_u8(rt[FIREWALL_RULE_ATTR_TYPE]),
				      FIREWALL_RULE_TYPE_IP);
			ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_PORT] == NULL);
			ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_DIRECTION] != NULL);
			if (rt[FIREWALL_RULE_ATTR_DIRECTION]) {
				ASSERT_EQ_INT(nla_len(rt[FIREWALL_RULE_ATTR_DIRECTION]),
					      1);
				ASSERT_EQ_INT(nla_get_u8(rt[FIREWALL_RULE_ATTR_DIRECTION]),
					      FIREWALL_DIR_ANY);
			}
			ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_IPV4] != NULL);
			if (rt[FIREWALL_RULE_ATTR_IPV4]) {
				ASSERT_EQ_INT(nla_len(rt[FIREWALL_RULE_ATTR_IPV4]),
					      4);
				/* the same four bytes, in the same order */
				memcpy(&got, nla_data(rt[FIREWALL_RULE_ATTR_IPV4]),
				       sizeof(got));
				ASSERT_TRUE(memcmp(&got, &addr, sizeof(addr)) == 0);
			}
		} else {
			ASSERT_EQ_INT(nla_get_u32(rt[FIREWALL_RULE_ATTR_ID]), 9);
			ASSERT_EQ_INT(nla_get_u8(rt[FIREWALL_RULE_ATTR_TYPE]),
				      FIREWALL_RULE_TYPE_PORT);
			ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_IPV4] == NULL);
			ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_DIRECTION] == NULL);
			ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_PORT] != NULL);
			if (rt[FIREWALL_RULE_ATTR_PORT]) {
				ASSERT_EQ_INT(nla_len(rt[FIREWALL_RULE_ATTR_PORT]),
					      2);
				ASSERT_EQ_INT(nla_get_u16(rt[FIREWALL_RULE_ATTR_PORT]),
					      5555);
			}
		}
		idx++;
	}
	ASSERT_EQ_INT(idx, 2);
	ASSERT_EQ_INT(rem, 0);
	nlmsg_free(msg);
}

/* N4: FIREWALL_MAX_RULES rules build; count and entries agree; last intact. */
static void test_max_rules(void)
{
	struct nlattr *tb[FIREWALL_ATTR_MAX + 1];
	struct nlattr *rt[FIREWALL_RULE_ATTR_MAX + 1];
	struct nlattr *entry, *last = NULL;
	struct nl_msg *msg = NULL;
	uint32_t i;
	int rem;

	memset(&nl_rs, 0, sizeof(nl_rs));
	for (i = 0; i < FIREWALL_MAX_RULES - 1; i++)
		set_ip_rule(&nl_rs.rules[i], i + 1,
			    ip_be(198, 18, i >> 8, i & 0xffu));
	set_port_rule(&nl_rs.rules[FIREWALL_MAX_RULES - 1], 4242, 65535);
	nl_rs.count = FIREWALL_MAX_RULES;

	ASSERT_EQ_INT(fw_nl_build_replace(&nl_rs, TEST_FAMILY_ID, &msg), 0);
	if (!msg)
		return;
	ASSERT_TRUE(nlmsg_hdr(msg)->nlmsg_len <=
		    fw_nl_replace_size(FIREWALL_MAX_RULES));
	ASSERT_EQ_INT(parse_top(msg, tb), 0);
	ASSERT_TRUE(tb[FIREWALL_ATTR_RULE_COUNT] != NULL);
	ASSERT_TRUE(tb[FIREWALL_ATTR_RULES] != NULL);
	if (!tb[FIREWALL_ATTR_RULE_COUNT] || !tb[FIREWALL_ATTR_RULES]) {
		nlmsg_free(msg);
		return;
	}
	ASSERT_EQ_INT(nla_get_u32(tb[FIREWALL_ATTR_RULE_COUNT]),
		      FIREWALL_MAX_RULES);
	ASSERT_EQ_INT(count_entries(tb[FIREWALL_ATTR_RULES]),
		      FIREWALL_MAX_RULES);

	nla_for_each_nested(entry, tb[FIREWALL_ATTR_RULES], rem)
		last = entry;
	ASSERT_TRUE(last != NULL);
	if (last) {
		ASSERT_EQ_INT(nla_parse_nested(rt, FIREWALL_RULE_ATTR_MAX,
					       last, NULL), 0);
		ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_ID] != NULL);
		ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_TYPE] != NULL);
		ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_PORT] != NULL);
		ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_IPV4] == NULL);
		if (rt[FIREWALL_RULE_ATTR_ID] && rt[FIREWALL_RULE_ATTR_TYPE] &&
		    rt[FIREWALL_RULE_ATTR_PORT]) {
			ASSERT_EQ_INT(nla_get_u32(rt[FIREWALL_RULE_ATTR_ID]),
				      4242);
			ASSERT_EQ_INT(nla_get_u8(rt[FIREWALL_RULE_ATTR_TYPE]),
				      FIREWALL_RULE_TYPE_PORT);
			ASSERT_EQ_INT(nla_get_u16(rt[FIREWALL_RULE_ATTR_PORT]),
				      65535);
		}
	}
	nlmsg_free(msg);
}

/* N5: one over the cap -> -NLE_RANGE, *out untouched. */
static void test_over_max_rejected(void)
{
	int marker = 0;
	struct nl_msg *const sentinel = (struct nl_msg *)(void *)&marker;
	struct nl_msg *msg = sentinel;

	memset(&nl_rs, 0, sizeof(nl_rs));
	nl_rs.count = (size_t)FIREWALL_MAX_RULES + 1u;
	ASSERT_EQ_INT(fw_nl_build_replace(&nl_rs, TEST_FAMILY_ID, &msg),
		      -NLE_RANGE);
	ASSERT_TRUE(msg == sentinel);

	/* NULL arguments are rejected the same way, without touching *out. */
	ASSERT_EQ_INT(fw_nl_build_replace(NULL, TEST_FAMILY_ID, &msg),
		      -NLE_INVAL);
	ASSERT_TRUE(msg == sentinel);
}

/* N6: error text is never NULL. */
static void test_strerror(void)
{
	ASSERT_TRUE(fw_nl_strerror(0) != NULL);
	ASSERT_TRUE(fw_nl_strerror(-NLE_PERM) != NULL);
	ASSERT_TRUE(fw_nl_strerror(-NLE_INVAL) != NULL);
	ASSERT_TRUE(fw_nl_strerror(-NLE_RANGE) != NULL);
	ASSERT_TRUE(fw_nl_strerror(-NLE_OBJ_NOTFOUND) != NULL);
	ASSERT_TRUE(fw_nl_strerror(-NLE_NOMEM) != NULL);
	ASSERT_TRUE(fw_nl_strerror(-9999) != NULL);
}

/* N7: each IP entry carries a 1-byte DIRECTION with the rule's value. */
static void test_direction_encoded(void)
{
	static const uint8_t want[3] = { FIREWALL_DIR_SRC, FIREWALL_DIR_DST,
					 FIREWALL_DIR_ANY };
	struct nlattr *tb[FIREWALL_ATTR_MAX + 1];
	struct nlattr *rt[FIREWALL_RULE_ATTR_MAX + 1];
	struct nlattr *entry;
	struct nl_msg *msg = NULL;
	int rem, idx = 0;
	uint32_t i;

	memset(&nl_rs, 0, sizeof(nl_rs));
	for (i = 0; i < 3; i++) {
		set_ip_rule(&nl_rs.rules[i], i + 1, ip_be(9, 9, 9, i + 1));
		nl_rs.rules[i].direction = want[i];
	}
	nl_rs.count = 3;

	ASSERT_EQ_INT(fw_nl_build_replace(&nl_rs, TEST_FAMILY_ID, &msg), 0);
	if (!msg)
		return;
	ASSERT_EQ_INT(parse_top(msg, tb), 0);
	ASSERT_TRUE(tb[FIREWALL_ATTR_RULES] != NULL);
	if (!tb[FIREWALL_ATTR_RULES]) {
		nlmsg_free(msg);
		return;
	}
	nla_for_each_nested(entry, tb[FIREWALL_ATTR_RULES], rem) {
		if (idx >= 3)
			break;
		ASSERT_EQ_INT(nla_parse_nested(rt, FIREWALL_RULE_ATTR_MAX,
					       entry, NULL), 0);
		ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_DIRECTION] != NULL);
		if (rt[FIREWALL_RULE_ATTR_DIRECTION]) {
			ASSERT_EQ_INT(nla_len(rt[FIREWALL_RULE_ATTR_DIRECTION]),
				      1);
			ASSERT_EQ_INT(nla_get_u8(rt[FIREWALL_RULE_ATTR_DIRECTION]),
				      want[idx]);
		}
		idx++;
	}
	ASSERT_EQ_INT(idx, 3);
	nlmsg_free(msg);
}

/* N8: an IP rule with direction 0 or above the enum is refused, *out kept. */
static void test_ip_without_valid_direction_rejected(void)
{
	int marker = 0;
	struct nl_msg *const sentinel = (struct nl_msg *)(void *)&marker;
	struct nl_msg *msg = sentinel;

	memset(&nl_rs, 0, sizeof(nl_rs));
	set_ip_rule(&nl_rs.rules[0], 1, ip_be(9, 9, 9, 9));
	nl_rs.rules[0].direction = 0;
	nl_rs.count = 1;
	ASSERT_EQ_INT(fw_nl_build_replace(&nl_rs, TEST_FAMILY_ID, &msg),
		      -NLE_INVAL);
	ASSERT_TRUE(msg == sentinel);

	nl_rs.rules[0].direction = FIREWALL_DIR_MAX + 1;
	ASSERT_EQ_INT(fw_nl_build_replace(&nl_rs, TEST_FAMILY_ID, &msg),
		      -NLE_INVAL);
	ASSERT_TRUE(msg == sentinel);
}

/* N9: the worst case (1024 IP rules with direction) is 36,896 bytes and fits. */
static void test_replace_size_worst_case(void)
{
	struct nl_msg *msg = NULL;
	uint32_t i;

	/* 16 (nlmsg) + 4 (genl) + 8 (RULE_COUNT) + (4 + 1024 * 36) */
	ASSERT_TRUE(fw_nl_replace_size(FIREWALL_MAX_RULES) == 36896u);

	memset(&nl_rs, 0, sizeof(nl_rs));
	for (i = 0; i < FIREWALL_MAX_RULES; i++) {
		set_ip_rule(&nl_rs.rules[i], i + 1,
			    ip_be(198, 19, i >> 8, i & 0xffu));
		nl_rs.rules[i].direction = FIREWALL_DIR_DST;
	}
	nl_rs.count = FIREWALL_MAX_RULES;

	ASSERT_EQ_INT(fw_nl_build_replace(&nl_rs, TEST_FAMILY_ID, &msg), 0);
	if (!msg)
		return;
	ASSERT_TRUE(nlmsg_hdr(msg)->nlmsg_len <=
		    fw_nl_replace_size(FIREWALL_MAX_RULES));
	nlmsg_free(msg);
}

void run_netlink_tests(void)
{
	RUN_TEST(test_genl_header);
	RUN_TEST(test_empty_ruleset);
	RUN_TEST(test_ip_and_port_entries);
	RUN_TEST(test_max_rules);
	RUN_TEST(test_over_max_rejected);
	RUN_TEST(test_strerror);
	RUN_TEST(test_direction_encoded);
	RUN_TEST(test_ip_without_valid_direction_rejected);
	RUN_TEST(test_replace_size_worst_case);
}
