/* fw_probe.c - VM test tool for firewall_module.ko's REPLACE_RULES handler.
 *
 * NOT part of the agent and never installed. One subcommand per case:
 *
 *   fw-probe <case>
 *
 * prints ACCEPTED or "REJECTED <libnl error text> (<code>)" and exits 0 if
 * the outcome is the one the case expects, 1 if not. A failure before the
 * message is handed to the kernel (module not loaded, out of memory) prints
 * "ERROR <text> (<code>)" and exits 2, so it can never pass as an expected
 * rejection. A reviewer's checklist reads exit codes only.
 *
 * Valid cases go through src/netlink.c, exactly as the agent will. The
 * malformed ones are built by hand with raw libnl calls so they bypass
 * fw_nl_build_replace()'s own checks and reach the kernel's validation.
 */
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include <arpa/inet.h>

#include <netlink/attr.h>
#include <netlink/errno.h>
#include <netlink/genl/ctrl.h>
#include <netlink/genl/genl.h>
#include <netlink/msg.h>
#include <netlink/netlink.h>
#include <netlink/socket.h>

#include "firewall_protocol.h"
#include "netlink.h"
#include "rules.h"

#define EXIT_MATCH    0
#define EXIT_MISMATCH 1
#define EXIT_USAGE    2	/* also: local setup error, kernel never asked */

/* Rule ids are logging-only; any fixed values do. */
#define PROBE_ID_IP   1u
#define PROBE_ID_PORT 2u

#define PROBE_PORT          5555u
#define PROBE_BAD_TYPE      3u   /* one past FIREWALL_RULE_TYPE_MAX */
#define PROBE_BAD_VERSION   2u   /* FIREWALL_GENL_VERSION + 1 */
#define PROBE_UNKNOWN_ATTR  9    /* > FIREWALL_ATTR_MAX */
#define PROBE_WRONG_ENTRY   2    /* != FIREWALL_RULES_ATTR_RULE */
#define PROBE_SHORT_IPV4    2    /* bytes: half an IPv4 address */

/* Room for the hand-added attributes of the malformed cases on top of the
 * largest rule list they send (FIREWALL_MAX_RULES + 1 entries).
 */
#define PROBE_EXTRA_BYTES   64u

enum expect { EXPECT_ACCEPT, EXPECT_REJECT };

struct probe_case {
	const char *name;
	enum expect expect;
	int (*run)(void);
};

/* Large: static, not on the stack. */
static struct fw_ruleset probe_rs;

/* Set just before the message is sent: any error after this point is the
 * kernel's answer, any error before it is local.
 */
static int probe_sent;

static uint32_t ip_be(uint32_t a, uint32_t b, uint32_t c, uint32_t d)
{
	return htonl((a << 24) | (b << 16) | (c << 8) | d);
}

static void add_ip(struct fw_ruleset *rs, uint32_t id, uint32_t addr_be)
{
	struct fw_rule *r = &rs->rules[rs->count++];

	memset(r, 0, sizeof(*r));
	r->id = id;
	r->type = FIREWALL_RULE_TYPE_IP;
	r->ipv4_be = addr_be;
}

static void add_port(struct fw_ruleset *rs, uint32_t id, uint16_t port)
{
	struct fw_rule *r = &rs->rules[rs->count++];

	memset(r, 0, sizeof(*r));
	r->id = id;
	r->type = FIREWALL_RULE_TYPE_PORT;
	r->port = port;
}

/* --- valid sets: through src/netlink.c ----------------------------------- */

static int send_ruleset(const struct fw_ruleset *rs)
{
	struct fw_nl *nl = NULL;
	int err;

	err = fw_nl_open(&nl);
	if (err < 0)
		return err;
	probe_sent = 1;
	err = fw_nl_replace(nl, rs);
	fw_nl_close(nl);
	return err;
}

static int case_valid(void)
{
	memset(&probe_rs, 0, sizeof(probe_rs));
	add_ip(&probe_rs, PROBE_ID_IP, ip_be(8, 8, 8, 8));
	add_port(&probe_rs, PROBE_ID_PORT, (uint16_t)PROBE_PORT);
	return send_ruleset(&probe_rs);
}

static int case_valid_alt(void)
{
	memset(&probe_rs, 0, sizeof(probe_rs));
	add_ip(&probe_rs, PROBE_ID_IP, ip_be(1, 1, 1, 1));
	return send_ruleset(&probe_rs);
}

static int case_empty(void)
{
	memset(&probe_rs, 0, sizeof(probe_rs));
	return send_ruleset(&probe_rs);
}

