/* Unit tests for src/agent.c: the poll step of the long-running agent,
 * driven by a scripted fetch and a fake kernel (brief Task 9).
 *
 * The fake kernel keeps `applied`, a copy of the last ruleset it ACKed, the
 * way the real module keeps its RCU snapshot. Every test asserts what the
 * "kernel" holds after each poll, so a failed poll that replaced (or
 * cleared) the rules shows up as a wrong `applied`. No network, no kernel.
 */
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

#include <netlink/errno.h>

#include "agent.h"
#include "http.h"
#include "rules.h"
#include "sync.h"
#include "test_harness.h"

/* --- helpers (none of these names start with "test_") ------------------- */

#define SCRIPT_FETCH_FAIL 1     /* FW_HTTP_ERR_TRANSPORT */
#define SCRIPT_MAX 16

#define EMPTY_GROUP "{\"blacklist\":[],\"whitelist\":[]}"
#define IP_RULE(id, value) \
	"{\"id\":" id ",\"userId\":1,\"type\":\"ip\",\"mode\":\"blacklist\"," \
	"\"active\":true,\"value\":\"" value "\",\"expiresAt\":null}"
#define PORT_RULE(id, value) \
	"{\"id\":" id ",\"userId\":1,\"type\":\"port\",\"mode\":\"blacklist\"," \
	"\"active\":true,\"value\":" value ",\"expiresAt\":null}"

/* Rules A: two IPs (ids 10, 11). */
#define BODY_A "{\"ips\":{\"blacklist\":[" IP_RULE("10", "192.168.1.20") "," \
	       IP_RULE("11", "8.8.8.8") "],\"whitelist\":[]},\"domains\":" \
	       EMPTY_GROUP ",\"ports\":" EMPTY_GROUP "}"
/* Rules B: one IP (id 20) and one port (id 30). */
#define BODY_B "{\"ips\":{\"blacklist\":[" IP_RULE("20", "8.8.4.4") \
	       "],\"whitelist\":[]},\"domains\":" EMPTY_GROUP \
	       ",\"ports\":{\"blacklist\":[" PORT_RULE("30", "8080") \
	       "],\"whitelist\":[]}}"
/* Every list empty: a real, valid, empty ruleset. */
#define BODY_EMPTY "{\"ips\":" EMPTY_GROUP ",\"domains\":" EMPTY_GROUP \
		   ",\"ports\":" EMPTY_GROUP "}"
/* Truncated JSON. */
#define BODY_BAD_JSON "{\"ips\":"
/* One port rule with value 0: invalid, rejects the whole poll. */
#define BODY_BAD_PORT "{\"ips\":" EMPTY_GROUP ",\"domains\":" EMPTY_GROUP \
		      ",\"ports\":{\"blacklist\":[" PORT_RULE("31", "0") \
		      "],\"whitelist\":[]}}"

/* One scripted fetch result: a body, or (body == NULL) a transport failure. */
struct step {
	const char *body;
};

/* The scripted fetch plus the fake kernel. */
struct fake_world {
	struct step script[SCRIPT_MAX];
	size_t n_steps;
	size_t next;            /* index of the next fetch */
	int fetch_calls;
	int send_calls;
	bool reject_next_send;  /* the next send returns -NLE_PERM */
	bool has_applied;       /* the kernel ACKed at least once */
};

/* The fake kernel's current ruleset and the expected one (about 12 KiB
 * each): static, not on the stack.
 */
static struct fw_ruleset applied;
static struct fw_ruleset expected;

static int script_fetch(void *ctx, struct fw_buf *out)
{
	struct fake_world *w = ctx;
	const char *body;
	size_t len;

	w->fetch_calls++;
	out->data = NULL;
	out->len = 0;
	if (w->next >= w->n_steps)
		return SCRIPT_FETCH_FAIL;       /* script exhausted */
	body = w->script[w->next++].body;
	if (body == NULL)
		return SCRIPT_FETCH_FAIL;
	len = strlen(body);
	/* Exact-size heap copy: sync must free it (ASan reports a leak). */
	out->data = malloc(len > 0 ? len : 1);
	if (out->data == NULL)
		return SCRIPT_FETCH_FAIL;
	memcpy(out->data, body, len);
	out->len = len;
	return 0;
}

