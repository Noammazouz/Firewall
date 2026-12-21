# Spec 05 — Task 4: one complete synchronization (`firewall-agent --once`)

Promise: `<promise>SPEC05-ONESHOT-COMPLETE</promise>` · max iterations 12
Rulings: 2, 3, 5, 9 (agent shape, config from env, no CLEAR fallback), 11.
Start of spec (`<start>`): `git log -1 --format=%h --grep="review spec 04 - pass"`.

## Brief

> **Task 4** — Before writing a polling loop, prove one complete synchronization manually inside the
> agent: 1. Call the Node.js rules endpoint. 2. Check the HTTP status and reject an unsuccessful
> response. 3. Parse the JSON and validate each supported rule. 4. Convert the API representation into
> the shared kernel rule representation. 5. Open the Generic Netlink connection and resolve the
> firewall family. 6. Send one REPLACE_RULES message containing the complete ruleset. 7. Wait for the
> kernel acknowledgement/error before reporting success. Do not continue to periodic polling until
> changing the API response and rerunning the agent changes the kernel filtering behavior without
> rebuilding or reloading the module.
>
> **Task 5** (applies already) — Make the Node.js URL […] configurable. Do not hardcode deployment
> addresses in the C source.

## Goal

`firewall-agent --once` performs steps 1–7 exactly once and exits `0` only when the kernel ACKed. Any
earlier failure exits non-zero **without sending anything**. The orchestration is a pure function over
injected `fetch`/`send` operations, so its failure behaviour is unit-tested without a network or kernel.

## In scope (`firewall-agent/`)

### 1. `src/log.h` + `src/log.c`

`fw_log(enum fw_log_level, const char *fmt, ...)` with `__attribute__((format(printf, 2, 3)))`, levels
`FW_LOG_ERR/WARN/INFO`, one line to **stderr** prefixed `firewall-agent: <level>: ` (systemd/journald
captures stderr — spec 07). No timestamps (journald adds them). No other module prints.

### 2. `src/config.h` + `src/config.c` (pure)

```c
struct fw_config {
	char     api_url[FW_CONFIG_URL_MAX + 1];  /* FW_CONFIG_URL_MAX = 2048 */
	uint32_t user_id;                         /* 1..INT32_MAX */
	unsigned poll_interval_s;                 /* 1..3600, default 10 (used by spec 06) */
	char     lock_file[FW_CONFIG_PATH_MAX + 1]; /* default "/run/firewall-agent/agent.lock" (spec 06) */
};
enum fw_config_result { FW_CONFIG_OK, FW_CONFIG_ERR_MISSING, FW_CONFIG_ERR_INVALID };
typedef const char *(*fw_getenv_fn)(const char *name);
enum fw_config_result fw_config_load(fw_getenv_fn get, struct fw_config *out, const char **bad_name);
```

| Variable | Required | Rule |
|---|---|---|
| `FIREWALL_API_URL` | yes | full URL of the rules endpoint; starts with `http://` or `https://`; 1–2048 bytes; no whitespace or control characters |
| `FIREWALL_USER_ID` | yes | decimal digits only, no sign/space, `1 … 2147483647` |
| `POLL_INTERVAL_SECONDS` | no (10) | decimal digits only, `1 … 3600` |
| `FIREWALL_LOCK_FILE` | no (default above) | absolute path, 1–4096 bytes |

`get` is injected (`getenv` in `main.c`, a table in tests). On error, `*bad_name` = the variable
name (never its value) and `*out` is untouched. Write the number parsing by hand or with `strtoul` +
full checks (`errno`, end pointer, range) — no `atoi`.

### 3. `src/http.h` + `src/http.c`

```c
struct fw_buf { char *data; size_t len; };     /* data is heap, caller frees with fw_buf_free */
enum fw_http_result { FW_HTTP_OK, FW_HTTP_ERR_TRANSPORT, FW_HTTP_ERR_STATUS, FW_HTTP_ERR_TOO_LARGE, FW_HTTP_ERR_NOMEM };
enum fw_http_result fw_http_get(const struct fw_config *cfg, struct fw_buf *out, long *status);
void fw_buf_free(struct fw_buf *buf);
```

- libcurl easy interface. Options, each a G3 row (libcurl **8.18.0**): `CURLOPT_URL`;
  `CURLOPT_HTTPHEADER` with `X-User-Id: <user_id>` (formatted from the integer) and
  `Accept: application/json`; `CURLOPT_PROTOCOLS_STR "http,https"`; `CURLOPT_FOLLOWLOCATION 0`;
  `CURLOPT_CONNECTTIMEOUT 5`; `CURLOPT_TIMEOUT 10`; `CURLOPT_NOSIGNAL 1`; a write callback that
  appends into a growing buffer and **aborts** past `FW_HTTP_MAX_BODY` (1 MiB) → `ERR_TOO_LARGE`.
- Only status **200** is success; any other → `ERR_STATUS` (body discarded). Transport failure
  (refused, timeout, DNS) → `ERR_TRANSPORT`.
