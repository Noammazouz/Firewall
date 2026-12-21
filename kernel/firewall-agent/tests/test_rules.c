/* Unit tests for src/rules.c: parse, validate and convert the Node API
 * response. No kernel, no network. Big inputs are generated here, not
 * checked in as fixtures.
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <cjson/cJSON.h>

#include "fixture.h"
#include "rules.h"
#include "test_harness.h"

/* --- helpers (none of these start with "static void test_") ------------- */

#define EMPTY_GROUP "{\"blacklist\":[],\"whitelist\":[]}"
#define RULE_FMT "{\"id\":%s,\"userId\":1,\"type\":%s,\"mode\":%s," \
		 "\"active\":%s,\"value\":%s,\"expiresAt\":null}"
#define BODY_FMT "{\"ips\":{\"blacklist\":[%s],\"whitelist\":[]}," \
		 "\"domains\":" EMPTY_GROUP "," \
		 "\"ports\":{\"blacklist\":[%s],\"whitelist\":[]}}"
#define BIG_N 100000
#define OVER_MAX (FIREWALL_MAX_RULES + 1)
#define POISON 0xA5

static enum fw_parse_result run_str(const char *s, struct fw_ruleset *out,
				    struct fw_parse_stats *st, size_t *bi)
{
	return fw_parse_rules(s, strlen(s), out, st, bi);
}

/* One rule entry; every argument is a JSON fragment (quotes included). */
static char *mk_rule(const char *id, const char *type, const char *mode,
		     const char *active, const char *value)
{
	int n = snprintf(NULL, 0, RULE_FMT, id, type, mode, active, value);
	char *p;

	if (n < 0)
		return NULL;
	p = malloc((size_t)n + 1);
	if (p != NULL)
		snprintf(p, (size_t)n + 1, RULE_FMT, id, type, mode, active,
			 value);
	return p;
}

static char *ip_rule(const char *value_json)
{
	return mk_rule("10", "\"ip\"", "\"blacklist\"", "true", value_json);
}

static char *port_rule(const char *value_json)
{
	return mk_rule("30", "\"port\"", "\"blacklist\"", "true", value_json);
}

/* A full response with the given comma-separated entries in the two
 * supported lists.
 */
static char *body_with(const char *ips_bl, const char *ports_bl)
{
	int n = snprintf(NULL, 0, BODY_FMT, ips_bl, ports_bl);
	char *p;

	if (n < 0)
		return NULL;
	p = malloc((size_t)n + 1);
	if (p != NULL)
		snprintf(p, (size_t)n + 1, BODY_FMT, ips_bl, ports_bl);
	return p;
}

/* Parse body_with(ips_bl, ports_bl); returns the parse result. */
static enum fw_parse_result run_lists(const char *ips_bl, const char *ports_bl,
				      struct fw_ruleset *out,
				      struct fw_parse_stats *st, size_t *bi)
{
	char *body = body_with(ips_bl, ports_bl);
	enum fw_parse_result res;

	ASSERT_TRUE(body != NULL);
	if (body == NULL)
		return FW_PARSE_ERR_JSON;
	res = run_str(body, out, st, bi);
	free(body);
	return res;
}

/* One IP entry in `ips`, parse, return the result. */
static enum fw_parse_result run_ip_value(const char *value_json,
					 struct fw_ruleset *out)
{
	struct fw_parse_stats st;
	char *rule = ip_rule(value_json);
	enum fw_parse_result res;

	ASSERT_TRUE(rule != NULL);
	if (rule == NULL)
		return FW_PARSE_ERR_JSON;
	res = run_lists(rule, "", out, &st, NULL);
	free(rule);
	return res;
}

/* One custom entry in ips (or ports when in_ports), parse, return result. */
static enum fw_parse_result run_entry(const char *entry, int in_ports)
{
	struct fw_ruleset out;
	struct fw_parse_stats st;

	return in_ports ? run_lists("", entry, &out, &st, NULL)
			: run_lists(entry, "", &out, &st, NULL);
}

static void check_ip(const struct fw_rule *r, uint32_t id, uint8_t a,
		     uint8_t b, uint8_t c, uint8_t d)
{
	const uint8_t expected[4] = { a, b, c, d };

	ASSERT_EQ_INT(r->id, id);
	ASSERT_EQ_INT(r->type, FIREWALL_RULE_TYPE_IP);
	ASSERT_TRUE(memcmp(&r->ipv4_be, expected, sizeof(expected)) == 0);
	ASSERT_EQ_INT(r->port, 0);
}

/* n comma-separated active IP entries; if inactive_at < n that one is
 * "active":false. Caller free()s.
 */
static char *many_ip_rules(size_t n, size_t inactive_at)
{
	size_t cap = n * 128 + 16;
	char *buf = malloc(cap);
	size_t used = 0;
	size_t i;

	if (buf == NULL)
		return NULL;
	buf[0] = '\0';
	for (i = 0; i < n; i++) {
		int w = snprintf(buf + used, cap - used,
				 "%s{\"id\":%zu,\"type\":\"ip\","
				 "\"mode\":\"blacklist\",\"value\":"
				 "\"10.%zu.%zu.1\",\"active\":%s,"
				 "\"expiresAt\":null}",
				 i == 0 ? "" : ",", i + 1, (i / 256) % 256,
				 i % 256, i == inactive_at ? "false" : "true");

		if (w < 0 || (size_t)w >= cap - used) {
			free(buf);
			return NULL;
		}
		used += (size_t)w;
	}
	return buf;
}

/* --- T1: the realistic fixture ------------------------------------------ */

