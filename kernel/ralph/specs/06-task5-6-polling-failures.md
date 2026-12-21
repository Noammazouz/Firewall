# Spec 06 — Tasks 5 + 6 + Task 9 (failure tests): the polling agent

Promise: `<promise>SPEC06-POLLING-COMPLETE</promise>` · max iterations 15
Rulings: 2, 5, 9 (loop, lock file, SIGTERM, no hash-skip, no CLEAR fallback), 11.
Start of spec (`<start>`): `git log -1 --format=%h --grep="review spec 05 - pass"`.

## Brief

> **Task 5** — make the firewall agent a long-running process. It should synchronize immediately when
> it starts, then repeat after a configurable interval. […] Make the Node.js URL and polling interval
> configurable. […] A simple interval such as 10 seconds is sufficient.
>
> **Task 6** — distinguish between a valid empty configuration and a synchronization failure. […] If
> Node.js is unavailable, keep the existing kernel rules, log the error, wait, and retry. If the HTTP
> response is malformed or contains invalid rule data, keep the existing kernel rules. If Generic
> Netlink rejects the update, keep the previous kernel rules and retry on a later poll. If the endpoint
> successfully returns an empty active ruleset, REPLACE_RULES should intentionally replace the kernel
> state with an empty ruleset. Do not call CLEAR_RULES as a fallback for communication or parsing
> failures.
>
> **Task 9** — Test that invalid JSON, an HTTP error, or a Netlink error does not replace the last
> valid state. Test that a valid empty ruleset is applied as empty rather than treated as a failure.
>
> **Task 7** (prepared here) — The service must not start a second copy of the agent while one is
> already running.

## Goal

`firewall-agent` with no arguments runs forever: sync now, sleep `POLL_INTERVAL_SECONDS`, repeat;
failures are logged and retried on the next poll and never touch the kernel; a second copy refuses to
start; `SIGTERM`/`SIGINT` end it cleanly within one second. The per-poll step is a pure function, and
the brief's Task 9 failure sequence is a unit test against a fake kernel.

## In scope (`firewall-agent/`)

### 1. `src/agent.h` + `src/agent.c` — the poll step (pure)

```c
struct fw_agent_state {
	unsigned long polls;
	unsigned long consecutive_failures;
	enum fw_sync_stage last_stage;
	size_t last_applied_count;      /* rules in the last ACKed ruleset; valid iff ever_applied */
	bool ever_applied;
};
void fw_agent_init(struct fw_agent_state *st);
enum fw_sync_stage fw_agent_poll(struct fw_agent_state *st, const struct fw_sync_ops *ops,
				 struct fw_sync_report *report);
```

`fw_agent_poll` = one `fw_sync_once` + state update. It decides **what to log** by returning the
report and the transition; `main.c` logs:
- every failure: the spec 05 failure line plus `consecutive_failures=%lu`;
- the first success after ≥ 1 failure: `sync recovered after %lu failed poll(s)`, then the ok line;
- a success after a success: the ok line at `FW_LOG_INFO` (journald rate is one line per interval —
  acceptable at 10 s; say so in a comment).

### 2. `src/main.c` — daemon mode (no arguments)

1. Config (spec 05) → error ⇒ exit `2`.
2. **Single instance:** `open(lock_file, O_RDWR | O_CREAT | O_CLOEXEC, 0600)` + `flock(fd, LOCK_EX | LOCK_NB)`;
   `EWOULDBLOCK` ⇒ log `another firewall-agent is already running`, exit `3`; any other error ⇒ log
   errno name, exit `1`. The fd stays open for the process lifetime (released by the kernel on exit,
   even on `kill -9`). The directory is **not** created by the agent (systemd's `RuntimeDirectory=`
   does it in spec 07; manual runs pass `FIREWALL_LOCK_FILE`).
3. **Signals:** `sigaction` for `SIGTERM` and `SIGINT` **without** `SA_RESTART`; the handler only sets
   a `volatile sig_atomic_t stop_requested`. `SIGPIPE` ignored.
