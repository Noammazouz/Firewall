/* Unit tests for src/sync.c: one synchronization over fake fetch/send ops.
 *
 * The fakes record how often send was called and copy the last ruleset it
 * received, so each test proves both the result and that nothing reached
 * the "kernel" when it must not. No network, no kernel.
 */
#include <stdlib.h>
#include <string.h>

#include <netlink/errno.h>

#include "fixture.h"
#include "http.h"
#include "rules.h"
#include "sync.h"
#include "test_harness.h"

/* --- helpers (none of these start with "static void test_") ------------- */

#define FAKE_FETCH_FAIL 1       /* FW_HTTP_ERR_TRANSPORT */
#define EMPTY_GROUP "{\"blacklist\":[],\"whitelist\":[]}"
#define ALL_EMPTY "{\"ips\":" EMPTY_GROUP ",\"domains\":" EMPTY_GROUP \
		  ",\"ports\":" EMPTY_GROUP "}"
#define PORT_RULE(id, value) \
	"{\"id\":" id ",\"userId\":1,\"type\":\"port\",\"mode\":\"blacklist\"," \
	"\"active\":true,\"value\":" value ",\"expiresAt\":null}"
/* Second port entry has value 0: invalid, at index 1 of ports.blacklist. */
#define BAD_PORT_BODY "{\"ips\":" EMPTY_GROUP ",\"domains\":" EMPTY_GROUP \
		      ",\"ports\":{\"blacklist\":[" PORT_RULE("30", "8080") \
		      "," PORT_RULE("31", "0") "],\"whitelist\":[]}}"

struct fake {
	int fetch_code;         /* returned by fake_fetch */
	const char *body;       /* copied into the buffer when fetch_code == 0 */
	size_t body_len;
	int send_code;          /* returned by fake_send */
	int fetch_calls;
	int send_calls;
};

/* Large (about 12 KiB): static, not on the stack. */
static struct fw_ruleset last_sent;

static int fake_fetch(void *ctx, struct fw_buf *out)
{
	struct fake *f = ctx;

	f->fetch_calls++;
	out->data = NULL;
	out->len = 0;
	if (f->fetch_code != 0)
		return f->fetch_code;
	/* Exact-size heap copy: sync must free it (ASan reports a leak). */
	out->data = malloc(f->body_len > 0 ? f->body_len : 1);
	if (out->data == NULL)
		return FAKE_FETCH_FAIL;
	memcpy(out->data, f->body, f->body_len);
	out->len = f->body_len;
	return 0;
}

static int fake_send(void *ctx, const struct fw_ruleset *rs)
{
	struct fake *f = ctx;

	f->send_calls++;
	memcpy(&last_sent, rs, sizeof(last_sent));
	return f->send_code;
}

static void fake_init(struct fake *f, const char *body)
{
	memset(f, 0, sizeof(*f));
	f->body = body;
	f->body_len = body != NULL ? strlen(body) : 0;
	memset(&last_sent, 0xA5, sizeof(last_sent));
}

static enum fw_sync_stage run(struct fake *f, struct fw_sync_report *r)
{
	struct fw_sync_ops ops = { fake_fetch, fake_send, f };

	return fw_sync_once(&ops, r);
}

/* --- S1: the happy path ------------------------------------------------- */

static void test_fetch_ok_send_ack(void)
{
	struct fw_sync_report r;
	struct fake f;
	size_t len = 0;
	char *json = fixture_load("api_rules_grouped.json", &len);

	ASSERT_TRUE(json != NULL);
	if (json == NULL)
		return;
	fake_init(&f, NULL);
	f.body = json;
	f.body_len = len;

	ASSERT_EQ_INT(run(&f, &r), FW_SYNC_OK);
	ASSERT_EQ_INT(r.stage, FW_SYNC_OK);
	ASSERT_EQ_INT(r.detail, 0);
	ASSERT_EQ_INT(f.fetch_calls, 1);
	ASSERT_EQ_INT(f.send_calls, 1);
	ASSERT_EQ_INT(r.sent, 3);
	ASSERT_EQ_INT(last_sent.count, 3);
	if (last_sent.count == 3) {
		ASSERT_EQ_INT(last_sent.rules[0].id, 10);
		ASSERT_EQ_INT(last_sent.rules[1].id, 11);
		ASSERT_EQ_INT(last_sent.rules[2].id, 30);
		ASSERT_EQ_INT(last_sent.rules[2].type, FIREWALL_RULE_TYPE_PORT);
		ASSERT_EQ_INT(last_sent.rules[2].port, 8080);
	}
	/* Same stats as rules test T1. */
	ASSERT_EQ_INT(r.stats.skipped_inactive, 1);
	ASSERT_EQ_INT(r.stats.skipped_domain, 2);
	ASSERT_EQ_INT(r.stats.skipped_whitelist, 2);
	free(json);
}

