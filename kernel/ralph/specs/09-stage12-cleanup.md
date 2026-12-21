# Spec 09 — Stage 12 cleanup: the carried 🟢 Lows

Promise: `<promise>SPEC09-CLEANUP-COMPLETE</promise>` · max iterations 10
Rulings: 2 (write, never run), 5 (whole poll rejected), 9 (agent shape, no CLEAR), 10 (unit), 11.
Start of spec (`<start>`): `git log -1 --format=%h --grep="docs(ralph): add spec 09"`.

## Why this spec exists

Specs 02, 05, 06, 07 and 08 passed review with 🟢 Low items carried forward. Spec 08 was the only
place they could be fixed, but it allowed only the version strings to change, so they were
recorded in its G6 audit, in the README's "Known limitations" and in `ralph/fix_plan.md`
(spec 08 Question (4), carried Lows (1)–(2)). This spec fixes the nine items below and nothing
else. Each one is small; every behaviour the stage already proved in the VM must stay as it is.

The agent's version goes `1.0.0` → `1.0.1` (agent behaviour changes). The kernel module is not
touched, so it stays `1.0.0`, and the Netlink protocol stays `1`.

## In scope

### A. Agent code (`firewall-agent/src/`)

**A1 — Stop without the one-interval wait** (spec 06 Low (1); `main.c:276-324`, `:363-369`).
Today a `SIGTERM` that lands between the loop's `stop_requested` check and `nanosleep()` is seen
only when the sleep ends, up to `POLL_INTERVAL_SECONDS` (≤ 3600 s) later. Replace the handler and
`nanosleep()` with synchronous signal waiting:
- In `fw_main_signals()` (called before `fw_main_curl_init()`, while the process is still
  single-threaded): build a `sigset_t` holding `SIGTERM` and `SIGINT` and **block** it with
  `sigprocmask(SIG_BLOCK, …)`. Keep `SIGPIPE` ignored exactly as now. Threads that libcurl may
  start later inherit the blocked mask, so the signals stay pending for the main thread.
- `fw_main_sleep()` becomes a wait on that set with `sigtimedwait()`, with the poll interval as
  its timeout, measured against a `CLOCK_MONOTONIC` deadline so that an `EINTR` retry waits only
  the time left, never the full interval again. It returns "stop" when `sigtimedwait()` returns
  `SIGTERM` or `SIGINT`, and "poll" on `EAGAIN` (timeout). Any other error is logged once with
  `fw_main_errno_name()` and treated as "poll" (never a busy loop: on an unexpected error, fall
  back to `nanosleep()` for the time left).
- A signal that arrives while a poll is running stays pending, and the next wait returns at once.
  So the stop latency is at most **one poll in flight** (≤ `FW_HTTP_TIMEOUT_S` 10 s plus the
  Netlink ACK), whatever the interval.
- `stop_requested` and `fw_main_on_signal()` are removed. The stop log line names the signal:
  `stopping (SIGTERM)` / `stopping (SIGINT)`.
- `--once` is unchanged (it installs no signal handling).
- Update the comments that describe the old behaviour (`main.c:1-10` header, `:287-289`,
  `:307-311`).

**A2 — Lock file: do not follow a symlink** (spec 06 Low (2); `main.c:252`). Add `O_NOFOLLOW` to
the `open()` flags. A symlink at `FIREWALL_LOCK_FILE` then fails with `ELOOP`, which
`fw_main_errno_name()` already names; the result is the existing `EXIT_ERROR` (1) path and log
line. Update the comment above the call to say why.

**A3 — Reject an embedded NUL in the response body** (spec 02 Low (1); `rules.c:250-262`). cJSON
decodes `\u0000` into a real NUL byte, so every later string comparison sees only the prefix. A
genuine Node response never contains one; a hostile or corrupted one could. Before
`cJSON_ParseWithLengthOpts()`, `fw_parse_rules()` rejects the body with `FW_PARSE_ERR_JSON` if:
1. any raw byte in `json[0..len)` is `0x00` (`memchr`), or
2. the body contains the escape `\u0000`. The scan walks the buffer once, bounded by `len`: on a
   backslash it looks at the next byte; if that byte is `u` and the four bytes after it exist and
   are `0000`, it rejects; otherwise it **skips the escaped byte**, so `\\u0000` (an escaped
   backslash followed by the text `u0000`) is not rejected. The scan never reads at or past
   `json + len`. Put it in one `static bool` helper with a comment explaining why it exists.
   (A backslash outside a string is invalid JSON anyway; cJSON rejects it after the scan.)