/* The fake kernel: like the real module, a rejected replace leaves the
 * previous snapshot in place.
 */
static int fake_kernel_send(void *ctx, const struct fw_ruleset *rs)
{
	struct fake_world *w = ctx;

	w->send_calls++;
	if (w->reject_next_send) {
		w->reject_next_send = false;
		return -NLE_PERM;
	}
	memcpy(&applied, rs, sizeof(applied));
	w->has_applied = true;
	return 0;
}

static void world_init(struct fake_world *w)
{
	memset(w, 0, sizeof(*w));
	memset(&applied, 0xA5, sizeof(applied));
}

static void world_push(struct fake_world *w, const char *body)
{
	if (w->n_steps < SCRIPT_MAX)
		w->script[w->n_steps++].body = body;
}

static enum fw_sync_stage poll_once(struct fake_world *w,
				    struct fw_agent_state *st,
				    struct fw_sync_report *r)
{
	struct fw_sync_ops ops = { script_fetch, fake_kernel_send, w };

	return fw_agent_poll(st, &ops, r);
}

/* The snapshot the body must produce, parsed independently of the poll. */
static bool expect_from(const char *body)
{
	struct fw_parse_stats stats;

	return fw_parse_rules(body, strlen(body), &expected, &stats, NULL) ==
	       FW_PARSE_OK;
}

/* Field by field (no padding bytes compared). */
static bool applied_equals(const char *body)
{
	size_t i;

	if (!expect_from(body) || applied.count != expected.count)
		return false;
	for (i = 0; i < expected.count; i++) {
		if (applied.rules[i].id != expected.rules[i].id ||
		    applied.rules[i].type != expected.rules[i].type ||
		    applied.rules[i].ipv4_be != expected.rules[i].ipv4_be ||
		    applied.rules[i].port != expected.rules[i].port)
			return false;
	}
	return true;
}

/* --- A1: the first poll applies ----------------------------------------- */

static void test_a1_first_poll_applies(void)
{
	struct fake_world w;
	struct fw_agent_state st;
	struct fw_sync_report r;

	world_init(&w);
	world_push(&w, BODY_A);
	fw_agent_init(&st);

	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_OK);
	ASSERT_TRUE(w.has_applied);
	ASSERT_TRUE(applied_equals(BODY_A));
	ASSERT_EQ_INT(applied.count, 2);
	if (applied.count == 2) {
		ASSERT_EQ_INT(applied.rules[0].id, 10);
		ASSERT_EQ_INT(applied.rules[1].id, 11);
	}
	ASSERT_TRUE(st.ever_applied);
	ASSERT_EQ_INT(st.last_applied_count, 2);
	ASSERT_EQ_INT(st.consecutive_failures, 0);
	ASSERT_EQ_INT(st.polls, 1);
	ASSERT_EQ_INT(st.last_stage, FW_SYNC_OK);
	ASSERT_EQ_INT(st.recovered_after, 0);
	ASSERT_EQ_INT(w.send_calls, 1);
}

/* --- A2: "an HTTP error ... does not replace the last valid state" ------ */

static void test_a2_http_error_keeps_state(void)
{
	struct fake_world w;
	struct fw_agent_state st;
	struct fw_sync_report r;

	world_init(&w);
	world_push(&w, BODY_A);
	world_push(&w, NULL);           /* HTTP failure */
	fw_agent_init(&st);

	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_OK);
	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_ERR_FETCH);
	ASSERT_TRUE(applied_equals(BODY_A));
	ASSERT_EQ_INT(w.send_calls, 1);         /* unchanged by the failure */
	ASSERT_EQ_INT(st.consecutive_failures, 1);
	ASSERT_EQ_INT(st.last_stage, FW_SYNC_ERR_FETCH);
	ASSERT_TRUE(st.ever_applied);
	ASSERT_EQ_INT(st.last_applied_count, 2);
	ASSERT_EQ_INT(st.polls, 2);
}

/* --- A3: "invalid JSON ... does not replace the last valid state" ------- */