- On any error `out->data == NULL`, `out->len == 0`; every curl handle and header list freed on every
  path. `curl_global_init` is **not** called here (main owns it).
- No logging inside `http.c`; the caller logs `fw_http_result` + status + `curl_easy_strerror` text.
  **Never log the URL** (it may carry credentials in the future).

### 4. `src/sync.h` + `src/sync.c` (pure orchestration)

```c
struct fw_sync_ops {
	int (*fetch)(void *ctx, struct fw_buf *out);                 /* 0 = OK, else a stage code */
	int (*send)(void *ctx, const struct fw_ruleset *rs);          /* 0 = ACK, else -NLE_* */
	void *ctx;
};
enum fw_sync_stage { FW_SYNC_OK, FW_SYNC_ERR_FETCH, FW_SYNC_ERR_PARSE, FW_SYNC_ERR_SEND };
struct fw_sync_report {
	enum fw_sync_stage stage;
	int detail;                       /* fetch code / fw_parse_result / send error */
	size_t bad_index;                 /* parse only */
	size_t sent;                      /* rules in the ACKed ruleset */
	struct fw_parse_stats stats;
};
enum fw_sync_stage fw_sync_once(const struct fw_sync_ops *ops, struct fw_sync_report *report);
```

Sequence: `fetch` → fail ⇒ `ERR_FETCH`, **send not called**. `fw_parse_rules` into a heap
`fw_ruleset` → fail ⇒ `ERR_PARSE`, **send not called**. `send` → fail ⇒ `ERR_SEND`. ACK ⇒ `OK`.
The buffer and the ruleset are freed on every path. There is no other call to `send` anywhere in
`sync.c` — in particular, never with an empty ruleset as a fallback (ruling 9).

### 5. `src/main.c`

- `--version` unchanged. New `--once`: `fw_config_load(getenv…)` → on error log the variable **name**,
  exit `2`. `curl_global_init(CURL_GLOBAL_DEFAULT)` once. Real ops: `fetch` = `fw_http_get`; `send` =
  `fw_nl_open` + `fw_nl_replace` + `fw_nl_close` (open per sync — spec 06 relies on this to survive a
  module reload). `fw_sync_once`. Log exactly one result line:
  - OK: `sync ok: sent=%zu skipped_inactive=%zu skipped_domain=%zu skipped_whitelist=%zu`
  - fetch: `sync failed: stage=fetch reason=<fw_http_result name> status=%ld (%s)` (curl text)
  - parse: `sync failed: stage=parse reason=<fw_parse_result_str> index=%zu`
  - send: `sync failed: stage=send reason=%s` (`fw_nl_strerror`; "module not loaded" for `-NLE_OBJ_NOTFOUND`)
- Exit `0` on OK, `1` on any sync failure. `curl_global_cleanup` before exit.
- Usage line updated: `--version | --once`.
- `Makefile`: `LIB_SRCS := src/rules.c src/netlink.c src/config.c src/http.c src/sync.c src/log.c`.

### 6. Unit tests

`tests/test_config.c` (`run_config_tests`):

| # | Case |
|---|---|
| C1 | all four set and valid → OK, values copied |
| C2 | only the two required → OK, interval 10, default lock file |
| C3 | URL missing / empty / `ftp://x` / with a space / with `\n` / 2049 bytes → error, `bad_name == "FIREWALL_API_URL"` |
| C4 | user id `0`, `-1`, `+5`, ` 5`, `5 `, `2147483648`, `abc`, `١` (Arabic-Indic one) → `ERR_INVALID` |
| C5 | interval `0`, `3601`, `1.5`, empty → `ERR_INVALID`; `1` and `3600` → OK |
| C6 | lock file relative path → `ERR_INVALID` |
| C7 | `*out` byte-identical after any error (pre-filled with `0xA5`) |

`tests/test_sync.c` (`run_sync_tests`) — fake ops record calls and the last ruleset sent:

| # | Case | Expect |
|---|---|---|
| S1 | fetch OK (grouped fixture), send ACK | `OK`, send called once with the 3 rules, report stats as T1 |
| S2 | fetch fails | `ERR_FETCH`, **send call count 0** |
| S3 | fetch returns `{` | `ERR_PARSE`, send call count 0 |
| S4 | fetch returns an invalid port value | `ERR_PARSE`, send call count 0, `bad_index` set |
| S5 | fetch returns all-empty lists | `OK`, send called once with `count == 0` (empty is real) |
| S6 | send returns `-NLE_PERM` | `ERR_SEND`, `detail == -NLE_PERM` |
| S7 | ASan-clean on every path (implicit — the runner is sanitized; list the paths S1–S6 cover) | |

## Out of scope (a finding if done)

A loop, sleep, signals, lock file (spec 06); systemd (spec 07); retry inside one sync; caching the
last response; the hash-skip optimisation; any edit to `../firewall-Noammazouz`.

## Static acceptance criteria (Git Bash, repo root)

