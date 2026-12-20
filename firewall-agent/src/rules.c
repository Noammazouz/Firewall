/* rules.c - pure parse/validate/convert of the Node API response.
 *
 * No I/O, no logging, no file-scope state (AGENT.md: rules.c is pure). The
 * caller gets either a complete ruleset or a rejection of the whole response;
 * *out and *stats are only written on success so "keep the last valid
 * state" holds by construction (plan rulings 5, 9).
 */
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include <cjson/cJSON.h>

#include "rules.h"

#define IPV4_OCTETS		4
#define IPV4_OCTET_MAX		255u
#define IPV4_OCTET_DIGITS	3
#define IPV4_MAX_LEN		15	/* "255.255.255.255" */
#define RULE_ID_MIN		1.0
#define RULE_ID_MAX		((double)INT32_MAX)	/* DB column is serial */

/* The UTF-8 byte order mark: cJSON would silently skip it, strict JSON
 * does not allow it, so we reject it ourselves.
 */
#define BOM_LEN			3

/* The JSON escape \uXXXX: backslash, 'u', then four hex digits. */
#define JSON_U_ESCAPE_LEN	6u
#define JSON_U_DIGITS		4u

/* The one key lookup the parser uses. Returns the member only if the key
 * appears exactly once (case-sensitive); zero or duplicate -> NULL, because
 * a duplicated key is ambiguous input and must never be resolved by
 * "first wins" (cJSON keeps duplicates as separate children).
 */
static const cJSON *get_unique(const cJSON *obj, const char *key)
{
	const cJSON *found = NULL;
	const cJSON *it;

	cJSON_ArrayForEach(it, obj) {
		if (it->string != NULL && strcmp(it->string, key) == 0) {
			if (found != NULL)
				return NULL;
			found = it;
		}
	}
	return found;
}

/* Lookup for an OPTIONAL key. get_unique() cannot be used for it: it returns
 * NULL both for absent and for duplicated, and for the direction key absent
 * means ANY - so a duplicated key would be silently read as ANY.
 * Returns false on a duplicate (ambiguous input -> invalid). On true, *out
 * is the single member, or NULL when the key is absent.
 */
static bool get_optional_unique(const cJSON *obj, const char *key,
				const cJSON **out)
{
	const cJSON *found = NULL;
	const cJSON *it;

	cJSON_ArrayForEach(it, obj) {
		if (it->string != NULL && strcmp(it->string, key) == 0) {
			if (found != NULL)
				return false;
			found = it;
		}
	}
	*out = found;
	return true;
}

/* The wire names of a direction and their protocol values. */
static const struct {
	const char *name;
	uint8_t value;
} direction_names[] = {
	{ "any", FIREWALL_DIR_ANY },
	{ "src", FIREWALL_DIR_SRC },
	{ "dst", FIREWALL_DIR_DST },
};

/* Map a JSON value to a protocol direction. Only a string equal (exact,
 * case-sensitive) to one of the three names qualifies; null, numbers,
 * booleans, containers and every other string do not.
 */
static bool direction_from_json(const cJSON *item, uint8_t *out)
{
	size_t i;

	if (!cJSON_IsString(item) || item->valuestring == NULL)
		return false;
	for (i = 0; i < sizeof(direction_names) / sizeof(direction_names[0]);
	     i++) {
		if (strcmp(item->valuestring, direction_names[i].name) == 0) {
			*out = direction_names[i].value;
			return true;
		}
	}
	return false;
}

static size_t array_len(const cJSON *arr)
{
	size_t n = 0;
	const cJSON *it;

	cJSON_ArrayForEach(it, arr)
		n++;
	return n;
}

/* True if n is a JSON number holding an integer in [lo, hi]. NaN fails the
 * range test, so it is rejected too.
 */
static bool get_uint_in_range(const cJSON *n, double lo, double hi,
			      uint32_t *out)
{
	double d;
	uint32_t v;

	if (!cJSON_IsNumber(n))
		return false;
	d = n->valuedouble;
	if (!(d >= lo && d <= hi))
		return false;
	v = (uint32_t)d;	/* in range, so the cast is defined */
	if ((double)v != d)	/* fractional part */
		return false;
	*out = v;
	return true;
}

static bool str_equals(const cJSON *item, const char *expected)
{
	return cJSON_IsString(item) && item->valuestring != NULL &&
	       strcmp(item->valuestring, expected) == 0;
}

/* Same rule as Python's IPv4Address (value_objects/ip_address.py): four
 * decimal octets 0-255, no leading zeros, ASCII digits only, nothing else.
 * Written by hand on purpose: inet_pton's accepted set is platform-specific.
 * On success *be holds the address in network byte order.
 */
