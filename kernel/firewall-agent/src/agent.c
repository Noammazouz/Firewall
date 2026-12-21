/* agent.c - see agent.h. No I/O and no logging of its own. */
#include "agent.h"

#include <limits.h>
#include <string.h>

void fw_agent_init(struct fw_agent_state *st)
{
	if (st == NULL)
		return;
	memset(st, 0, sizeof(*st));
	st->last_stage = FW_SYNC_OK;
	st->ever_applied = false;
}

/* Counters stop at ULONG_MAX instead of wrapping back to 0, so a very long
 * outage can never look like a fresh start in the log.
 */
static void fw_agent_count(unsigned long *counter)
{
	if (*counter < ULONG_MAX)
		(*counter)++;
}

enum fw_sync_stage fw_agent_poll(struct fw_agent_state *st,
				 const struct fw_sync_ops *ops,
				 struct fw_sync_report *report)
{
	enum fw_sync_stage stage;

	if (st == NULL) {
		if (report != NULL) {
			memset(report, 0, sizeof(*report));
			report->stage = FW_SYNC_ERR_FETCH;
		}
		return FW_SYNC_ERR_FETCH;
	}

	/* The only place a poll reaches the kernel: sync.c's single send,
	 * which runs only after a successful fetch and parse. Every poll
	 * resends the full snapshot (ruling 9), so a module reloaded between
	 * polls gets the rules back on the next one.
	 */
	stage = fw_sync_once(ops, report);

	fw_agent_count(&st->polls);
	st->last_stage = stage;
	st->recovered_after = 0;

	if (stage == FW_SYNC_OK) {
		/* report is non-NULL here: fw_sync_once never returns OK
		 * without writing it.
		 */
		st->recovered_after = st->consecutive_failures;
		st->consecutive_failures = 0;
		st->last_applied_count = report->sent;
		st->ever_applied = true;
	} else {
		/* Nothing was replaced: the kernel still holds whatever it
		 * ACKed last. Retry is simply the next poll.
		 */
		fw_agent_count(&st->consecutive_failures);
	}
	return stage;
}