static void test_a3_invalid_json_keeps_state(void)
{
	struct fake_world w;
	struct fw_agent_state st;
	struct fw_sync_report r;

	world_init(&w);
	world_push(&w, BODY_A);
	world_push(&w, BODY_BAD_JSON);
	fw_agent_init(&st);

	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_OK);
	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_ERR_PARSE);
	ASSERT_EQ_INT(r.detail, FW_PARSE_ERR_JSON);
	ASSERT_TRUE(applied_equals(BODY_A));
	ASSERT_EQ_INT(w.send_calls, 1);         /* send not called */
	ASSERT_EQ_INT(st.consecutive_failures, 1);
}

/* --- A4: "contains invalid rule data, keep the existing kernel rules" --- */

static void test_a4_invalid_rule_keeps_state(void)
{
	struct fake_world w;
	struct fw_agent_state st;
	struct fw_sync_report r;

	world_init(&w);
	world_push(&w, BODY_A);
	world_push(&w, BODY_BAD_PORT);
	fw_agent_init(&st);

	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_OK);
	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_ERR_PARSE);
	ASSERT_EQ_INT(r.detail, FW_PARSE_ERR_RULE);
	ASSERT_TRUE(applied_equals(BODY_A));
	ASSERT_EQ_INT(w.send_calls, 1);         /* send not called */
	ASSERT_EQ_INT(st.consecutive_failures, 1);
}

/* --- A5: "a Netlink error does not replace the last valid state" -------- */

static void test_a5_netlink_error_keeps_state(void)
{
	struct fake_world w;
	struct fw_agent_state st;
	struct fw_sync_report r;

	world_init(&w);
	world_push(&w, BODY_A);
	world_push(&w, BODY_B);
	fw_agent_init(&st);

	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_OK);
	w.reject_next_send = true;
	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_ERR_SEND);
	ASSERT_EQ_INT(r.detail, -NLE_PERM);
	ASSERT_EQ_INT(st.last_stage, FW_SYNC_ERR_SEND);
	ASSERT_TRUE(applied_equals(BODY_A));
	ASSERT_EQ_INT(w.send_calls, 2);         /* tried, rejected */
	ASSERT_EQ_INT(st.consecutive_failures, 1);
	ASSERT_EQ_INT(st.last_applied_count, 2);
}

/* --- A6: "keep the previous kernel rules and retry on a later poll" ----- */

static void test_a6_retry_after_netlink_error(void)
{
	struct fake_world w;
	struct fw_agent_state st;
	struct fw_sync_report r;

	world_init(&w);
	world_push(&w, BODY_A);
	world_push(&w, BODY_B);
	world_push(&w, BODY_B);
	fw_agent_init(&st);

	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_OK);
	w.reject_next_send = true;
	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_ERR_SEND);
	ASSERT_TRUE(applied_equals(BODY_A));

	/* Next poll: same B, the kernel accepts. */
	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_OK);
	ASSERT_TRUE(applied_equals(BODY_B));
	ASSERT_EQ_INT(applied.count, 2);
	ASSERT_EQ_INT(st.consecutive_failures, 0);
	ASSERT_EQ_INT(st.recovered_after, 1);   /* "recovered after 1" */
	ASSERT_EQ_INT(st.last_stage, FW_SYNC_OK);
	ASSERT_EQ_INT(st.last_applied_count, 2);
	ASSERT_EQ_INT(w.send_calls, 3);
}

/* --- A7: "a valid empty ruleset is applied as empty rather than treated
 *     as a failure" ------------------------------------------------------ */

static void test_a7_valid_empty_applied(void)
{
	struct fake_world w;
	struct fw_agent_state st;
	struct fw_sync_report r;

	world_init(&w);
	world_push(&w, BODY_A);
	world_push(&w, BODY_EMPTY);
	fw_agent_init(&st);

	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_OK);
	ASSERT_EQ_INT(poll_once(&w, &st, &r), FW_SYNC_OK);
	ASSERT_EQ_INT(w.send_calls, 2);         /* send called */
	ASSERT_EQ_INT(applied.count, 0);
	ASSERT_TRUE(applied_equals(BODY_EMPTY));
	ASSERT_EQ_INT(st.last_stage, FW_SYNC_OK);
	ASSERT_EQ_INT(st.last_applied_count, 0);
	ASSERT_EQ_INT(st.consecutive_failures, 0);
	ASSERT_EQ_INT(r.sent, 0);
}