static bool parse_ipv4(const char *s, uint32_t *be)
{
	uint8_t bytes[IPV4_OCTETS];
	size_t pos = 0;
	size_t i;

	if (strlen(s) > IPV4_MAX_LEN)
		return false;

	for (i = 0; i < IPV4_OCTETS; i++) {
		size_t start = pos;
		unsigned int val = 0;

		while (s[pos] >= '0' && s[pos] <= '9') {
			val = val * 10u + (unsigned int)(s[pos] - '0');
			pos++;
			if (pos - start > IPV4_OCTET_DIGITS)
				return false;
		}
		if (pos == start)			/* no digits */
			return false;
		if (pos - start > 1 && s[start] == '0')	/* leading zero */
			return false;
		if (val > IPV4_OCTET_MAX)
			return false;
		bytes[i] = (uint8_t)val;

		if (i + 1 < IPV4_OCTETS) {
			if (s[pos] != '.')
				return false;
			pos++;
		}
	}
	if (s[pos] != '\0')
		return false;

	/* Bytes in textual order == network order, whatever the host is. */
	memcpy(be, bytes, sizeof(*be));
	return true;
}

/* Validate one entry of ips.blacklist (is_ip) or ports.blacklist.
 * Inactive entries are validated exactly like active ones (ruling 5).
 */
static bool parse_entry(const cJSON *el, bool is_ip, struct fw_rule *rule,
			bool *active)
{
	const cJSON *id, *type, *mode, *act, *value, *dir;
	uint32_t num;
	uint8_t dir_val = FIREWALL_DIR_ANY;

	memset(rule, 0, sizeof(*rule));
	if (!cJSON_IsObject(el))
		return false;

	id = get_unique(el, "id");
	type = get_unique(el, "type");
	mode = get_unique(el, "mode");
	act = get_unique(el, "active");
	value = get_unique(el, "value");
	if (id == NULL || type == NULL || mode == NULL || act == NULL ||
	    value == NULL)
		return false;

	if (!get_uint_in_range(id, RULE_ID_MIN, RULE_ID_MAX, &num))
		return false;
	rule->id = num;

	/* A type mismatch is invalid, never re-filed ("no silent
	 * reinterpretation").
	 */
	if (!str_equals(type, is_ip ? "ip" : "port"))
		return false;
	if (!str_equals(mode, "blacklist"))
		return false;

	if (!cJSON_IsBool(act))
		return false;
	*active = cJSON_IsTrue(act);

	/* Optional key: absent means ANY (an older API), a duplicate or an
	 * unknown value is invalid. Checked for inactive entries too.
	 */
	dir = NULL;
	if (!get_optional_unique(el, "direction", &dir))
		return false;
	if (dir != NULL && !direction_from_json(dir, &dir_val))
		return false;

	if (is_ip) {
		if (!cJSON_IsString(value) || value->valuestring == NULL)
			return false;
		if (!parse_ipv4(value->valuestring, &rule->ipv4_be))
			return false;
		rule->type = FIREWALL_RULE_TYPE_IP;
		rule->direction = dir_val;
	} else {
		/* Ports match the destination port only (ruling 2): a
		 * direction other than ANY makes no sense and is rejected;
		 * the field stays 0.
		 */
		if (dir_val != FIREWALL_DIR_ANY)
			return false;
		if (!get_uint_in_range(value, FIREWALL_PORT_MIN,
				       FIREWALL_PORT_MAX, &num))
			return false;
		rule->port = (uint16_t)num;
		rule->type = FIREWALL_RULE_TYPE_PORT;
	}
	return true;
}

static enum fw_parse_result process_list(const cJSON *list, bool is_ip,
					 struct fw_ruleset *scratch,
					 struct fw_parse_stats *stats,
					 size_t *bad_index)
{
	const cJSON *el;
	size_t idx = 0;

	cJSON_ArrayForEach(el, list) {
		struct fw_rule rule;
		bool active = false;

		if (!parse_entry(el, is_ip, &rule, &active)) {
			if (bad_index != NULL)
				*bad_index = idx;
			return FW_PARSE_ERR_RULE;
		}
		if (!active) {
			stats->skipped_inactive++;
		} else {
			if (scratch->count >= FIREWALL_MAX_RULES)
				return FW_PARSE_ERR_TOO_MANY;
			scratch->rules[scratch->count++] = rule;
		}
		idx++;
	}
	return FW_PARSE_OK;
}

/* Find group `name` (an object) with exactly one `blacklist` and one
 * `whitelist` array.
 */
static bool get_group(const cJSON *root, const char *name,
		      const cJSON **blacklist, const cJSON **whitelist)
{
	const cJSON *group = get_unique(root, name);

	if (group == NULL || !cJSON_IsObject(group))
		return false;
	*blacklist = get_unique(group, "blacklist");
	*whitelist = get_unique(group, "whitelist");
	return *blacklist != NULL && cJSON_IsArray(*blacklist) &&
	       *whitelist != NULL && cJSON_IsArray(*whitelist);
}