static void test_grouped_fixture(void)
{
	struct fw_ruleset out;
	struct fw_parse_stats st;
	size_t len = 0;
	char *json = fixture_load("api_rules_grouped.json", &len);
	enum fw_parse_result res;

	ASSERT_TRUE(json != NULL);
	if (json == NULL)
		return;
	res = fw_parse_rules(json, len, &out, &st, NULL);
	ASSERT_EQ_INT(res, FW_PARSE_OK);
	ASSERT_EQ_INT(out.count, 3);
	if (out.count == 3) {
		check_ip(&out.rules[0], 10, 192, 168, 1, 20);
		check_ip(&out.rules[1], 11, 8, 8, 8, 8);
		ASSERT_EQ_INT(out.rules[0].direction, FIREWALL_DIR_SRC);
		ASSERT_EQ_INT(out.rules[1].direction, FIREWALL_DIR_DST);
		ASSERT_EQ_INT(out.rules[2].direction, 0);
		ASSERT_EQ_INT(out.rules[2].id, 30);
		ASSERT_EQ_INT(out.rules[2].type, FIREWALL_RULE_TYPE_PORT);
		ASSERT_EQ_INT(out.rules[2].port, 8080);
		ASSERT_EQ_INT(out.rules[2].ipv4_be, 0);
	}
	ASSERT_EQ_INT(st.skipped_inactive, 1);
	ASSERT_EQ_INT(st.skipped_domain, 2);
	ASSERT_EQ_INT(st.skipped_whitelist, 2);
	free(json);
}

/* --- T2/T3: empty and all-skipped are valid ----------------------------- */

static void test_empty_ruleset_is_valid(void)
{
	struct fw_ruleset out;
	struct fw_parse_stats st;

	memset(&st, POISON, sizeof(st));
	ASSERT_EQ_INT(run_lists("", "", &out, &st, NULL), FW_PARSE_OK);
	ASSERT_EQ_INT(out.count, 0);
	ASSERT_EQ_INT(st.skipped_inactive, 0);
	ASSERT_EQ_INT(st.skipped_domain, 0);
	ASSERT_EQ_INT(st.skipped_whitelist, 0);
}

static void test_only_skipped_rules_is_valid_empty(void)
{
	/* Unsupported lists are never inspected beyond "is an array", so
	 * garbage elements there must not matter (ruling 4).
	 */
	struct fw_ruleset out;
	struct fw_parse_stats st;
	char *inactive_ip = mk_rule("1", "\"ip\"", "\"blacklist\"", "false",
				    "\"1.2.3.4\"");
	char *inactive_port = mk_rule("2", "\"port\"", "\"blacklist\"", "false",
				      "80");
	char buf[1024];

	ASSERT_TRUE(inactive_ip != NULL && inactive_port != NULL);
	if (inactive_ip == NULL || inactive_port == NULL) {
		free(inactive_ip);
		free(inactive_port);
		return;
	}
	snprintf(buf, sizeof(buf),
		 "{\"ips\":{\"blacklist\":[%s],\"whitelist\":[{\"x\":1}]},"
		 "\"domains\":{\"blacklist\":[1,2],\"whitelist\":[\"a\"]},"
		 "\"ports\":{\"blacklist\":[%s],\"whitelist\":[null]}}",
		 inactive_ip, inactive_port);
	ASSERT_EQ_INT(run_str(buf, &out, &st, NULL), FW_PARSE_OK);
	ASSERT_EQ_INT(out.count, 0);
	ASSERT_EQ_INT(st.skipped_inactive, 2);
	ASSERT_EQ_INT(st.skipped_domain, 3);
	ASSERT_EQ_INT(st.skipped_whitelist, 2);
	free(inactive_ip);
	free(inactive_port);
}

/* --- T4/T5: writer parity, every shared value-object case --------------- */

static void test_ipv4_value_object_cases(void)
{
	size_t len = 0;
	char *json = fixture_load("value-object-cases.json", &len);
	cJSON *root;
	const cJSON *cases;
	const cJSON *c;
	int seen = 0;

	ASSERT_TRUE(json != NULL);
	if (json == NULL)
		return;
	root = cJSON_ParseWithLength(json, len);
	ASSERT_TRUE(root != NULL);
	if (root == NULL) {
		free(json);
		return;
	}
	cases = cJSON_GetObjectItemCaseSensitive(root, "ipv4");
	cJSON_ArrayForEach(c, cases) {
		const cJSON *input = cJSON_GetObjectItemCaseSensitive(c,
								      "input");
		const cJSON *valid = cJSON_GetObjectItemCaseSensitive(c,
								      "valid");
		const cJSON *norm = cJSON_GetObjectItemCaseSensitive(c,
							     "normalized");
		char *value_json = cJSON_PrintUnformatted(input);
		struct fw_ruleset out;
		enum fw_parse_result res;

		ASSERT_TRUE(value_json != NULL);
		if (value_json == NULL)
			continue;
		res = run_ip_value(value_json, &out);
		if (cJSON_IsTrue(valid)) {
			unsigned int a = 0, b = 0, cc = 0, d = 0;

			ASSERT_EQ_INT(res, FW_PARSE_OK);
			ASSERT_EQ_INT(out.count, 1);
			if (res == FW_PARSE_OK && out.count == 1 &&
			    cJSON_IsString(norm) &&
			    sscanf(norm->valuestring, "%u.%u.%u.%u", &a, &b,
				   &cc, &d) == 4)
				check_ip(&out.rules[0], 10, (uint8_t)a,
					 (uint8_t)b, (uint8_t)cc, (uint8_t)d);
		} else {
			if (res != FW_PARSE_ERR_RULE)
				printf("  case rejected wrongly: %s\n",
				       value_json);
			ASSERT_EQ_INT(res, FW_PARSE_ERR_RULE);
		}
		cJSON_free(value_json);
		seen++;
	}
	ASSERT_TRUE(seen >= 20);	/* the file really had the cases */
	cJSON_Delete(root);
	free(json);
}