/* 8.8.8.8 + 1023 addresses from 198.18.0.0/15 (benchmarking range). */
static int case_max(void)
{
	uint32_t i;

	memset(&probe_rs, 0, sizeof(probe_rs));
	add_ip(&probe_rs, PROBE_ID_IP, ip_be(8, 8, 8, 8));
	for (i = 1; i < FIREWALL_MAX_RULES; i++)
		add_ip(&probe_rs, PROBE_ID_IP + i,
		       ip_be(198, 18, i >> 8, i & 0xffu));
	return send_ruleset(&probe_rs);
}

/* --- malformed sets: raw libnl ------------------------------------------- */

/* A connected socket and the family id, without src/netlink.c. */
static int raw_open(struct nl_sock **sock, int *family)
{
	struct nl_sock *sk;
	int err, id;

	sk = nl_socket_alloc();
	if (!sk)
		return -NLE_NOMEM;
	err = genl_connect(sk);
	if (err < 0)
		goto fail;
	id = genl_ctrl_resolve(sk, FIREWALL_GENL_FAMILY_NAME);
	if (id < 0) {
		err = id;
		goto fail;
	}
	*sock = sk;
	*family = id;
	return 0;
fail:
	nl_socket_free(sk);
	return err;
}

static struct nl_msg *raw_begin(int family, uint8_t version)
{
	struct nl_msg *msg;

	msg = nlmsg_alloc_size(fw_nl_replace_size((size_t)FIREWALL_MAX_RULES + 1u) +
			       PROBE_EXTRA_BYTES);
	if (!msg)
		return NULL;
	if (!genlmsg_put(msg, NL_AUTO_PORT, NL_AUTO_SEQ, family, 0, 0,
			 FIREWALL_CMD_REPLACE_RULES, version)) {
		nlmsg_free(msg);
		return NULL;
	}
	return msg;
}

/* One rule entry nested as attribute type entry_type. Pass has_ip / has_port
 * to choose which value attributes it carries, whatever its type says.
 */
static int raw_put_entry(struct nl_msg *msg, int entry_type, uint32_t id,
			 uint8_t type, int has_ip, uint32_t addr_be,
			 int has_port, uint16_t port)
{
	struct nlattr *nest;
	int err;

	nest = nla_nest_start(msg, entry_type);
	if (!nest)
		return -NLE_NOMEM;
	err = nla_put_u32(msg, FIREWALL_RULE_ATTR_ID, id);
	if (err < 0)
		return err;
	err = nla_put_u8(msg, FIREWALL_RULE_ATTR_TYPE, type);
	if (err < 0)
		return err;
	if (has_ip) {
		err = nla_put_u32(msg, FIREWALL_RULE_ATTR_IPV4, addr_be);
		if (err < 0)
			return err;
	}
	if (has_port) {
		err = nla_put_u16(msg, FIREWALL_RULE_ATTR_PORT, port);
		if (err < 0)
			return err;
	}
	return nla_nest_end(msg, nest);
}

static int raw_put_ip(struct nl_msg *msg, uint32_t id, uint32_t addr_be)
{
	return raw_put_entry(msg, FIREWALL_RULES_ATTR_RULE, id,
			     FIREWALL_RULE_TYPE_IP, 1, addr_be, 0, 0);
}

static int raw_put_port(struct nl_msg *msg, uint32_t id, uint16_t port)
{
	return raw_put_entry(msg, FIREWALL_RULES_ATTR_RULE, id,
			     FIREWALL_RULE_TYPE_PORT, 0, 0, 1, port);
}

/* The `valid` rule pair (8.8.8.8 + port 5555) inside a RULES nest. */
static int raw_put_valid_rules(struct nl_msg *msg)
{
	struct nlattr *list;
	int err;

	list = nla_nest_start(msg, FIREWALL_ATTR_RULES);
	if (!list)
		return -NLE_NOMEM;
	err = raw_put_ip(msg, PROBE_ID_IP, ip_be(8, 8, 8, 8));
	if (err < 0)
		return err;
	err = raw_put_port(msg, PROBE_ID_PORT, (uint16_t)PROBE_PORT);
	if (err < 0)
		return err;
	return nla_nest_end(msg, list);
}

enum raw_kind {
	RAW_BAD_VERSION,
	RAW_NO_COUNT,
	RAW_COUNT_MISMATCH,
	RAW_TOO_MANY,
	RAW_MISSING_RULES,
	RAW_EMPTY_WITH_RULES,
	RAW_BAD_TYPE,
	RAW_IP_AND_PORT,
	RAW_PORT_ZERO,
	RAW_IP_SHORT,
	RAW_WRONG_ENTRY_TYPE,
	RAW_UNKNOWN_ATTR,
};