static bool is_json_space(char c)
{
	return c == ' ' || c == '\t' || c == '\n' || c == '\r';
}

/* cJSON decodes the escape \u0000 into a real NUL byte inside the string,
 * after which every C string comparison sees only the prefix (a value
 * "8.8.8.8\u0000junk" would read as "8.8.8.8"). A genuine Node response
 * never contains a NUL, raw or escaped, so either makes the body malformed.
 * One pass, bounded by len: nothing at or past json + len is read. After a
 * backslash the escaped byte is skipped, so "\\u0000" (an escaped backslash
 * followed by the text u0000) is not a match. A backslash outside a string
 * is invalid JSON; cJSON rejects it after this scan.
 */
static bool has_embedded_nul(const char *json, size_t len)
{
	size_t i;

	if (memchr(json, '\0', len) != NULL)
		return true;
	for (i = 0; i < len; i++) {
		if (json[i] != '\\')
			continue;
		if (len - i < 2u)
			break;          /* lone trailing backslash */
		if (json[i + 1] == 'u' && len - i >= JSON_U_ESCAPE_LEN &&
		    memcmp(&json[i + 2], "0000", JSON_U_DIGITS) == 0)
			return true;
		i++;                    /* skip the escaped byte */
	}
	return false;
}

enum fw_parse_result fw_parse_rules(const char *json, size_t len,
				    struct fw_ruleset *out,
				    struct fw_parse_stats *stats,
				    size_t *bad_index)
{
	static const unsigned char bom[BOM_LEN] = { 0xEF, 0xBB, 0xBF };
	const cJSON *ips_bl, *ips_wl, *dom_bl, *dom_wl, *ports_bl, *ports_wl;
	struct fw_parse_stats local;
	struct fw_ruleset *scratch;
	enum fw_parse_result res;
	const char *end = NULL;
	cJSON *root;
	size_t i;

	if (json == NULL || len == 0 || out == NULL || stats == NULL)
		return FW_PARSE_ERR_JSON;
	if (len >= BOM_LEN && memcmp(json, bom, BOM_LEN) == 0)
		return FW_PARSE_ERR_JSON;
	if (has_embedded_nul(json, len))
		return FW_PARSE_ERR_JSON;

	/* Length-bounded: the buffer is not NUL-terminated. With
	 * require_null_terminated == 0 the parser stops after the value, and
	 * we check the tail ourselves.
	 */
	root = cJSON_ParseWithLengthOpts(json, len, &end, 0);
	if (root == NULL)
		return FW_PARSE_ERR_JSON;
	if (end == NULL || end < json || end > json + len) {
		cJSON_Delete(root);
		return FW_PARSE_ERR_JSON;
	}
	for (i = (size_t)(end - json); i < len; i++) {
		if (!is_json_space(json[i])) {
			cJSON_Delete(root);
			return FW_PARSE_ERR_JSON;
		}
	}

	if (!cJSON_IsObject(root) ||
	    !get_group(root, "ips", &ips_bl, &ips_wl) ||
	    !get_group(root, "domains", &dom_bl, &dom_wl) ||
	    !get_group(root, "ports", &ports_bl, &ports_wl)) {
		cJSON_Delete(root);
		return FW_PARSE_ERR_SHAPE;
	}

	scratch = calloc(1, sizeof(*scratch));
	if (scratch == NULL) {
		cJSON_Delete(root);
		return FW_PARSE_ERR_NOMEM;	/* reject, keep state */
	}
	memset(&local, 0, sizeof(local));

	/* Ruling 4: domains and whitelists are unsupported - counted only. */
	local.skipped_domain = array_len(dom_bl) + array_len(dom_wl);
	local.skipped_whitelist = array_len(ips_wl) + array_len(ports_wl);

	res = process_list(ips_bl, true, scratch, &local, bad_index);
	if (res == FW_PARSE_OK)
		res = process_list(ports_bl, false, scratch, &local, bad_index);

	if (res == FW_PARSE_OK) {
		*out = *scratch;
		*stats = local;
	}
	free(scratch);
	cJSON_Delete(root);
	return res;
}

const char *fw_parse_result_str(enum fw_parse_result result)
{
	switch (result) {
	case FW_PARSE_OK:
		return "ok";
	case FW_PARSE_ERR_JSON:
		return "invalid-json";
	case FW_PARSE_ERR_SHAPE:
		return "invalid-shape";
	case FW_PARSE_ERR_RULE:
		return "invalid-rule";
	case FW_PARSE_ERR_TOO_MANY:
		return "too-many-rules";
	case FW_PARSE_ERR_NOMEM:
		return "out-of-memory";
	}
	return "unknown";
}