static void test_port_value_object_cases(void)
{
	size_t len = 0;
	char *json = fixture_load("value-object-cases.json", &len);
	cJSON *root;
	const cJSON *cases;
	const cJSON *c;
	int seen = 0;

	ASSERT_TRUE(json != NULL);
	if (json == NULL)
		return;
	root = cJSON_ParseWithLength(json, len);
	ASSERT_TRUE(root != NULL);
	if (root == NULL) {
		free(json);
		return;
	}
	cases = cJSON_GetObjectItemCaseSensitive(root, "port");
	cJSON_ArrayForEach(c, cases) {
		const cJSON *input = cJSON_GetObjectItemCaseSensitive(c,
								      "input");
		const cJSON *valid = cJSON_GetObjectItemCaseSensitive(c,
								      "valid");
		const cJSON *norm = cJSON_GetObjectItemCaseSensitive(c,
							     "normalized");
		char *value_json = cJSON_PrintUnformatted(input);
		char *rule = value_json != NULL ? port_rule(value_json) : NULL;
		struct fw_ruleset out;
		struct fw_parse_stats st;
		enum fw_parse_result res;

		ASSERT_TRUE(rule != NULL);
		if (rule == NULL) {
			cJSON_free(value_json);
			continue;
		}
		res = run_lists("", rule, &out, &st, NULL);
		if (cJSON_IsTrue(valid)) {
			ASSERT_EQ_INT(res, FW_PARSE_OK);
			ASSERT_EQ_INT(out.count, 1);
			if (res == FW_PARSE_OK && out.count == 1 &&
			    cJSON_IsNumber(norm)) {
				ASSERT_EQ_INT(out.rules[0].type,
					      FIREWALL_RULE_TYPE_PORT);
				ASSERT_EQ_INT(out.rules[0].port,
					      (uint16_t)norm->valuedouble);
			}
		} else {
			if (res != FW_PARSE_ERR_RULE)
				printf("  case rejected wrongly: %s\n",
				       value_json);
			ASSERT_EQ_INT(res, FW_PARSE_ERR_RULE);
		}
		free(rule);
		cJSON_free(value_json);
		seen++;
	}
	ASSERT_TRUE(seen >= 16);
	cJSON_Delete(root);
	free(json);
}

/* --- T6/T7/T8: field-level validation ----------------------------------- */

static void test_id_validation(void)
{
	static const char *const bad[] = {
		"0", "-1", "2147483648", "1.5", "\"10\"", "true", "null",
	};
	struct fw_ruleset out;
	struct fw_parse_stats st;
	char *rule;
	size_t i;

	for (i = 0; i < sizeof(bad) / sizeof(bad[0]); i++) {
		rule = mk_rule(bad[i], "\"ip\"", "\"blacklist\"", "true",
			       "\"1.1.1.1\"");
		ASSERT_TRUE(rule != NULL);
		if (rule == NULL)
			continue;
		if (run_entry(rule, 0) != FW_PARSE_ERR_RULE)
			printf("  id accepted: %s\n", bad[i]);
		ASSERT_EQ_INT(run_entry(rule, 0), FW_PARSE_ERR_RULE);
		free(rule);
	}

	/* bounds that must be accepted */
	rule = mk_rule("1", "\"ip\"", "\"blacklist\"", "true", "\"1.1.1.1\"");
	ASSERT_TRUE(rule != NULL);
	if (rule != NULL) {
		ASSERT_EQ_INT(run_lists(rule, "", &out, &st, NULL), FW_PARSE_OK);
		free(rule);
	}
	rule = mk_rule("2147483647", "\"ip\"", "\"blacklist\"", "true",
		       "\"1.1.1.1\"");
	ASSERT_TRUE(rule != NULL);
	if (rule != NULL) {
		ASSERT_EQ_INT(run_lists(rule, "", &out, &st, NULL), FW_PARSE_OK);
		ASSERT_EQ_INT(out.count, 1);
		if (out.count == 1)
			ASSERT_EQ_INT(out.rules[0].id, 2147483647);
		free(rule);
	}

	/* missing id */
	ASSERT_EQ_INT(run_entry("{\"type\":\"ip\",\"mode\":\"blacklist\","
				"\"active\":true,\"value\":\"1.1.1.1\"}", 0),
		      FW_PARSE_ERR_RULE);
}

static void test_active_validation(void)
{
	static const char *const bad[] = { "1", "0", "\"true\"", "null" };
	char *rule;
	size_t i;

	for (i = 0; i < sizeof(bad) / sizeof(bad[0]); i++) {
		rule = mk_rule("10", "\"ip\"", "\"blacklist\"", bad[i],
			       "\"1.1.1.1\"");
		ASSERT_TRUE(rule != NULL);
		if (rule == NULL)
			continue;
		if (run_entry(rule, 0) != FW_PARSE_ERR_RULE)
			printf("  active accepted: %s\n", bad[i]);
		ASSERT_EQ_INT(run_entry(rule, 0), FW_PARSE_ERR_RULE);
		free(rule);
	}
	ASSERT_EQ_INT(run_entry("{\"id\":10,\"type\":\"ip\","
				"\"mode\":\"blacklist\","
				"\"value\":\"1.1.1.1\"}", 0),
		      FW_PARSE_ERR_RULE);
}

static void test_type_and_mode_mismatch(void)
{
	char *rule;

	/* "port" entry filed under ips: invalid, not re-filed */
	rule = mk_rule("10", "\"port\"", "\"blacklist\"", "true",
		       "\"1.1.1.1\"");
	ASSERT_TRUE(rule != NULL);
	if (rule != NULL) {
		ASSERT_EQ_INT(run_entry(rule, 0), FW_PARSE_ERR_RULE);
		free(rule);
	}
	/* "ip" entry filed under ports */
	rule = mk_rule("10", "\"ip\"", "\"blacklist\"", "true", "80");
	ASSERT_TRUE(rule != NULL);
	if (rule != NULL) {
		ASSERT_EQ_INT(run_entry(rule, 1), FW_PARSE_ERR_RULE);
		free(rule);
	}
	/* whitelist mode inside a blacklist list, both groups */
	rule = mk_rule("10", "\"ip\"", "\"whitelist\"", "true", "\"1.1.1.1\"");
	ASSERT_TRUE(rule != NULL);
	if (rule != NULL) {
		ASSERT_EQ_INT(run_entry(rule, 0), FW_PARSE_ERR_RULE);
		free(rule);
	}
	rule = mk_rule("30", "\"port\"", "\"whitelist\"", "true", "80");
	ASSERT_TRUE(rule != NULL);
	if (rule != NULL) {
		ASSERT_EQ_INT(run_entry(rule, 1), FW_PARSE_ERR_RULE);
		free(rule);
	}
}