4. `curl_global_init` once. Loop: `fw_agent_poll` → log → if `stop_requested` break → sleep
   `poll_interval_s` with `nanosleep` in a loop that resumes on `EINTR` **unless** `stop_requested`
   → repeat. The first poll happens immediately at start.
5. On stop: log `stopping (signal)`, `curl_global_cleanup`, exit `0`.
6. Each poll opens and closes its own Netlink socket (spec 05) — so `rmmod`/`insmod` while the agent
   runs is recovered on the next poll by a full resend. There is **no** "skip if unchanged" logic
   (ruling 9): every successful poll resends the full snapshot.
7. Usage: `firewall-agent [--once | --version]`; unknown arguments ⇒ usage, exit `2`.

`LIB_SRCS` gains `src/agent.c`.

### 3. Unit tests — `tests/test_agent.c` (`run_agent_tests`)

A **fake kernel**: the fake `send` keeps `applied` (a copy of the last ACKed ruleset) and
`send_calls`; it can be told to fail the next call with `-NLE_PERM`. A **scripted fetch** returns
the next response from a list: a body, or a transport failure.

| # | Test (brief Task 9 wording in quotes) | Expect after each poll |
|---|---|---|
| A1 | script: rules A (2 IPs) → `ok` | `applied == A`, `ever_applied`, failures 0 |
| A2 | A, then **HTTP failure** ("an HTTP error … does not replace the last valid state") | `applied` still A, send_calls unchanged, failures 1 |
| A3 | A, then `{"ips":` (**invalid JSON**) | `applied` still A, send not called, failures 1 |
| A4 | A, then a body with one invalid port | `applied` still A, send not called |
| A5 | A, then B with the fake set to **reject** (`-NLE_PERM`) ("a Netlink error") | `applied` still A, `last_stage == ERR_SEND` |
| A6 | A5 continued: next poll returns B again, fake accepts ("retry on a later poll") | `applied == B`, failures reset to 0, recovered |
| A7 | A, then all-empty lists ("a valid empty ruleset is applied as empty") | send called, `applied.count == 0`, `last_stage == OK` |
| A8 | long sequence: A, fail, fail, bad JSON, B, empty, fail | after every poll `applied` equals the last **successfully parsed and ACKed** snapshot (assert at each step); `consecutive_failures` 0,1,2,3,0,0,1 |
| A9 | 1000 consecutive fetch failures | no growth in memory (ASan), send_calls 0, counter 1000 |

### 4. `tests/system/` — nothing yet (spec 08).

## Out of scope (a finding if done)

systemd files (spec 07); exponential backoff, jitter, a second interval; caching or replaying the
last good response from disk; hash-skip; CLEAR; daemonising with `fork` (systemd supervises a
foreground process); PID files.

## Static acceptance criteria (Git Bash, repo root)

1. One send path: `grep -rn '\->send(' firewall-agent/src` → only `sync.c`'s single call;
   `grep -rnE 'CLEAR|clear_rules|count *= *0' firewall-agent/src` → no fallback (paste and explain any match).
2. Signals: `grep -nE 'sigaction|SA_RESTART|sig_atomic_t|SIGTERM|SIGINT|SIGPIPE' firewall-agent/src/main.c`
   → `sigaction` for TERM and INT, `sig_atomic_t`, `SIGPIPE` ignored, **no** `SA_RESTART`.
