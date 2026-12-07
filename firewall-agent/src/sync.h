/* sync.h - one complete synchronization: fetch -> parse/validate/convert ->
 * send REPLACE_RULES -> wait for the kernel's ACK (brief Task 4).
 *
 * Pure orchestration over injected operations, so every failure path is
 * unit-tested without a network or a kernel. Nothing is sent unless the
 * fetch and the parse both succeeded, and an empty ruleset is only ever
 * sent when the API really returned one (rulings 5, 9: no CLEAR fallback).
 */
#ifndef FW_SYNC_H
#define FW_SYNC_H

#include <stddef.h>

#include "http.h"
#include "rules.h"

struct fw_sync_ops {
	/* 0 = OK and *out holds the body (fw_sync_once frees it);
	 * anything else is the fetch's own code (fw_http_result in main.c).
	 */
	int (*fetch)(void *ctx, struct fw_buf *out);
	/* 0 = the kernel ACKed; otherwise -NLE_*. */
	int (*send)(void *ctx, const struct fw_ruleset *rs);
	void *ctx;
};

enum fw_sync_stage {
	FW_SYNC_OK,
	FW_SYNC_ERR_FETCH,
	FW_SYNC_ERR_PARSE,
	FW_SYNC_ERR_SEND,
};

struct fw_sync_report {
	enum fw_sync_stage stage;
	int detail;                 /* fetch code / fw_parse_result / send error */
	size_t bad_index;           /* parse only (FW_PARSE_ERR_RULE) */
	size_t sent;                /* rules in the ACKed ruleset */
	struct fw_parse_stats stats;
};

/* Run one sync. *report is always fully written (zeroes where a field does
 * not apply). Returns report->stage.
 */
enum fw_sync_stage fw_sync_once(const struct fw_sync_ops *ops,
				struct fw_sync_report *report);

#endif /* FW_SYNC_H */
