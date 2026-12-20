/* rules.h - pure parsing/validation/conversion of the Node read API response
 * (GET /api/firewall/rules) into the ruleset the kernel will receive.
 *
 * Nothing here does I/O: the caller hands in the response bytes and gets
 * either a complete ruleset or a rejection of the whole response (plan
 * rulings 4, 5, 6, 9). Tested without a kernel or a network.
 */
#ifndef FW_RULES_H
#define FW_RULES_H

#include <stddef.h>
#include <stdint.h>

#include "firewall_protocol.h"

struct fw_rule {
	uint32_t id;          /* database id, logging only */
	uint8_t  type;        /* FIREWALL_RULE_TYPE_IP or FIREWALL_RULE_TYPE_PORT */
	uint32_t ipv4_be;     /* network byte order; 0 unless type IP */
	uint16_t port;        /* host byte order; 0 unless type PORT */
	uint8_t  direction;   /* FIREWALL_DIR_ANY/SRC/DST if type IP; 0 (UNSPEC) if type PORT */
};

struct fw_ruleset {
	size_t count;
	struct fw_rule rules[FIREWALL_MAX_RULES];
};

struct fw_parse_stats {
	size_t skipped_inactive;    /* supported type+mode, active == false */
	size_t skipped_domain;      /* every entry of domains.blacklist + domains.whitelist */
	size_t skipped_whitelist;   /* every entry of ips.whitelist + ports.whitelist */
};

enum fw_parse_result {
	FW_PARSE_OK = 0,
	FW_PARSE_ERR_JSON,      /* not JSON, truncated, trailing bytes, too deep, empty,
				 * or a NUL byte (raw or escaped) in the body */
	FW_PARSE_ERR_SHAPE,     /* top level / group / list missing, duplicated or wrong type */
	FW_PARSE_ERR_RULE,      /* a supported-group entry is invalid */
	FW_PARSE_ERR_TOO_MANY,  /* more than FIREWALL_MAX_RULES active supported rules */
	FW_PARSE_ERR_NOMEM,     /* allocation failed; nothing parsed, outputs untouched */
};

/* Parse exactly len bytes at json (NOT necessarily NUL-terminated).
 * On FW_PARSE_OK, *out and *stats are filled. On any other result both are
 * left untouched, so a caller that keeps its previous ruleset on error needs
 * no extra discipline. On FW_PARSE_ERR_RULE, *bad_index (if not NULL) is the
 * 0-based position of the offending entry inside its list.
 */
enum fw_parse_result fw_parse_rules(const char *json, size_t len,
				    struct fw_ruleset *out,
				    struct fw_parse_stats *stats,
				    size_t *bad_index);

/* Stable reason code for logs; never NULL. */
const char *fw_parse_result_str(enum fw_parse_result result);

#endif /* FW_RULES_H */
