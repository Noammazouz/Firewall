# Spec 15 — System test: prove `dst` and `src` with traffic

Promise: `<promise>SPEC15-SYSTEM-TEST-COMPLETE</promise>` · max iterations 10
**Depends on spec 14, Reviewed.**
Rulings: 1, 8, 9, 14, 20 (`Docs/plans/closeout-ralph-plan.md`); Stage 12 ruling 12 (VM test discipline).
Start of spec (`<start>`): `git log -1 --format=%h --grep="docs(ralph): review spec 14 - pass"`.

## Why

Plan item 2: `tests/system_test.py` must show a direction change through the whole chain (app → agent
→ kernel → verdict). The two directions are told apart by **how** a ping fails:
- `dst X` drops the VM's own outgoing packet at `LOCAL_OUT` (spec 12) → the **send itself fails** with
  `EPERM` (Python: `PermissionError` from `socket.sendto`);
- `src X` lets the packet out and drops X's reply at `PRE_ROUTING` → the send succeeds, `ping` **times out**.

**`ping`'s own text is not used to detect EPERM (Q8 (A), user, 2026-12-16).** M12 observed that the VM's
iputils (`20250605`) swallows the send error: it prints no `Operation not permitted`, just waits out `-W` and
reports `100% packet loss`, while a UDP `sendto` to the same address raises `EPERM` at once (and dmesg shows
the `LOCAL_OUT` drop). So EPERM is read from a UDP `sendto`; `ping` is used only to tell `reply` from
`timeout`. A drop is by address, so UDP and ICMP get the same verdict.

**A conflict in the plan text, resolved by the user (Q4 (A), 2026-12-08).** The plan names
`dst 1.1.1.1` for P3a "after P3". But P1 already created `1.1.1.1` (no direction → `any`) and keeps it
until P5, and the app's unique key is `(user_id, type, value)` (firewall plan ruling 6): a second create
of `1.1.1.1` is a duplicate the writer ignores, so P3a would never see its rule. The direction steps
therefore use a **second reserved address, `1.0.0.1`** (Cloudflare's other resolver: answers ping like
`1.1.1.1`, never used by the stage). Everything else follows the plan: the steps run after P3, P3b
switches by delete + create, P3c cleans up.

## What to do (`tests/system_test.py` only)

### A. Constants and the docstring

- `DIR_IP = "1.0.0.1"` next to `TEST_IP`, with a comment (why a second address: the unique key).
- The docstring's reserved-values list gains `IP   1.0.0.1 (direction steps P3a-P3c)` and one line on the
  EPERM-vs-timeout observation.

### B. One new observation

```python
def ping_outcome(host: str) -> str:
    """'reply', 'eperm' (dropped on the way out) or 'timeout' (no reply)."""
```
Two observations, in this order (standard library only, `socket` is already imported):
1. **Send probe:** one UDP datagram — `socket.socket(AF_INET, SOCK_DGRAM)`, `settimeout(...)`,
   `sendto(b"x", (host, UDP_PROBE_PORT))` inside `try`/`finally: close()`, with a named constant
   `UDP_PROBE_PORT = 9` (the discard port; nothing listens, nothing is expected back). `except
   PermissionError` → return `'eperm'` (the kernel dropped it on the way out). Any other `OSError`
   (network unreachable, …) is **not** `'eperm'`: fall through to step 2.
2. **Reply probe:** `ping -4 -n -c 1 -W PING_WAIT_S host` (list form, never a shell,
   `SUBPROCESS_TIMEOUT_S`): exit 0 → `'reply'`; anything else (non-zero exit, a subprocess error or
   timeout) → `'timeout'`. The text of ping's output is **never** inspected.

`ping()` and `ping_once_ok()` are unchanged.

### C. GET helper

`rule_direction(doc, kind, value) -> Optional[str]`: the `direction` of the active blacklist rule with
that value, or `None` (missing key, or no such rule). Reuses `_group()` / `_value_matches()`.

### D. P0 (additions only)