static void test_inactive_rule_still_validated(void)
{
	char *rule = mk_rule("10", "\"ip\"", "\"blacklist\"", "false",
			     "\"999.1.1.1\"");

	ASSERT_TRUE(rule != NULL);
	if (rule == NULL)
		return;
	ASSERT_EQ_INT(run_entry(rule, 0), FW_PARSE_ERR_RULE);
	free(rule);

	rule = mk_rule("30", "\"port\"", "\"blacklist\"", "false", "70000");
	ASSERT_TRUE(rule != NULL);
	if (rule == NULL)
		return;
	ASSERT_EQ_INT(run_entry(rule, 1), FW_PARSE_ERR_RULE);
	free(rule);
}

/* --- T10: shape ---------------------------------------------------------- */

static void test_shape_errors(void)
{
	struct fw_ruleset out;
	struct fw_parse_stats st;
	static const char *const shape_bad[] = {
		/* missing ports */
		"{\"ips\":" EMPTY_GROUP ",\"domains\":" EMPTY_GROUP "}",
		/* ips is an array */
		"{\"ips\":[],\"domains\":" EMPTY_GROUP ",\"ports\":"
		EMPTY_GROUP "}",
		/* blacklist is an object */
		"{\"ips\":{\"blacklist\":{},\"whitelist\":[]},\"domains\":"
		EMPTY_GROUP ",\"ports\":" EMPTY_GROUP "}",
		/* missing whitelist */
		"{\"ips\":{\"blacklist\":[]},\"domains\":" EMPTY_GROUP
		",\"ports\":" EMPTY_GROUP "}",
		/* top level is an array */
		"[]",
		/* top level is a string */
		"\"x\"",
		/* duplicate ips key */
		"{\"ips\":" EMPTY_GROUP ",\"ips\":" EMPTY_GROUP
		",\"domains\":" EMPTY_GROUP ",\"ports\":" EMPTY_GROUP "}",
		/* duplicate blacklist key */
		"{\"ips\":{\"blacklist\":[],\"blacklist\":[],\"whitelist\":[]},"
		"\"domains\":" EMPTY_GROUP ",\"ports\":" EMPTY_GROUP "}",
		/* wrong-case key is a different key: ips missing */
		"{\"IPS\":" EMPTY_GROUP ",\"domains\":" EMPTY_GROUP
		",\"ports\":" EMPTY_GROUP "}",
	};
	size_t i;

	for (i = 0; i < sizeof(shape_bad) / sizeof(shape_bad[0]); i++) {
		if (run_str(shape_bad[i], &out, &st, NULL) != FW_PARSE_ERR_SHAPE)
			printf("  shape case %zu not rejected as shape\n", i);
		ASSERT_EQ_INT(run_str(shape_bad[i], &out, &st, NULL),
			      FW_PARSE_ERR_SHAPE);
	}

	/* a rule that is a string: the entry is invalid, not the shape */
	ASSERT_EQ_INT(run_entry("\"x\"", 0), FW_PARSE_ERR_RULE);
	ASSERT_EQ_INT(run_entry("5", 1), FW_PARSE_ERR_RULE);

	/* duplicate key inside a rule */
	ASSERT_EQ_INT(run_entry("{\"id\":10,\"type\":\"ip\","
				"\"mode\":\"blacklist\",\"value\":\"1.1.1.1\","
				"\"active\":true,\"active\":false}", 0),
		      FW_PARSE_ERR_RULE);
	ASSERT_EQ_INT(run_entry("{\"id\":10,\"id\":11,\"type\":\"ip\","
				"\"mode\":\"blacklist\",\"value\":\"1.1.1.1\","
				"\"active\":true}", 0),
		      FW_PARSE_ERR_RULE);

	/* unknown extra keys are ignored (forward compatibility) */
	ASSERT_EQ_INT(run_str("{\"extra\":1,\"ips\":{\"blacklist\":[{\"id\":10,"
			      "\"type\":\"ip\",\"mode\":\"blacklist\","
			      "\"value\":\"1.1.1.1\",\"active\":true,"
			      "\"future\":[1]}],\"whitelist\":[],\"x\":0},"
			      "\"domains\":" EMPTY_GROUP ",\"ports\":"
			      EMPTY_GROUP "}", &out, &st, NULL),
		      FW_PARSE_OK);
	ASSERT_EQ_INT(out.count, 1);
}

/* --- T11/T12: JSON-level, and `len` is honoured ------------------------- */

static void test_json_errors(void)
{
	struct fw_ruleset out;
	struct fw_parse_stats st;
	size_t len = 0;
	char *json = fixture_load("api_rules_grouped.json", &len);
	char *deep;
	char *trail;

	ASSERT_EQ_INT(fw_parse_rules("{}", 0, &out, &st, NULL),
		      FW_PARSE_ERR_JSON);
	ASSERT_EQ_INT(fw_parse_rules(NULL, 5, &out, &st, NULL),
		      FW_PARSE_ERR_JSON);
	ASSERT_EQ_INT(run_str("{", &out, &st, NULL), FW_PARSE_ERR_JSON);
	ASSERT_EQ_INT(run_str("   ", &out, &st, NULL), FW_PARSE_ERR_JSON);
	ASSERT_EQ_INT(run_str("not json", &out, &st, NULL), FW_PARSE_ERR_JSON);
	/* UTF-8 BOM: strict JSON forbids it */
	ASSERT_EQ_INT(run_str("\xEF\xBB\xBF{}", &out, &st, NULL),
		      FW_PARSE_ERR_JSON);

	/* 2000 nested arrays, not terminated by a NUL */
	deep = malloc(2000);
	ASSERT_TRUE(deep != NULL);
	if (deep != NULL) {
		memset(deep, '[', 2000);
		ASSERT_EQ_INT(fw_parse_rules(deep, 2000, &out, &st, NULL),
			      FW_PARSE_ERR_JSON);
		free(deep);
	}

	ASSERT_TRUE(json != NULL);
	if (json == NULL)
		return;

	/* truncated at half its length */
	ASSERT_EQ_INT(fw_parse_rules(json, len / 2, &out, &st, NULL),
		      FW_PARSE_ERR_JSON);

	/* trailing garbage after a complete value */
	trail = malloc(len + 1);
	ASSERT_TRUE(trail != NULL);
	if (trail != NULL) {
		memcpy(trail, json, len);
		trail[len] = 'x';
		ASSERT_EQ_INT(fw_parse_rules(trail, len + 1, &out, &st, NULL),
			      FW_PARSE_ERR_JSON);
		free(trail);
	}
	free(json);
}