Outputs stay untouched on this rejection, as on every other error (ruling 5).

**A4 — Ignore proxy environment variables** (spec 05 Low (1); `http.c:162-182`). Set
`CURLOPT_NOPROXY` to `"*"` in the same `rc == CURLE_OK` chain as the other options, with a comment:
the agent talks to one configured URL; a stray `http_proxy` / `ALL_PROXY` in a manual run's
environment must not redirect it. The unit already passes no proxy variables; this makes manual
runs behave the same.

**A5 — A real out-of-memory reason** (spec 02 review note (b), spec 05 Question (6);
`rules.h:35-40`, `rules.c:282-286`, `rules.c:306-321`, `sync.c:41-50`). Add
`FW_PARSE_ERR_NOMEM` as the **last** enum value (its comment: "allocation failed; nothing parsed,
outputs untouched"), return it from `rules.c:285` instead of `FW_PARSE_ERR_JSON`, report it from
`sync.c:48`, and map it to `"out-of-memory"` in `fw_parse_result_str()`. Update the two comments
that say an OOM is reported as invalid-json. `main.c:129` already logs through
`fw_parse_result_str()`, so no log code changes.

**A6 — Version.** `agent_version.h`: `FIREWALL_AGENT_VERSION "1.0.1"`.

### B. Deployment (`deploy/`)

**B1 — `install.sh` reloads a newer module** (spec 07 Low (2); `install.sh:31-37`). Today a re-run
copies the new `.ko` but `modprobe` leaves the old one loaded. In step 2, after
`make -C kernel install`:
- If `firewall_module` is loaded, compare `cat /sys/module/firewall_module/srcversion` with
  `modinfo -F srcversion kernel/firewall_module.ko`.
  - Equal → print `module up to date (srcversion <x>), not reloaded`.
  - Different, or either value missing/empty → print
    `reloading firewall_module (<old> -> <new>); nothing is filtered until the agent's next sync`,
    stop the agent if it is active (remember it in `was_active`, so step 6 restarts it), then
    `modprobe -r firewall_module` and `modprobe firewall_module`.
- If it is not loaded → `modprobe firewall_module` as today.
- Then the existing `lsmod` check.

`was_active` must be set **before** this step (move its detection from step 6 to the top of the
script); step 6 keeps its restart logic. G3 cites where `srcversion` comes from (modpost
`add_srcversion` / `MODULE_VERSION`) and the sysfs attribute (`kernel/module/sysfs.c` or
`main.c`, Linux v7.0).

**B2 — Install the README the unit points at** (spec 07 Question (3)). `install.sh` step 4 also
runs `install -D -m 0644 README.md /usr/local/share/doc/firewall-agent/README.md`; `uninstall.sh`
removes that file and then `rmdir` the directory (tolerate "not empty"/"not found" with `|| true`
and say so in a comment). `Documentation=` in the unit stays as it is.

**B3 — Unit hardening** (spec 07 Low (3)). Add to `deploy/firewall-agent.service`:
```ini
SystemCallFilter=~@privileged @resources
ProtectProc=invisible
ProcSubset=pid
```
The second `SystemCallFilter=` line subtracts from the `@system-service` allow-list above it
(systemd.exec(5)). Before adding it, check every syscall the agent makes, **including the new
`rt_sigprocmask`, `rt_sigtimedwait` and `clock_gettime` from A1**, against
`src/shared/seccomp-util.c` at the systemd version Ubuntu 26.04 ships (spec 07 found v259): none
may be in `@privileged` or `@resources`. Put the list in G3. If one is, leave that group out and
write the reason under Questions.

**Not added, on purpose:** `IPAddressAllow=` (the API's address is deployment data and belongs in
`/etc/firewall-agent.conf`, not the unit; the README tells the operator how to add it in a drop-in,
see C1); `PrivateUsers=` (it would drop `CAP_NET_ADMIN` in the initial user namespace and break
`REPLACE_RULES`; spec 07). Write both reasons as a comment in the unit.

Update the unit's header comment (`firewall-agent.service:12-14`) for A1: a stop now takes at most
one poll in flight (about 10 s), well inside systemd's default 90 s.

### C. Documentation

**C1 — `README.md`.**
- `:144-145` (rate limit, carried Low (1) of spec 08): say what the numbers are. The app's
  limiter allows 100 requests per 15 minutes **per client address**. At the default 10 s the
  agent alone makes 90 of them, so anything else from the same address (the system test, a
  manual `wget` from the VM) can push the agent's polls to `429`. The kernel keeps its rules, but
  changes stall until the window passes. Advice: 30 s or more when other clients share the
  address; before the system test, wait out the window or restart the backend (as in
  `Docs/stage12_verification.md` §7).
- "Known limitations" `:227-228`: same correction, one line. `:229-230` ("Stop latency"): remove
  it or reword it to the new bound (one poll in flight). Plain HTTP item `:223-224`: libcurl now
  ignores proxy variables (A4).
- The hardening paragraph or list, wherever the README describes the unit: add the three new
  directives and the `IPAddressAllow=` drop-in example
  (`systemctl edit firewall-agent` → `IPAddressDeny=any` + `IPAddressAllow=<API address>`), marked
  optional and not tested in this stage.
- Wherever the README states the **agent** version as `1.0.0`, change it to `1.0.1`. The module
  stays `1.0.0`.

**C2 — `deploy/firewall-agent.conf.example`.** Above `POLL_INTERVAL_SECONDS`, a two-line comment
on the shared rate limit (as C1). Keep the value at `10` (ruling 9's default). Update the proxy
comment (`:8-10`): the agent ignores proxy variables now.

**C3 — `CHANGELOG.md`.** A `## [1.0.1] — <date>` section above `[1.0.0]`, Keep a Changelog
headings: **Fixed** (A1, A3, B1, B2), **Security** (A2, A3, A4, B3), **Changed** (A5 log reason,
README rate-limit advice). State that the module (`1.0.0`) and the protocol (`1`) are unchanged.

## Tests (written, not run — ruling 2)

In `firewall-agent/tests/test_rules.c`, registered with `RUN_TEST` in the same file:
- `test_embedded_nul_rejected` — each case expects `FW_PARSE_ERR_JSON` and untouched outputs:
  `\u0000` inside a rule's `value`; `\u0000` inside an object **key**; a raw `0x00` byte inside a
  string (the buffer is passed with an explicit `len` that includes it); a body that ends with a
  lone `\`; a body that ends in `\u00` (both: no read past `len`, ASan is the judge).
- `test_escaped_backslash_u0000_allowed` — `\\u0000` as a **domain** value (skipped, unsupported)
  in an otherwise valid response → `FW_PARSE_OK`, `skipped_domain` counts it. Also `\u0001` as a
  domain value → `FW_PARSE_OK`. These prove the scan does not over-reject.
- `test_result_strings` — **named change** (PROMPT "never weaken a test"): add
  `FW_PARSE_ERR_NOMEM` to its `all[]` array, so its string is checked non-NULL and distinct. No
  other change to that test.

No new tests for A1, A2, A4 and B1–B3: they live in `main.c`, `http.c` and shell, which have no
unit harness. The VM steps below cover them, each with a control.

## Out of scope (a finding if done)

Any file under `kernel/`; `kernel/firewall_protocol.h`; the module's version; any change to the
poll/sync logic in `agent.c` or `sync.c` beyond A5's one line; any change to `config.c` (the
default stays 10); persisting the ruleset; `SystemCallErrorNumber=`; `TimeoutStopSec=` (A1 makes it
unnecessary); the spec-text defects listed under Questions for specs 02–08 (they are spec history,
not code); `../firewall-Noammazouz` (ruling 3).

## Static acceptance criteria (Git Bash, repo root)

1. A1: `grep -nE 'nanosleep|stop_requested|fw_main_on_signal' firewall-agent/src/main.c` → only a
   `nanosleep` inside the unexpected-error fallback (paste it); `grep -nE 'sigprocmask|sigtimedwait|CLOCK_MONOTONIC' firewall-agent/src/main.c` → each ≥ 1.
2. A2: `grep -n 'O_NOFOLLOW' firewall-agent/src/main.c` → the `open()` line.
3. A3: `grep -nE 'memchr|u0000' firewall-agent/src/rules.c` → the helper and its call **before**
   `cJSON_ParseWithLengthOpts`; paste the helper in full in the log.
4. A4: `grep -n 'CURLOPT_NOPROXY' firewall-agent/src/http.c` → one line, inside the `rc == CURLE_OK` chain.
5. A5: `grep -rn 'FW_PARSE_ERR_NOMEM' firewall-agent/src firewall-agent/tests` → `rules.h`, `rules.c` (return + string), `sync.c`, `test_rules.c`;
   `grep -rn 'out of memory\|out-of-memory' firewall-agent/src` → no comment still says OOM is reported as invalid-json.
6. Versions: `grep -rn '"1\.0\.[01]"' firewall-agent/src kernel/*.c` → agent `1.0.1`, module `1.0.0`.
7. Tests: `grep -c 'RUN_TEST(test_embedded_nul_rejected)\|RUN_TEST(test_escaped_backslash_u0000_allowed)' firewall-agent/tests/test_rules.c` → 2;
   `git diff <start>..HEAD -- firewall-agent/tests/test_rules.c` → only additions, plus the one `all[]` line in `test_result_strings`.
8. B1: `grep -nE 'srcversion|modprobe -r|was_active' deploy/install.sh` → the comparison, the reload, and `was_active` set before step 2.
9. B2: `grep -n 'share/doc/firewall-agent' deploy/install.sh deploy/uninstall.sh deploy/firewall-agent.service` → all three.
10. B3: `grep -nE '^(SystemCallFilter|ProtectProc|ProcSubset)=' deploy/firewall-agent.service` → `@system-service`, `~@privileged @resources`, `invisible`, `pid`;
    `grep -nE '^(IPAddressAllow|PrivateUsers|SystemCallErrorNumber|TimeoutStopSec)=' deploy/firewall-agent.service` → no output.
11. C1/C2: `grep -n '90' README.md deploy/firewall-agent.conf.example` → the rate-limit explanation in both;
    `grep -n 'one poll interval' README.md deploy/firewall-agent.service` → no output (the old stop-latency wording is gone).
12. C3: `grep -n '^## \[1.0.1\]' CHANGELOG.md` → one line, above `## [1.0.0]`.
13. **Compiler-eye pass** (the lesson of spec 04, `Docs/plans/stage12-ralph-plan.md` "How the loop went"):
    (a) an odd-quote scan of every changed `.c`/`.h` file, as the spec 04 reviewer ran it, finds no string literal left open at the end of a line;
    (b) a table of every macro and constant this spec uses for the first time (`O_NOFOLLOW`, `SIG_BLOCK`, `CLOCK_MONOTONIC`, `EAGAIN`, `CURLOPT_NOPROXY`, …), each with its type and signedness from the header text, and how each `-Wconversion`-sensitive expression avoids a sign or width change (`time_t`/`long` arithmetic on `struct timespec` included).
14. Frozen: `git diff --stat <start>..HEAD -- kernel/ firewall-agent/src/agent.c firewall-agent/src/config.c firewall-agent/src/netlink.c` → empty.
15. Scope: `git diff --stat <start>..HEAD` → only `firewall-agent/src/{main,rules,http,sync}.c`,
    `firewall-agent/src/{rules,agent_version}.h`, `firewall-agent/tests/test_rules.c`, `deploy/**`,
    `README.md`, `CHANGELOG.md`, `ralph/fix_plan.md`, `Docs/AI convertion.txt`.
16. Gates G1–G8. G3 has a row for each of `sigprocmask`, `sigtimedwait`, `clock_gettime`, `O_NOFOLLOW` (glibc as shipped in Ubuntu 26.04: 2.43), `memchr`, `CURLOPT_NOPROXY` (curl as shipped),
    the systemd directives of B3 and the seccomp groups (systemd v259 `seccomp-util.c`), and the `srcversion` source of B1 (Linux v7.0).

## VM verification (reviewer walks the user through this)

Snapshot first. App stack up (H4). Build as the user (`make -B` — `make clean` cannot `rmdir` on
the shared folder), install as root. Manual agent runs use `sudo env …` (never `sudo -E`).

- **V1 — builds and unit tests.** `cd firewall-agent && make -B && make -B test 2>&1 | tail -5 && make -B probe`
  → 0 warnings, `0 failure(s)`, the two new tests listed. `/usr/local/sbin/firewall-agent --version` after V2 → `firewall-agent 1.0.1 (protocol 1)`.
- **V2 — install over the running 1.0.0, module unchanged.** `sudo sh deploy/install.sh` → step 2 prints
  `module up to date …, not reloaded` (the kernel source did not change); the agent is restarted on the
  new binary; `ls /usr/local/share/doc/firewall-agent/README.md` exists; `systemctl is-active` → `active`;
  journal `sync ok` within one interval; `ping -c3 8.8.8.8` / `8.8.4.4` match the current app rules.
- **V3 — no SIGSYS under the tighter filter.** `journalctl -u firewall-agent -b --no-pager | grep -ciE 'sigsys|core-dump|code=killed'` → `0`
  after at least 3 polls and one `systemctl restart`; `systemctl show -p NRestarts firewall-agent` unchanged;
  `systemd-analyze security firewall-agent.service --no-pager | tail -1` → exposure ≤ the spec 07 value (1.9).
- **V4 — stop latency (A1), with a control.** Set `POLL_INTERVAL_SECONDS=3600` in the conf, restart, wait for
  the first `sync ok`; then 10 times: `start=$(date +%s%N); sudo systemctl stop firewall-agent; echo $(( ($(date +%s%N)-start)/1000000 )) ms; sudo systemctl start firewall-agent; sleep 3`
  → every stop well under 1 s (with the 1.0.0 binary, a stop that lost the race would take up to 90 s and end in SIGKILL);
  journal shows `stopping (SIGTERM)` each time, never `Killing` / `State 'stop-sigterm' timed out`. Restore `POLL_INTERVAL_SECONDS=10`.
  Also stop **during** a poll: stop Node (`docker compose … stop backend`), wait for one
  `stage=fetch reason=transport` line, then `systemctl stop` → returns within the HTTP timeout (≤ ~10 s). Start Node again.
- **V5 — symlinked lock file (A2).** `mkdir -p /tmp/fwlk && ln -sf /tmp/fwlk/target /tmp/fwlk/agent.lock`;
  `sudo env FIREWALL_LOCK_FILE=/tmp/fwlk/agent.lock FIREWALL_API_URL=… FIREWALL_USER_ID=1 /usr/local/sbin/firewall-agent; echo $?`
  → `lock file: open failed: ELOOP …`, exit `1`, and `ls /tmp/fwlk/target` → no such file. **Control:** `rm /tmp/fwlk/agent.lock`,
  then the same command → a regular lock file is created and the agent runs (the service holds a different lock file, so
  this copy is not refused); after one `sync ok`, Ctrl-C → `stopping (SIGINT)`, exit `0`. The directory is not sticky, so
  `fs.protected_symlinks` cannot explain the V5 result; only `O_NOFOLLOW` does.
- **V6 — proxy variables ignored (A4), with a mutation.** `sudo env http_proxy=http://127.0.0.1:9 ALL_PROXY=http://127.0.0.1:9 FIREWALL_API_URL=… FIREWALL_USER_ID=1 FIREWALL_LOCK_FILE=/tmp/fwlk/once.lock /usr/local/sbin/firewall-agent --once; echo $?`
  → `sync ok`, exit `0`. **Mutation M1:** copy `src/http.c` to `/tmp`, delete the `CURLOPT_NOPROXY` line, `make -B`,
  run the same command with `build/firewall-agent` → `stage=fetch reason=transport` (connection refused at port 9), exit `1`;
  restore from `/tmp`, `make -B`, run again → `sync ok`.
- **V7 — NUL test can fail (A3), mutation M2.** Copy `src/rules.c` to `/tmp`; make the NUL helper always return
  false; `make -B test` → `test_embedded_nul_rejected` red; restore, `make -B test` → green.
- **V8 — newer module is reloaded (B1).** Copy `kernel/firewall_module.c` to `/tmp`; append one comment line to it
  (changes `srcversion`, not behaviour); `make -C kernel -B`; `sudo sh deploy/install.sh` → prints `reloading
  firewall_module (<old> -> <new>) …`; `cat /sys/module/firewall_module/srcversion` = `modinfo -F srcversion kernel/firewall_module.ko`;
  `dmesg | grep 'firewall_module: ' | tail -3` → `loaded` then `ruleset installed: generation 1`; agent `active`.
  Restore the file from `/tmp`, `make -C kernel -B`, `sudo sh deploy/install.sh` → reloads back; run install once more
  → `module up to date …, not reloaded`. `git status` from Windows → `kernel/` clean.
- **V9 — uninstall/reinstall.** `sudo sh deploy/uninstall.sh` → `/usr/local/share/doc/firewall-agent` gone, conf kept;
  `sudo sh deploy/install.sh` → back to V2's state; `ping -c3 8.8.8.8` / `8.8.4.4` match the app rules.
- **V10 — the stage still holds.** `python3 tests/system_test.py; echo "exit $?"` → `PASS P0` … `PASS P5`, exit `0`
  (wait out the rate-limit window or restart the backend first, per C1).