`DIR_IP` must be absent from GET (abort exactly like `TEST_IP`, "never touch a rule this run did not
create") and must answer one ping before the test.

### E. Three new steps, run after P3 and before P4

Each waits with the existing `wait_until(…, self.wait_s, …)` and fails with a `StepFailed` that names
what was seen.

- **P3a — `dst`: outgoing dropped.** `POST /ips {"values":[DIR_IP],"mode":"blacklist","direction":"dst"}`
  → 202; set `self.dir_posted`; wait for its id (`_wait_for_id("ips", DIR_IP)`) into `self.dir_id`;
  `rule_direction(...) == "dst"` (proves the app stored it); then
  `wait_until(lambda: ping_outcome(DIR_IP) == "eperm", …, PROBE_POLL_S)`; control
  `ping_outcome(CONTROL_IP) == "reply"`.
- **P3b — switch to `src`: reply dropped.** `DELETE /rules {"ids":[self.dir_id]}` → 202; wait until
  `DIR_IP` is gone from GET; clear `self.dir_id` / `self.dir_posted`; `POST` again with
  `"direction":"src"`; wait for the new id and `rule_direction == "src"`; then
  `wait_until(lambda: ping_outcome(DIR_IP) == "timeout", …)` — `'reply'` (between the two syncs) and
  `'eperm'` (the old `dst` still installed) both keep waiting; control `ping_outcome(CONTROL_IP) == "reply"`.
- **P3c — clean up.** `DELETE` the `src` rule's id → 202; wait until gone from GET and until
  `ping_outcome(DIR_IP) == "reply"`; clear `self.dir_id` / `self.dir_posted`.

Register them in `main()`'s `steps` between P3 and P4:
`("P3a ip dst rule: outgoing dropped", …)`, `("P3b ip src rule: reply dropped", …)`,
`("P3c direction cleanup", …)`.

### F. Cleanup on failure (named changes)

- `__init__` gains `self.dir_id: Optional[int] = None` and `self.dir_posted = False`; the comment
  "Ids THIS run created (P1, P3)" becomes "(P1, P3, P3a/P3b)".
- `final_cleanup()` gains, like the other two, "posted but id unseen → `active_or_any_id(…, "ips", DIR_IP)`".
- `_own_ids()` returns `self.dir_id` too (its one `return` line changes).
- P5 is unchanged: after a passing P3c, `DIR_IP` is already gone.

### G. Unchanged

P1–P5 bodies, `ping()`, `connect()`, the listeners, the argument parsing, the exit status. (With spec 12,
P2's `ping` of `TEST_IP` is dropped at `LOCAL_OUT`; iputils then still prints `100% packet loss` — observed
in M12 block 2 — so `ping_once_ok()` stays `False` and the loss stays `100%`; M15 confirms.)

## Acceptance criteria (Git Bash, repo root — paste each command and its output in the log)

1. `grep -A7 '^- \*\*14\*\*' ralph/fix_plan.md | grep -c '\[x\] Reviewed'` → `1`.
2. `python -m py_compile tests/system_test.py; echo $?` → `0` (syntax only, not a run — PROMPT.md).
3. `grep -nE '^DIR_IP = "1\.0\.0\.1"' tests/system_test.py` → 1 line (and `UDP_PROBE_PORT = 9` beside it);
   `grep -nE 'def (ping_outcome|rule_direction|p3a_|p3b_|p3c_)' tests/system_test.py` → 5 lines.
4. `grep -nE '"P3[abc] ' tests/system_test.py` → 3 lines, between the `"P3 port rule enforced"` and
   `"P4 deactivate ip rule"` lines (line numbers increase).
5. `grep -n '"eperm"' tests/system_test.py` → the classifier and P3a; `grep -n '"timeout"' tests/system_test.py`
   → the classifier and P3b (plus the existing `connect()` lines).
5a. EPERM comes from the send, not from ping's text: `grep -nE 'PermissionError|sendto\(|UDP_PROBE_PORT' tests/system_test.py`
   → the constant, the `sendto`, and `except PermissionError` inside `ping_outcome`;
   `grep -ni 'not permitted' tests/system_test.py` → **no output** (no match on ping's wording, not even in a
   comment that is read as the test).
6. `grep -nE '"direction": ?"(dst|src)"' tests/system_test.py` → the two POST payloads.
7. P0 guards `DIR_IP`: `grep -n 'DIR_IP' tests/system_test.py` → includes an absence check and a ping
   inside `p0_preflight` (paste the function).
8. Cleanup: `grep -nE 'dir_id|dir_posted' tests/system_test.py` → `__init__`, P3a–P3c, `final_cleanup`, `_own_ids`.
9. Only named lines removed: `git diff <start>..HEAD -- tests/system_test.py | grep -E '^-[^-]'` → only
   the `# Ids THIS run created (P1, P3)` comment and the `_own_ids()` return line.
10. No shell: `grep -nE 'shell=True|os\.system' tests/system_test.py` → no output.
11. Scope: `git diff --stat <start>..HEAD` → only `tests/system_test.py`, `ralph/fix_plan.md`,
    `Docs/AI convertion.txt`.
12. Gates G1–G8 (G9 n/a: no C). G6: no new rule value outside the reserved set; cleanup deletes only ids
    this run created (show the code path).

**Manual — not a loop criterion (REVIEW §6 M15):** in the VM with the installed protocol-2 stack:
`python3 tests/system_test.py` → `PASS` for P0, P1, P2, P3, P3a, P3b, P3c, P4, P5, exit 0; then with the
agent frozen (`systemctl kill --signal=SIGSTOP firewall-agent`) → a visible `FAIL` (P2), cleanup runs,
exit 1; `SIGCONT`.

## Out of scope (a finding if done)

Changing P1–P5's behaviour or values; using `1.1.1.1` for the direction steps (the conflict above); a
PATCH-based direction change (the app has none); new dependencies (standard library only); any C file;
`../firewall-Noammazouz`.

## If blocked

Spec 14 not Reviewed → "Blocked" once, no promise. If the app's `POST /ips` does not accept `direction`
(read `../firewall-Noammazouz/node-service/src/adapters/in/http/validation/schemas.ts`) → Questions and
stop without the promise: firewall spec 32 is not what this spec assumed.