/* --- S2: fetch failure sends nothing ------------------------------------ */

static void test_fetch_failure_sends_nothing(void)
{
	struct fw_sync_report r;
	struct fake f;

	fake_init(&f, ALL_EMPTY);
	f.fetch_code = FAKE_FETCH_FAIL;

	ASSERT_EQ_INT(run(&f, &r), FW_SYNC_ERR_FETCH);
	ASSERT_EQ_INT(r.detail, FAKE_FETCH_FAIL);
	ASSERT_EQ_INT(f.fetch_calls, 1);
	ASSERT_EQ_INT(f.send_calls, 0);
	ASSERT_EQ_INT(r.sent, 0);
}

/* --- S3: malformed JSON sends nothing ----------------------------------- */

static void test_malformed_json_sends_nothing(void)
{
	struct fw_sync_report r;
	struct fake f;

	fake_init(&f, "{");

	ASSERT_EQ_INT(run(&f, &r), FW_SYNC_ERR_PARSE);
	ASSERT_EQ_INT(r.detail, FW_PARSE_ERR_JSON);
	ASSERT_EQ_INT(f.send_calls, 0);
	ASSERT_EQ_INT(r.sent, 0);
}

/* --- S4: one invalid rule rejects the whole poll ------------------------ */

static void test_invalid_rule_sends_nothing(void)
{
	struct fw_sync_report r;
	struct fake f;

	fake_init(&f, BAD_PORT_BODY);

	ASSERT_EQ_INT(run(&f, &r), FW_SYNC_ERR_PARSE);
	ASSERT_EQ_INT(r.detail, FW_PARSE_ERR_RULE);
	ASSERT_EQ_INT(r.bad_index, 1);
	ASSERT_EQ_INT(f.send_calls, 0);
	ASSERT_EQ_INT(r.sent, 0);
}

/* --- S5: a real empty ruleset is sent ----------------------------------- */

static void test_empty_lists_are_sent(void)
{
	struct fw_sync_report r;
	struct fake f;

	fake_init(&f, ALL_EMPTY);

	ASSERT_EQ_INT(run(&f, &r), FW_SYNC_OK);
	ASSERT_EQ_INT(f.send_calls, 1);
	ASSERT_EQ_INT(last_sent.count, 0);
	ASSERT_EQ_INT(r.sent, 0);
	ASSERT_EQ_INT(r.stats.skipped_inactive, 0);
	ASSERT_EQ_INT(r.stats.skipped_domain, 0);
	ASSERT_EQ_INT(r.stats.skipped_whitelist, 0);
}

/* --- S6: a kernel rejection is reported --------------------------------- */

static void test_send_error_reported(void)
{
	struct fw_sync_report r;
	struct fake f;

	fake_init(&f, ALL_EMPTY);
	f.send_code = -NLE_PERM;

	ASSERT_EQ_INT(run(&f, &r), FW_SYNC_ERR_SEND);
	ASSERT_EQ_INT(r.detail, -NLE_PERM);
	ASSERT_EQ_INT(f.send_calls, 1);
	ASSERT_EQ_INT(r.sent, 0);
}

void run_sync_tests(void)
{
	RUN_TEST(test_fetch_ok_send_ack);
	RUN_TEST(test_fetch_failure_sends_nothing);
	RUN_TEST(test_malformed_json_sends_nothing);
	RUN_TEST(test_invalid_rule_sends_nothing);
	RUN_TEST(test_empty_lists_are_sent);
	RUN_TEST(test_send_error_reported);
}