/* --- A8: long sequence: the kernel always holds the last snapshot that was
 *     both parsed and ACKed ------------------------------------------- */

static void test_a8_long_sequence(void)
{
	static const struct {
		const char *body;           /* NULL = HTTP failure */
		enum fw_sync_stage stage;
		const char *holds;          /* what the kernel holds after */
		unsigned long failures;
	} seq[] = {
		{ BODY_A,        FW_SYNC_OK,        BODY_A,     0 },
		{ NULL,          FW_SYNC_ERR_FETCH, BODY_A,     1 },
		{ NULL,          FW_SYNC_ERR_FETCH, BODY_A,     2 },
		{ BODY_BAD_JSON, FW_SYNC_ERR_PARSE, BODY_A,     3 },
		{ BODY_B,        FW_SYNC_OK,        BODY_B,     0 },
		{ BODY_EMPTY,    FW_SYNC_OK,        BODY_EMPTY, 0 },
		{ NULL,          FW_SYNC_ERR_FETCH, BODY_EMPTY, 1 },
	};
	static const unsigned long recovered[] = { 0, 0, 0, 0, 3, 0, 0 };
	struct fake_world w;
	struct fw_agent_state st;
	struct fw_sync_report r;
	size_t i;

	world_init(&w);
	for (i = 0; i < sizeof(seq) / sizeof(seq[0]); i++)
		world_push(&w, seq[i].body);
	fw_agent_init(&st);

	for (i = 0; i < sizeof(seq) / sizeof(seq[0]); i++) {
		ASSERT_EQ_INT(poll_once(&w, &st, &r), seq[i].stage);
		ASSERT_TRUE(applied_equals(seq[i].holds));
		ASSERT_EQ_INT(st.consecutive_failures, seq[i].failures);
		ASSERT_EQ_INT(st.recovered_after, recovered[i]);
		ASSERT_EQ_INT(st.polls, i + 1);
	}
	ASSERT_EQ_INT(w.send_calls, 3);         /* A, B, empty */
	ASSERT_EQ_INT(st.last_applied_count, 0);
	ASSERT_TRUE(st.ever_applied);
}

/* --- A9: a long outage: nothing sent, nothing leaked -------------------- */

static void test_a9_many_fetch_failures(void)
{
	struct fake_world w;
	struct fw_agent_state st;
	struct fw_sync_report r;
	int i;
	int wrong = 0;

	world_init(&w);                 /* empty script: every fetch fails */
	fw_agent_init(&st);

	/* ASan's leak check at exit catches any per-poll allocation that is
	 * not freed.
	 */
	for (i = 0; i < 1000; i++) {
		if (poll_once(&w, &st, &r) != FW_SYNC_ERR_FETCH)
			wrong++;
	}
	ASSERT_EQ_INT(wrong, 0);
	ASSERT_EQ_INT(w.fetch_calls, 1000);
	ASSERT_EQ_INT(w.send_calls, 0);
	ASSERT_EQ_INT(st.consecutive_failures, 1000);
	ASSERT_EQ_INT(st.polls, 1000);
	ASSERT_TRUE(!st.ever_applied);
	ASSERT_TRUE(!w.has_applied);
}

void run_agent_tests(void)
{
	RUN_TEST(test_a1_first_poll_applies);
	RUN_TEST(test_a2_http_error_keeps_state);
	RUN_TEST(test_a3_invalid_json_keeps_state);
	RUN_TEST(test_a4_invalid_rule_keeps_state);
	RUN_TEST(test_a5_netlink_error_keeps_state);
	RUN_TEST(test_a6_retry_after_netlink_error);
	RUN_TEST(test_a7_valid_empty_applied);
	RUN_TEST(test_a8_long_sequence);
	RUN_TEST(test_a9_many_fetch_failures);
}