/* Fill msg's attributes for one malformed case. */
static int raw_fill(struct nl_msg *msg, enum raw_kind kind)
{
	static const uint8_t short_ip[PROBE_SHORT_IPV4] = { 8, 8 };
	struct nlattr *list, *nest;
	uint32_t i;
	int err;

	switch (kind) {
	case RAW_BAD_VERSION:		/* version set by the caller */
	case RAW_UNKNOWN_ATTR:
		err = nla_put_u32(msg, FIREWALL_ATTR_RULE_COUNT, 2);
		if (err < 0)
			return err;
		err = raw_put_valid_rules(msg);
		if (err < 0 || kind != RAW_UNKNOWN_ATTR)
			return err;
		return nla_put_u32(msg, PROBE_UNKNOWN_ATTR, 0);

	case RAW_NO_COUNT:
		return raw_put_valid_rules(msg);

	case RAW_COUNT_MISMATCH:
		err = nla_put_u32(msg, FIREWALL_ATTR_RULE_COUNT, 3);
		if (err < 0)
			return err;
		return raw_put_valid_rules(msg);

	case RAW_TOO_MANY:
		err = nla_put_u32(msg, FIREWALL_ATTR_RULE_COUNT,
				  FIREWALL_MAX_RULES + 1u);
		if (err < 0)
			return err;
		list = nla_nest_start(msg, FIREWALL_ATTR_RULES);
		if (!list)
			return -NLE_NOMEM;
		for (i = 0; i < FIREWALL_MAX_RULES + 1u; i++) {
			err = raw_put_ip(msg, PROBE_ID_IP + i,
					 ip_be(198, 18, i >> 8, i & 0xffu));
			if (err < 0)
				return err;
		}
		return nla_nest_end(msg, list);

	case RAW_MISSING_RULES:
		return nla_put_u32(msg, FIREWALL_ATTR_RULE_COUNT, 2);

	case RAW_EMPTY_WITH_RULES:
		err = nla_put_u32(msg, FIREWALL_ATTR_RULE_COUNT, 0);
		if (err < 0)
			return err;
		list = nla_nest_start(msg, FIREWALL_ATTR_RULES);
		if (!list)
			return -NLE_NOMEM;
		err = raw_put_ip(msg, PROBE_ID_IP, ip_be(8, 8, 8, 8));
		if (err < 0)
			return err;
		return nla_nest_end(msg, list);

	case RAW_BAD_TYPE:
	case RAW_IP_AND_PORT:
	case RAW_PORT_ZERO:
	case RAW_IP_SHORT:
	case RAW_WRONG_ENTRY_TYPE:
		err = nla_put_u32(msg, FIREWALL_ATTR_RULE_COUNT, 1);
		if (err < 0)
			return err;
		list = nla_nest_start(msg, FIREWALL_ATTR_RULES);
		if (!list)
			return -NLE_NOMEM;
		if (kind == RAW_BAD_TYPE)
			err = raw_put_entry(msg, FIREWALL_RULES_ATTR_RULE,
					    PROBE_ID_IP, (uint8_t)PROBE_BAD_TYPE,
					    1, ip_be(8, 8, 8, 8), 0, 0);
		else if (kind == RAW_IP_AND_PORT)
			err = raw_put_entry(msg, FIREWALL_RULES_ATTR_RULE,
					    PROBE_ID_IP, FIREWALL_RULE_TYPE_IP,
					    1, ip_be(8, 8, 8, 8),
					    1, (uint16_t)PROBE_PORT);
		else if (kind == RAW_PORT_ZERO)
			err = raw_put_port(msg, PROBE_ID_PORT, 0);
		else if (kind == RAW_WRONG_ENTRY_TYPE)
			err = raw_put_entry(msg, PROBE_WRONG_ENTRY,
					    PROBE_ID_IP, FIREWALL_RULE_TYPE_IP,
					    1, ip_be(8, 8, 8, 8), 0, 0);
		else {	/* RAW_IP_SHORT: IPV4 with a 2-byte payload */
			nest = nla_nest_start(msg, FIREWALL_RULES_ATTR_RULE);
			if (!nest)
				return -NLE_NOMEM;
			err = nla_put_u32(msg, FIREWALL_RULE_ATTR_ID,
					  PROBE_ID_IP);
			if (err < 0)
				return err;
			err = nla_put_u8(msg, FIREWALL_RULE_ATTR_TYPE,
					 FIREWALL_RULE_TYPE_IP);
			if (err < 0)
				return err;
			err = nla_put(msg, FIREWALL_RULE_ATTR_IPV4,
				      PROBE_SHORT_IPV4, short_ip);
			if (err < 0)
				return err;
			err = nla_nest_end(msg, nest);
		}
		if (err < 0)
			return err;
		return nla_nest_end(msg, list);
	}
	return -NLE_INVAL;
}