static void test_len_is_respected(void)
{
	struct fw_ruleset out;
	struct fw_parse_stats st;
	char *body = body_with("", "");
	size_t len;
	char *exact;
	char *padded;

	ASSERT_TRUE(body != NULL);
	if (body == NULL)
		return;
	len = strlen(body);

	/* exact-size heap copy: any read past len is an ASan report */
	exact = malloc(len);
	ASSERT_TRUE(exact != NULL);
	if (exact != NULL) {
		memcpy(exact, body, len);
		ASSERT_EQ_INT(fw_parse_rules(exact, len, &out, &st, NULL),
			      FW_PARSE_OK);
		free(exact);
	}

	/* bytes after len are garbage and must be ignored */
	padded = malloc(len + 8);
	ASSERT_TRUE(padded != NULL);
	if (padded != NULL) {
		memcpy(padded, body, len);
		memcpy(padded + len, "garbage!", 8);
		ASSERT_EQ_INT(fw_parse_rules(padded, len, &out, &st, NULL),
			      FW_PARSE_OK);
		free(padded);
	}

	/* trailing JSON whitespace inside len is fine */
	padded = malloc(len + 2);
	ASSERT_TRUE(padded != NULL);
	if (padded != NULL) {
		memcpy(padded, body, len);
		padded[len] = '\n';
		padded[len + 1] = ' ';
		ASSERT_EQ_INT(fw_parse_rules(padded, len + 2, &out, &st, NULL),
			      FW_PARSE_OK);
		free(padded);
	}
	free(body);
}

/* --- T13/T14: bounds ----------------------------------------------------- */

static void test_max_rules_boundary(void)
{
	struct fw_ruleset out;
	struct fw_parse_stats st;
	char *rules;

	rules = many_ip_rules(FIREWALL_MAX_RULES, FIREWALL_MAX_RULES);
	ASSERT_TRUE(rules != NULL);
	if (rules != NULL) {
		ASSERT_EQ_INT(run_lists(rules, "", &out, &st, NULL),
			      FW_PARSE_OK);
		ASSERT_EQ_INT(out.count, FIREWALL_MAX_RULES);
		if (out.count == FIREWALL_MAX_RULES)
			ASSERT_EQ_INT(out.rules[FIREWALL_MAX_RULES - 1].id,
				      FIREWALL_MAX_RULES);
		free(rules);
	}

	rules = many_ip_rules(OVER_MAX, OVER_MAX);
	ASSERT_TRUE(rules != NULL);
	if (rules != NULL) {
		ASSERT_EQ_INT(run_lists(rules, "", &out, &st, NULL),
			      FW_PARSE_ERR_TOO_MANY);
		free(rules);
	}

	/* 1025 entries but one inactive: 1024 active is allowed */
	rules = many_ip_rules(OVER_MAX, 7);
	ASSERT_TRUE(rules != NULL);
	if (rules != NULL) {
		ASSERT_EQ_INT(run_lists(rules, "", &out, &st, NULL),
			      FW_PARSE_OK);
		ASSERT_EQ_INT(out.count, FIREWALL_MAX_RULES);
		ASSERT_EQ_INT(st.skipped_inactive, 1);
		free(rules);
	}
}

static void test_huge_strings_do_not_crash(void)
{
	struct fw_ruleset out;
	char *value = malloc(BIG_N + 3);
	char *digits = malloc(BIG_N + 1);

	ASSERT_TRUE(value != NULL && digits != NULL);
	if (value == NULL || digits == NULL) {
		free(value);
		free(digits);
		return;
	}
	value[0] = '"';
	memset(value + 1, 'a', BIG_N);
	value[BIG_N + 1] = '"';
	value[BIG_N + 2] = '\0';
	ASSERT_EQ_INT(run_ip_value(value, &out), FW_PARSE_ERR_RULE);

	/* a 100000-digit "port": whatever the layer, it must be rejected */
	memset(digits, '9', BIG_N);
	digits[BIG_N] = '\0';
	{
		char *rule = port_rule(digits);
		struct fw_parse_stats st;

		ASSERT_TRUE(rule != NULL);
		if (rule != NULL) {
			ASSERT_TRUE(run_lists("", rule, &out, &st, NULL) !=
				    FW_PARSE_OK);
			free(rule);
		}
	}
	free(value);
	free(digits);
}

/* --- T15: nothing is written on any error ------------------------------- */

static void check_untouched_on(const char *label, const char *json,
			       enum fw_parse_result expected)
{
	struct fw_ruleset out, out_before;
	struct fw_parse_stats st, st_before;
	enum fw_parse_result res;

	memset(&out, POISON, sizeof(out));
	memset(&st, POISON, sizeof(st));
	memcpy(&out_before, &out, sizeof(out));
	memcpy(&st_before, &st, sizeof(st));