1. Only `main.c` and `log.c` print: `grep -lnE 'printf|fprintf|puts|perror' firewall-agent/src/*.c` → `log.c` and `main.c` only (main only for `--version` stdout and usage).
2. Send only on success: paste `fw_sync_once`; `grep -n 'ops->send\|->send(' firewall-agent/src/sync.c` → exactly one call, after the parse-OK check.
3. No deployment value / URL logging: `grep -rnE '([0-9]{1,3}\.){3}[0-9]{1,3}|localhost|:3000' firewall-agent/src` → no output; `grep -n 'api_url' firewall-agent/src/main.c firewall-agent/src/log.c` → no use in a log call.
4. libcurl hardening: `grep -nE 'CURLOPT_(URL|HTTPHEADER|PROTOCOLS_STR|FOLLOWLOCATION|CONNECTTIMEOUT|TIMEOUT|NOSIGNAL|WRITEFUNCTION|WRITEDATA)' firewall-agent/src/http.c` → all nine; `grep -n 'atoi\|atol' firewall-agent/src/*.c` → no output.
5. Status rule: `grep -n '200' firewall-agent/src/http.c` → the single success comparison (named constant).
6. Tests: `test_config.c` ≥ 7 and `test_sync.c` ≥ 6 `static void test_` with `RUN_TEST` set-equality; both suites wired.
7. `grep -n '^LIB_SRCS' firewall-agent/Makefile` → the six sources.
8. Scope: `git diff --stat <start>..HEAD` → `firewall-agent/` files of §1–§6, `ralph/fix_plan.md`, `Docs/AI convertion.txt`; `git -C ../firewall-Noammazouz status --short` → empty.
9. Gates G1–G8; G3 covers every libcurl call/option (8.18.0 man pages), `strtoul`/`errno` use, `va_list` functions.

## VM verification (reviewer walks the user through this)

VM path `/media/sf_kernel-Noammazouz`; no `git`/`curl` in the VM — app-side writes are done **from
Windows** (`curl.exe` in PowerShell) or the app's own UI. Plan H4 (app stack up, VM can reach
`192.168.56.1:3000`). Snapshot first. `A=/media/sf_kernel-Noammazouz/firewall-agent/build/firewall-agent`.
Env for every run: `export FIREWALL_API_URL=http://192.168.56.1:3000/api/firewall/rules FIREWALL_USER_ID=1`
and `once() { sudo env FIREWALL_API_URL="$FIREWALL_API_URL" FIREWALL_USER_ID="$FIREWALL_USER_ID" "$A" --once; }`
(Ubuntu 26.04's `sudo` rejects `-E`, so the variables are passed with `sudo env`; spec 05 review).

- **V1 — builds and tests.** `make clean && make && make test` → green, no warning, no sanitizer report.
- **V2 — config errors name the variable.** `env -i $A --once; echo $?` → `… FIREWALL_API_URL …`, `2`;
  `FIREWALL_USER_ID=abc … $A --once` → names `FIREWALL_USER_ID`, `2`.
- **V3 — module not loaded.** (module unloaded) `once; echo $?` → `stage=send reason=…module not loaded…`, `1`.
- **V4 — first sync.** `sudo insmod kernel/firewall_module.ko`; `once; echo $?` →
  `sync ok: sent=N …` matching the user's active ip/port blacklist rules, `0`; `dmesg` → `ruleset installed: generation 1, …`.
- **V5 — the brief's gate (no rebuild, no reload).** From Windows:
  `curl.exe -s -X POST http://localhost:3000/api/firewall/ips -H "x-user-id: 1" -H "Content-Type: application/json" -d '{\"values\":[\"8.8.8.8\"],\"mode\":\"blacklist\"}'`
  → 202; confirm the row in PostgreSQL (pgAdmin or `docker compose exec db psql …` — reviewer gives
  the exact line) and note its `id`. VM: `--once` → sent increased by 1; `ping -c3 8.8.8.8` → 100% loss;
  `ping -c3 8.8.4.4` → 0%. Windows: `PATCH /api/firewall/rules/status` `{"ids":[<id>],"active":false}`
  → 202. VM: `--once` → `ping 8.8.8.8` passes. `lsmod`/`dmesg` show the **same** module instance
  (no reload), generation increased.
- **V6 — failures do not touch the kernel.** Re-activate the rule, `--once` (8.8.8.8 dropped). Then:
  (a) `FIREWALL_API_URL=http://192.168.56.1:3999/x` → `stage=fetch`, `1`;
  (b) `FIREWALL_API_URL=http://192.168.56.1:3000/api/firewall/nope` → `stage=fetch … status=404`;
  (c) `FIREWALL_USER_ID=999999` → whatever Node answers for an unknown user is logged; if 200 with
  empty lists it is a **real empty ruleset** and is applied — reviewer records which, and re-syncs;
  after (a) and (b): `ping 8.8.8.8` still 100% loss and no new `ruleset installed` line in `dmesg`.
- **V7 — mutation.** `cp src/sync.c /tmp/sync.c.bak`; make the fetch-failure branch fall through to
  `send` with an empty ruleset (reviewer names the edit); `make test` → S2 red; restore; green.