static int send_raw(enum raw_kind kind)
{
	struct nl_sock *sk = NULL;
	struct nl_msg *msg;
	uint8_t version = FIREWALL_GENL_VERSION;
	int family = 0, err;

	if (kind == RAW_BAD_VERSION)
		version = (uint8_t)PROBE_BAD_VERSION;

	err = raw_open(&sk, &family);
	if (err < 0)
		return err;

	msg = raw_begin(family, version);
	if (!msg) {
		nl_socket_free(sk);
		return -NLE_NOMEM;
	}
	err = raw_fill(msg, kind);
	if (err < 0) {
		nlmsg_free(msg);
		nl_socket_free(sk);
		return err;
	}
	/* NLM_F_ACK, send, free msg, wait for the kernel's answer. */
	probe_sent = 1;
	err = nl_send_sync(sk, msg);
	nl_socket_free(sk);
	return err;
}

static int case_bad_version(void)      { return send_raw(RAW_BAD_VERSION); }
static int case_no_count(void)         { return send_raw(RAW_NO_COUNT); }
static int case_count_mismatch(void)   { return send_raw(RAW_COUNT_MISMATCH); }
static int case_too_many(void)         { return send_raw(RAW_TOO_MANY); }
static int case_missing_rules(void)    { return send_raw(RAW_MISSING_RULES); }
static int case_empty_with_rules(void) { return send_raw(RAW_EMPTY_WITH_RULES); }
static int case_bad_type(void)         { return send_raw(RAW_BAD_TYPE); }
static int case_ip_and_port(void)      { return send_raw(RAW_IP_AND_PORT); }
static int case_port_zero(void)        { return send_raw(RAW_PORT_ZERO); }
static int case_ip_short(void)         { return send_raw(RAW_IP_SHORT); }
static int case_wrong_entry_type(void) { return send_raw(RAW_WRONG_ENTRY_TYPE); }
static int case_unknown_attr(void)     { return send_raw(RAW_UNKNOWN_ATTR); }

static const struct probe_case cases[] = {
	{ "valid",            EXPECT_ACCEPT, case_valid },
	{ "valid-alt",        EXPECT_ACCEPT, case_valid_alt },
	{ "empty",            EXPECT_ACCEPT, case_empty },
	{ "max",              EXPECT_ACCEPT, case_max },
	{ "bad-version",      EXPECT_REJECT, case_bad_version },
	{ "no-count",         EXPECT_REJECT, case_no_count },
	{ "count-mismatch",   EXPECT_REJECT, case_count_mismatch },
	{ "too-many",         EXPECT_REJECT, case_too_many },
	{ "missing-rules",    EXPECT_REJECT, case_missing_rules },
	{ "empty-with-rules", EXPECT_REJECT, case_empty_with_rules },
	{ "bad-type",         EXPECT_REJECT, case_bad_type },
	{ "ip-and-port",      EXPECT_REJECT, case_ip_and_port },
	{ "port-zero",        EXPECT_REJECT, case_port_zero },
	{ "ip-short",         EXPECT_REJECT, case_ip_short },
	{ "wrong-entry-type", EXPECT_REJECT, case_wrong_entry_type },
	{ "unknown-attr",     EXPECT_REJECT, case_unknown_attr },
};

static void usage(const char *prog)
{
	size_t i;

	fprintf(stderr, "usage: %s <case>\ncases:", prog);
	for (i = 0; i < sizeof(cases) / sizeof(cases[0]); i++)
		fprintf(stderr, " %s", cases[i].name);
	fprintf(stderr, "\n");
}

int main(int argc, char **argv)
{
	const char *prog = argc > 0 ? argv[0] : "fw-probe";
	size_t i;
	int err;

	if (argc != 2) {
		usage(prog);
		return EXIT_USAGE;
	}

	for (i = 0; i < sizeof(cases) / sizeof(cases[0]); i++) {
		if (strcmp(argv[1], cases[i].name) != 0)
			continue;

		err = cases[i].run();
		if (err != 0 && !probe_sent) {
			printf("ERROR %s (%d)\n", fw_nl_strerror(err), err);
			return EXIT_USAGE;
		}
		if (err == 0) {
			printf("ACCEPTED\n");
			return cases[i].expect == EXPECT_ACCEPT ?
			       EXIT_MATCH : EXIT_MISMATCH;
		}
		printf("REJECTED %s (%d)\n", fw_nl_strerror(err), err);
		return cases[i].expect == EXPECT_REJECT ?
		       EXIT_MATCH : EXIT_MISMATCH;
	}

	usage(prog);
	return EXIT_USAGE;
}
