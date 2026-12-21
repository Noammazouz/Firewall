/* agent.h - one poll of the long-running agent (brief Tasks 5 and 6).
 *
 * A poll is exactly one fw_sync_once() plus bookkeeping: how many polls ran,
 * how many failed in a row, and what the kernel last ACKed. Pure: no I/O, no
 * logging, no sleeping - main.c owns the loop, the clock and the log lines,
 * and the unit tests drive this with a fake kernel.
 *
 * A failed poll changes nothing but the counters: the kernel keeps the last
 * ruleset it ACKed until a later poll succeeds (rulings 5, 9).
 */
#ifndef FW_AGENT_H
#define FW_AGENT_H

#include <stdbool.h>
#include <stddef.h>

#include "sync.h"

struct fw_agent_state {
	unsigned long polls;                  /* polls run (saturates) */
	unsigned long consecutive_failures;   /* 0 after any successful poll */
	enum fw_sync_stage last_stage;        /* meaningful once polls > 0 */
	size_t last_applied_count;      /* rules in the last ACKed ruleset; valid iff ever_applied */
	bool ever_applied;
	/* Set by the poll that ends a failure streak: the length of that
	 * streak, so main.c can log "sync recovered after N failed poll(s)".
	 * 0 after every other poll.
	 */
	unsigned long recovered_after;
};

/* All counters 0, nothing applied yet. */
void fw_agent_init(struct fw_agent_state *st);

/* Run one sync with ops and update *st. *report is fully written by
 * fw_sync_once() (when report is not NULL). Returns the sync's stage.
 * st == NULL: nothing runs; *report (if any) says FW_SYNC_ERR_FETCH.
 */
enum fw_sync_stage fw_agent_poll(struct fw_agent_state *st,
				 const struct fw_sync_ops *ops,
				 struct fw_sync_report *report);

#endif /* FW_AGENT_H */