	res = run_str(json, &out, &st, NULL);
	if (res != expected)
		printf("  %s: got %s\n", label, fw_parse_result_str(res));
	ASSERT_EQ_INT(res, expected);
	if (memcmp(&out, &out_before, sizeof(out)) != 0)
		printf("  %s: *out was modified\n", label);
	ASSERT_TRUE(memcmp(&out, &out_before, sizeof(out)) == 0);
	if (memcmp(&st, &st_before, sizeof(st)) != 0)
		printf("  %s: *stats was modified\n", label);
	ASSERT_TRUE(memcmp(&st, &st_before, sizeof(st)) == 0);
}

static void test_outputs_untouched_on_error(void)
{
	char *good = ip_rule("\"1.1.1.1\"");
	char *bad = ip_rule("\"999.1.1.1\"");
	char *list_good_then_bad = NULL;
	char *over = many_ip_rules(OVER_MAX, OVER_MAX);
	char *body;

	ASSERT_TRUE(good != NULL && bad != NULL && over != NULL);
	if (good == NULL || bad == NULL || over == NULL)
		goto out;

	check_untouched_on("json", "{", FW_PARSE_ERR_JSON);
	check_untouched_on("shape", "[]", FW_PARSE_ERR_SHAPE);

	/* a valid rule first, then an invalid one: a half-built result must
	 * never leak into *out
	 */
	list_good_then_bad = malloc(strlen(good) + strlen(bad) + 2);
	ASSERT_TRUE(list_good_then_bad != NULL);
	if (list_good_then_bad == NULL)
		goto out;
	snprintf(list_good_then_bad, strlen(good) + strlen(bad) + 2, "%s,%s",
		 good, bad);
	body = body_with(list_good_then_bad, "");
	ASSERT_TRUE(body != NULL);
	if (body != NULL) {
		check_untouched_on("rule", body, FW_PARSE_ERR_RULE);
		free(body);
	}

	body = body_with(over, "");
	ASSERT_TRUE(body != NULL);
	if (body != NULL) {
		check_untouched_on("too_many", body, FW_PARSE_ERR_TOO_MANY);
		free(body);
	}
out:
	free(list_good_then_bad);
	free(good);
	free(bad);
	free(over);
}

/* --- spec 13: the direction field ---------------------------------------- */

/* One IP (or port) entry; dir_frag is a JSON member list inserted after
 * "value", e.g. "\"direction\":\"src\"" - or "" for none.
 */
static void mk_dir_entry(char *buf, size_t cap, int is_port,
			 const char *active, const char *dir_frag)
{
	snprintf(buf, cap,
		 "{\"id\":%s,\"type\":%s,\"mode\":\"blacklist\","
		 "\"active\":%s,\"value\":%s%s%s,\"expiresAt\":null}",
		 is_port ? "30" : "10", is_port ? "\"port\"" : "\"ip\"", active,
		 is_port ? "8080" : "\"1.1.1.1\"", dir_frag[0] ? "," : "",
		 dir_frag);
}

static enum fw_parse_result run_dir(int is_port, const char *active,
				    const char *dir_frag,
				    struct fw_ruleset *out)
{
	struct fw_parse_stats st;
	char entry[256];

	mk_dir_entry(entry, sizeof(entry), is_port, active, dir_frag);
	return is_port ? run_lists("", entry, out, &st, NULL)
		       : run_lists(entry, "", out, &st, NULL);
}

static void expect_dir(int is_port, const char *dir_frag, uint8_t expected)
{
	struct fw_ruleset out;
	enum fw_parse_result res = run_dir(is_port, "true", dir_frag, &out);

	if (res != FW_PARSE_OK)
		printf("  direction rejected: %s\n", dir_frag);
	ASSERT_EQ_INT(res, FW_PARSE_OK);
	ASSERT_EQ_INT(out.count, 1);
	if (res == FW_PARSE_OK && out.count == 1)
		ASSERT_EQ_INT(out.rules[0].direction, expected);
}

static void test_direction_values(void)
{
	expect_dir(0, "\"direction\":\"src\"", FIREWALL_DIR_SRC);
	expect_dir(0, "\"direction\":\"dst\"", FIREWALL_DIR_DST);
	expect_dir(0, "\"direction\":\"any\"", FIREWALL_DIR_ANY);
	expect_dir(0, "", FIREWALL_DIR_ANY);	/* an older API: no key */
	expect_dir(1, "", 0);
	expect_dir(1, "\"direction\":\"any\"", 0);
}

static void test_direction_invalid_rejects_poll(void)
{
	static const char *const bad[] = {
		"\"up\"", "\"SRC\"", "\"Src\"", "\" src\"", "\"src \"", "\"\"",
		"null", "1", "true", "{}", "[]",
	};
	char *good = ip_rule("\"1.1.1.1\"");
	char entry[256];
	char frag[64];
	char list[1024];
	char *body;
	struct fw_ruleset out;
	struct fw_parse_stats st;
	size_t idx = 99;
	size_t i;

	ASSERT_TRUE(good != NULL);
	for (i = 0; i < sizeof(bad) / sizeof(bad[0]); i++) {
		snprintf(frag, sizeof(frag), "\"direction\":%s", bad[i]);
		mk_dir_entry(entry, sizeof(entry), 0, "true", frag);
		body = body_with(entry, "");
		ASSERT_TRUE(body != NULL);
		if (body == NULL)
			continue;
		check_untouched_on(bad[i], body, FW_PARSE_ERR_RULE);
		free(body);
	}

	/* position: a valid entry first, the bad one second -> index 1 */
	if (good != NULL) {
		snprintf(frag, sizeof(frag), "\"direction\":%s", "\"up\"");
		mk_dir_entry(entry, sizeof(entry), 0, "true", frag);
		snprintf(list, sizeof(list), "%s,%s", good, entry);
		ASSERT_EQ_INT(run_lists(list, "", &out, &st, &idx),
			      FW_PARSE_ERR_RULE);
		ASSERT_EQ_INT(idx, 1);
	}
	free(good);
}

