/* sync.c - see sync.h. No I/O and no logging of its own. */
#include "sync.h"

#include <stdlib.h>
#include <string.h>

/* Both operations present. Kept apart from fw_sync_once so the only
 * place sync.c touches the send operation there is its single call.
 */
static int fw_sync_ops_valid(const struct fw_sync_ops *o)
{
	return o != NULL && o->fetch != NULL && o->send != NULL;
}

enum fw_sync_stage fw_sync_once(const struct fw_sync_ops *ops,
				struct fw_sync_report *report)
{
	struct fw_buf body = { NULL, 0 };
	struct fw_ruleset *rs = NULL;
	enum fw_parse_result pres;
	struct fw_parse_stats stats;
	size_t bad_index = 0;
	int err;

	if (report == NULL)
		return FW_SYNC_ERR_FETCH;
	memset(report, 0, sizeof(*report));
	if (!fw_sync_ops_valid(ops)) {
		report->stage = FW_SYNC_ERR_FETCH;
		return report->stage;
	}

	/* 1-2. Fetch and status check (inside the fetch op). */
	err = ops->fetch(ops->ctx, &body);
	if (err != 0) {
		report->stage = FW_SYNC_ERR_FETCH;
		report->detail = err;
		goto out;               /* nothing is sent */
	}

	/* 3-4. Parse, validate, convert. The ruleset is about 12 KiB, so it
	 * lives on the heap. An allocation failure is reported like
	 * rules.c's own (out-of-memory): the poll is rejected, nothing sent.
	 */
	rs = calloc(1, sizeof(*rs));
	if (rs == NULL) {
		report->stage = FW_SYNC_ERR_PARSE;
		report->detail = (int)FW_PARSE_ERR_NOMEM;
		goto out;
	}
	pres = fw_parse_rules(body.data, body.len, rs, &stats, &bad_index);
	if (pres != FW_PARSE_OK) {
		report->stage = FW_SYNC_ERR_PARSE;
		report->detail = (int)pres;
		report->bad_index = bad_index;
		goto out;               /* nothing is sent */
	}
	report->stats = stats;

	/* 5-7. The only send: a complete, validated ruleset (possibly a real
	 * empty one). The op waits for the kernel's ACK or error.
	 */
	err = ops->send(ops->ctx, rs);
	if (err != 0) {
		report->stage = FW_SYNC_ERR_SEND;
		report->detail = err;
		goto out;
	}
	report->stage = FW_SYNC_OK;
	report->sent = rs->count;

out:
	free(rs);
	fw_buf_free(&body);
	return report->stage;
}