3. Handler is async-signal-safe: paste it — it only assigns the flag.
4. Lock: `grep -nE 'flock|LOCK_EX|LOCK_NB|O_CLOEXEC|EWOULDBLOCK' firewall-agent/src/main.c` → all present; exit code `3` for "already running" is a named constant.
5. Sleep: `grep -n 'nanosleep\|sleep(' firewall-agent/src/main.c` → `nanosleep` only, in an `EINTR`-aware loop (paste).
6. No hash/skip: `grep -rniE 'hash|unchanged|skip_if|memcmp' firewall-agent/src/agent.c firewall-agent/src/main.c` → no output (or explained).
7. Tests: `test_agent.c` ≥ 9 `static void test_`, `RUN_TEST` set-equality, wired; each test's comment quotes the brief phrase it covers (A2, A3, A5, A6, A7).
8. `grep -n '^LIB_SRCS' firewall-agent/Makefile` → includes `src/agent.c`.
9. Scope: `git diff --stat <start>..HEAD` → `firewall-agent/src/{agent.[ch],main.c}`, `Makefile`, `tests/test_agent.c`, `tests/test_main.c`, `tests/test_harness.h`, `ralph/fix_plan.md`, `Docs/AI convertion.txt`.
10. Gates G1–G8; G3 rows for `sigaction`, `sigemptyset`, `nanosleep`, `flock`, `open` flags, `sig_atomic_t` (POSIX 2008 / Linux man-pages), and which of them are async-signal-safe.

## VM verification (reviewer walks the user through this)

H4 (app stack up). Snapshot first. Module loaded. One terminal runs the agent in the foreground:
`export FIREWALL_API_URL=http://192.168.56.1:3000/api/firewall/rules FIREWALL_USER_ID=1 POLL_INTERVAL_SECONDS=5 FIREWALL_LOCK_FILE=/tmp/fw-agent.lock`
`run() { sudo env FIREWALL_API_URL="$FIREWALL_API_URL" FIREWALL_USER_ID="$FIREWALL_USER_ID" POLL_INTERVAL_SECONDS="$POLL_INTERVAL_SECONDS" FIREWALL_LOCK_FILE="$FIREWALL_LOCK_FILE" "$A" "$@"; }; run`
(second terminal for checks, with the same `export` and `run` lines). Ubuntu 26.04's `sudo` rejects `-E`
("preserving the entire environment is not supported"), so the variables are passed with `sudo env`
(spec 05 review). Windows-side commands as in spec 05.

- **V1 — builds and tests.** `make clean && make && make test` → green; A1–A9 listed.
- **V2 — immediate first sync, then every interval.** Agent start → `sync ok` within 1 s, then one
  line every ~5 s (reviewer asks for 4 consecutive lines with the journal/terminal timing).
- **V3 — change propagates within one interval.** Activate the `8.8.8.8` blacklist rule from Windows;
  within ≤ 5 s + Python's apply time, `ping -c3 8.8.8.8` → 100% loss. Deactivate → passes within one interval.
- **V4 — Node stopped (Task 6 / Task 8 step 5).** Windows: stop only the Node container (reviewer
  gives the exact `docker compose … stop <service>` line from the app repo). Agent logs
  `stage=fetch … consecutive_failures=1, 2, 3…`; `ping 8.8.8.8` **still 100% loss** (with the rule
  active); `dmesg` shows no new `ruleset installed`.
- **V5 — Node back (Task 8 step 6).** Start the container → agent logs `sync recovered after N failed
  poll(s)` and `sync ok`; change a rule → applied within one interval.
- **V6 — module reload while running.** `sudo rmmod firewall_module` → agent logs `stage=send …module
  not loaded…`; `sudo insmod …` → next poll `sync ok`, `ping 8.8.8.8` dropped again (proves no hash-skip).
- **V7 — second copy refused.** Second terminal, same `export` + `run` lines: `run; echo $?` → `another firewall-agent is already running`, `3`.
- **V8 — clean stop.** `time sudo kill -TERM <pid>` (or Ctrl-C) → `stopping (signal)`, exit `0`
  within ~1 s even mid-sleep; rules stay in the kernel after the agent exits (`ping 8.8.8.8` still dropped).
- **V9 — valid empty clears on purpose.** Deactivate every ip/port blacklist rule of user 1 → next
  poll `sync ok: sent=0`, `dmesg` `0 ip, 0 port`, `ping 8.8.8.8` passes.
- **V10 — mutation.** `cp src/agent.c /tmp/agent.c.bak`; on a fetch failure, make the poll call
  `send` with an empty ruleset (reviewer names the edit) → `make test` → A2/A8 red; restore → green.