static void test_direction_duplicate_key_rejected(void)
{
	struct fw_ruleset out;

	/* the trap: get_unique() would read a duplicate as "absent" -> ANY */
	ASSERT_EQ_INT(run_dir(0, "true",
			      "\"direction\":\"src\",\"direction\":\"src\"", &out),
		      FW_PARSE_ERR_RULE);
	ASSERT_EQ_INT(run_dir(0, "true",
			      "\"direction\":\"src\",\"direction\":\"dst\"", &out),
		      FW_PARSE_ERR_RULE);
}

static void test_port_direction_rejected(void)
{
	static const char *const bad[] = { "\"src\"", "\"dst\"", "\"\"", "null" };
	struct fw_ruleset out;
	char frag[64];
	size_t i;

	for (i = 0; i < sizeof(bad) / sizeof(bad[0]); i++) {
		snprintf(frag, sizeof(frag), "\"direction\":%s", bad[i]);
		if (run_dir(1, "true", frag, &out) != FW_PARSE_ERR_RULE)
			printf("  port direction accepted: %s\n", bad[i]);
		ASSERT_EQ_INT(run_dir(1, "true", frag, &out), FW_PARSE_ERR_RULE);
	}
}

static void test_inactive_direction_still_validated(void)
{
	struct fw_ruleset out;

	ASSERT_EQ_INT(run_dir(0, "false", "\"direction\":\"up\"", &out),
		      FW_PARSE_ERR_RULE);
}

/* --- T16: bad_index ------------------------------------------------------ */

static void test_bad_index_reported(void)
{
	struct fw_ruleset out;
	struct fw_parse_stats st;
	char *good = ip_rule("\"1.1.1.1\"");
	char *bad = ip_rule("\"1.1.1\"");
	char *pgood = port_rule("80");
	char *pbad = port_rule("0");
	char buf[2048];
	size_t idx = 99;

	ASSERT_TRUE(good && bad && pgood && pbad);
	if (!good || !bad || !pgood || !pbad)
		goto out;

	snprintf(buf, sizeof(buf), "%s,%s,%s", good, good, bad);
	ASSERT_EQ_INT(run_lists(buf, "", &out, &st, &idx), FW_PARSE_ERR_RULE);
	ASSERT_EQ_INT(idx, 2);

	idx = 99;
	ASSERT_EQ_INT(run_lists("", pbad, &out, &st, &idx), FW_PARSE_ERR_RULE);
	ASSERT_EQ_INT(idx, 0);

	/* position is within the list that failed, not global */
	snprintf(buf, sizeof(buf), "%s,%s", pgood, pbad);
	idx = 99;
	ASSERT_EQ_INT(run_lists(good, buf, &out, &st, &idx),
		      FW_PARSE_ERR_RULE);
	ASSERT_EQ_INT(idx, 1);

	/* NULL bad_index is accepted */
	ASSERT_EQ_INT(run_lists(bad, "", &out, &st, NULL), FW_PARSE_ERR_RULE);
out:
	free(good);
	free(bad);
	free(pgood);
	free(pbad);
}

/* --- T17: reason strings ------------------------------------------------- */

static void test_result_strings(void)
{
	static const enum fw_parse_result all[] = {
		FW_PARSE_OK, FW_PARSE_ERR_JSON, FW_PARSE_ERR_SHAPE,
		FW_PARSE_ERR_RULE, FW_PARSE_ERR_TOO_MANY,
		FW_PARSE_ERR_NOMEM,
	};
	size_t n = sizeof(all) / sizeof(all[0]);
	size_t i, j;

	for (i = 0; i < n; i++) {
		const char *a = fw_parse_result_str(all[i]);

		ASSERT_TRUE(a != NULL);
		if (a == NULL)
			continue;
		ASSERT_TRUE(a[0] != '\0');
		for (j = i + 1; j < n; j++) {
			const char *b = fw_parse_result_str(all[j]);

			ASSERT_TRUE(b != NULL && strcmp(a, b) != 0);
		}
	}
}

/* --- spec 09 A3: an embedded NUL (raw or \u0000) rejects the body ------ */

#define BODY_DOMAIN_FMT "{\"ips\":" EMPTY_GROUP "," \
			"\"domains\":{\"blacklist\":[%s],\"whitelist\":[]}," \
			"\"ports\":" EMPTY_GROUP "}"

/* A full response with one entry in domains.blacklist (unsupported, so
 * only counted).
 */
static char *body_with_domain(const char *entry)
{
	int n = snprintf(NULL, 0, BODY_DOMAIN_FMT, entry);
	char *p;

	if (n < 0)
		return NULL;
	p = malloc((size_t)n + 1);
	if (p != NULL)
		snprintf(p, (size_t)n + 1, BODY_DOMAIN_FMT, entry);
	return p;
}

/* Like check_untouched_on(), but for exactly len bytes copied into an
 * exact-size heap buffer: any read at or past len is an ASan report.
 */
static void check_untouched_len(const char *label, const char *bytes,
				size_t len, enum fw_parse_result expected)
{
	struct fw_ruleset out, out_before;
	struct fw_parse_stats st, st_before;
	enum fw_parse_result res;
	char *exact = malloc(len);

	ASSERT_TRUE(exact != NULL);
	if (exact == NULL)
		return;
	memcpy(exact, bytes, len);
	memset(&out, POISON, sizeof(out));
	memset(&st, POISON, sizeof(st));
	memcpy(&out_before, &out, sizeof(out));
	memcpy(&st_before, &st, sizeof(st));

	res = fw_parse_rules(exact, len, &out, &st, NULL);
	if (res != expected)
		printf("  %s: got %s\n", label, fw_parse_result_str(res));
	ASSERT_EQ_INT(res, expected);
	if (memcmp(&out, &out_before, sizeof(out)) != 0)
		printf("  %s: *out was modified\n", label);
	ASSERT_TRUE(memcmp(&out, &out_before, sizeof(out)) == 0);
	if (memcmp(&st, &st_before, sizeof(st)) != 0)
		printf("  %s: *stats was modified\n", label);
	ASSERT_TRUE(memcmp(&st, &st_before, sizeof(st)) == 0);
	free(exact);
}

static void test_embedded_nul_rejected(void)
{
	/* the key "ips\u0000x" would otherwise match the group "ips" */
	static const char key_nul[] =
		"{\"ips\\u0000x\":" EMPTY_GROUP ","
		"\"domains\":" EMPTY_GROUP ","
		"\"ports\":" EMPTY_GROUP "}";
	static const char lone_backslash[] = "{\"ips\":\\";
	static const char short_escape[] = "{\"a\":\"\\u00";
	char *esc_rule = ip_rule("\"8.8.8.8\\u0000x\"");
	char *raw_rule = ip_rule("\"8.8.8.8#x\"");
	char *body;
	char *hash;
	size_t len;

	ASSERT_TRUE(esc_rule != NULL && raw_rule != NULL);
	if (esc_rule == NULL || raw_rule == NULL)
		goto out;

	/* \u0000 inside a rule's value: cJSON would read "8.8.8.8" */
	body = body_with(esc_rule, "");
	ASSERT_TRUE(body != NULL);
	if (body != NULL) {
		check_untouched_len("value_u0000", body, strlen(body),
				    FW_PARSE_ERR_JSON);
		free(body);
	}

	/* \u0000 inside an object key */
	check_untouched_len("key_u0000", key_nul, strlen(key_nul),
			    FW_PARSE_ERR_JSON);

	/* a raw 0x00 byte inside a string; len includes it and the rest */
	body = body_with(raw_rule, "");
	ASSERT_TRUE(body != NULL);
	if (body != NULL) {
		len = strlen(body);
		hash = strchr(body, '#');
		ASSERT_TRUE(hash != NULL);
		if (hash != NULL) {
			*hash = '\0';
			check_untouched_len("raw_nul", body, len,
					    FW_PARSE_ERR_JSON);
		}
		free(body);
	}

	/* truncated escapes at the very end: no read past len */
	check_untouched_len("lone_backslash", lone_backslash,
			    strlen(lone_backslash), FW_PARSE_ERR_JSON);
	check_untouched_len("short_u00", short_escape, strlen(short_escape),
			    FW_PARSE_ERR_JSON);
out:
	free(esc_rule);
	free(raw_rule);
}

/* The scan must not over-reject: an escaped backslash followed by the text
 * u0000, and a non-zero \u escape, are ordinary strings.
 */
static void test_escaped_backslash_u0000_allowed(void)
{
	struct fw_ruleset out;
	struct fw_parse_stats st;
	char *dom_bs = mk_rule("20", "\"domain\"", "\"blacklist\"", "true",
			       "\"\\\\u0000\"");
	char *dom_one = mk_rule("21", "\"domain\"", "\"blacklist\"", "true",
				"\"\\u0001\"");
	char *body;

	ASSERT_TRUE(dom_bs != NULL && dom_one != NULL);
	if (dom_bs == NULL || dom_one == NULL)
		goto out;

	body = body_with_domain(dom_bs);
	ASSERT_TRUE(body != NULL);
	if (body != NULL) {
		memset(&st, 0, sizeof(st));
		ASSERT_EQ_INT(run_str(body, &out, &st, NULL), FW_PARSE_OK);
		ASSERT_EQ_INT(st.skipped_domain, 1);
		free(body);
	}

	body = body_with_domain(dom_one);
	ASSERT_TRUE(body != NULL);
	if (body != NULL) {
		memset(&st, 0, sizeof(st));
		ASSERT_EQ_INT(run_str(body, &out, &st, NULL), FW_PARSE_OK);
		ASSERT_EQ_INT(st.skipped_domain, 1);
		free(body);
	}
out:
	free(dom_bs);
	free(dom_one);
}

/* --- T18: opt-in check against a real API response ---------------------- */

static void test_real_response(void)
{
	const char *path = getenv("FW_REAL_RESPONSE");
	struct fw_ruleset out;
	struct fw_parse_stats st;
	size_t len = 0;
	char *json;
	enum fw_parse_result res;

	if (path == NULL || path[0] == '\0') {
		printf("  SKIP (FW_REAL_RESPONSE not set)\n");
		return;
	}
	json = fixture_load_path(path, &len);
	ASSERT_TRUE(json != NULL);
	if (json == NULL)
		return;
	res = fw_parse_rules(json, len, &out, &st, NULL);
	printf("  real response: %s count=%zu skipped_inactive=%zu "
	       "skipped_domain=%zu skipped_whitelist=%zu\n",
	       fw_parse_result_str(res), res == FW_PARSE_OK ? out.count : 0,
	       st.skipped_inactive, st.skipped_domain, st.skipped_whitelist);
	ASSERT_EQ_INT(res, FW_PARSE_OK);
	free(json);
}

void run_rules_tests(void)
{
	RUN_TEST(test_grouped_fixture);
	RUN_TEST(test_empty_ruleset_is_valid);
	RUN_TEST(test_only_skipped_rules_is_valid_empty);
	RUN_TEST(test_ipv4_value_object_cases);
	RUN_TEST(test_port_value_object_cases);
	RUN_TEST(test_id_validation);
	RUN_TEST(test_active_validation);
	RUN_TEST(test_type_and_mode_mismatch);
	RUN_TEST(test_inactive_rule_still_validated);
	RUN_TEST(test_shape_errors);
	RUN_TEST(test_json_errors);
	RUN_TEST(test_len_is_respected);
	RUN_TEST(test_max_rules_boundary);
	RUN_TEST(test_huge_strings_do_not_crash);
	RUN_TEST(test_outputs_untouched_on_error);
	RUN_TEST(test_bad_index_reported);
	RUN_TEST(test_result_strings);
	RUN_TEST(test_real_response);
	RUN_TEST(test_embedded_nul_rejected);
	RUN_TEST(test_escaped_backslash_u0000_allowed);
	RUN_TEST(test_direction_values);
	RUN_TEST(test_direction_invalid_rejects_poll);
	RUN_TEST(test_direction_duplicate_key_rejected);
	RUN_TEST(test_port_direction_rejected);
	RUN_TEST(test_inactive_direction_still_validated);
}
