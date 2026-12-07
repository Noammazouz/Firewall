# Stage 12 — Netfilter Integration Verification (Tasks 8–9)

Evidence for the end-to-end integration: a rule written through the application reaches
PostgreSQL, is read back through the Node.js API by `firewall-agent`, crosses into the kernel as
one Generic Netlink `REPLACE_RULES`, and changes the Netfilter verdict — and every failure keeps
the last valid ruleset.

Environment: Ubuntu 26.04 VM (`7.0.0-30-generic`, VirtualBox, host-only `192.168.56.101`), repo on
the shared folder `/media/sf_kernel-Noammazouz`; the app stack (Node.js, RabbitMQ, Python writer,
PostgreSQL) in Docker on the Windows host `192.168.56.1`, Node.js on port 3000. Module `1.0.0`,
agent `1.0.0`, Generic Netlink protocol `1`, installed with `deploy/install.sh` and running as
`firewall-agent.service`.

The outputs below are filled in by the reviewer during the spec 08 VM phase
(`ralph/REVIEW.md` §6), verbatim, from one run in the order of the brief.

Rules under test:

| Rule | Value | Observed with |
|---|---|---|
| ip blacklist (Task 8) | `8.8.8.8` | `ping` from the VM: echo replies arrive with source `8.8.8.8` → dropped at `PRE_ROUTING` |
| ip blacklist (system test) | `1.1.1.1` | `ping` from the VM |
| port blacklist (system test) | `5555` | loopback TCP connect to `127.0.0.1:5555` — loopback traffic re-enters `PRE_ROUTING` |

**Control.** `8.8.4.4` and port `5556` are on no list. Without them, a failed ping to `8.8.8.8` or a
timed-out connect to `5555` would be equally consistent with "the rule is enforced" and "the module
(or the network) broke everything". Each blocked observation is paired with its control passing,
so only the rule can explain the difference.

Conventions (Ubuntu 26.04): `sudo` ignores `-E`, so a manual agent run passes its configuration
with `sudo env …` (never `sudo -E`, never `sudo VAR=…`); `sudo reboot` is refused while a desktop
session is logged in, so the reboot uses `sudo systemctl reboot -i`. The VM has no `git` and no
`curl` CLI: app-side writes are made **from Windows** with `curl.exe`. Take a VM snapshot first.

Shell helpers used below:

```bash
# VM
cd /media/sf_kernel-Noammazouz
```

```powershell
# Windows (PowerShell), from ..\firewall-Noammazouz
$API = "http://localhost:3000/api/firewall"
$H   = @("-H", "X-User-Id: 1", "-H", "Content-Type: application/json")
function psql-q($sql) { $sql | docker compose --env-file .env.dev -f docker-compose.dev.yml exec -T db sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB' }
```

---

## 0. Builds and unit tests at the release versions

**Proves:** the released sources build warning-free, the unit tests pass, and the installed
module and agent are `1.0.0` speaking protocol `1`.

**Commands (VM):**

```bash
cd kernel && make -B W=1 2>&1 | tail -5 && cd ..
perl /tmp/checkpatch.pl --no-tree -f kernel/firewall_module.c | tail -3
perl /tmp/checkpatch.pl --no-tree -f kernel/firewall_protocol.h | tail -3
cd firewall-agent && make -B && make -B test 2>&1 | tail -5 && cd ..
sudo sh deploy/install.sh
modinfo firewall_module | grep '^version'
/usr/local/sbin/firewall-agent --version
```

**Expected:** no warning from our files; checkpatch `0 errors`; `make test` all green;
`version:        1.0.0`; `firewall-agent 1.0.0 (protocol 1)`.

Output (captured at review):

```
```

---

## 1. Task 8 step 1 — a blacklist rule through the application, present in PostgreSQL

**Proves:** the rule is written by the application's own flow (Node.js → RabbitMQ → Python →
PostgreSQL), not by hand.

**Commands (Windows):**

```powershell
curl.exe -s -X POST "$API/ips" @H -d '{\"values\":[\"8.8.8.8\"],\"mode\":\"blacklist\"}'
# if the rule already exists but is inactive, activate it instead:
# curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[<id>],\"active\":true}'
psql-q "select id,type,mode,value,active from rules where value='8.8.8.8';"
```

**Expected:** `202` `{"status":"accepted",…}`; one row `ip | blacklist | 8.8.8.8 | t`.

Output (captured at review):

```
```

---

## 2. Task 8 steps 2–3 — the agent fetches, the kernel receives, matching traffic is dropped

**Proves:** the module and the agent are running; the agent's poll reached Node.js and the kernel
accepted the ruleset; `8.8.8.8` is dropped while the control passes.

**Commands (VM):**

```bash
lsmod | grep firewall_module
systemctl is-active firewall-agent
journalctl -u firewall-agent -n 5 --no-pager
sudo dmesg | grep 'ruleset installed' | tail -1
ping -c3 8.8.8.8
ping -c3 8.8.4.4
```

**Expected:** module listed; `active`; `sync ok: sent=<n> …` lines; `ruleset installed: generation
<g>, <n> ip, <m> port`; `8.8.8.8` 100% packet loss; `8.8.4.4` 0% packet loss.

Output (captured at review):

```
```

---

## 3. Task 8 step 4 — deactivate through the application; filtering changes within one interval

**Proves:** a rule change takes effect without rebuilding or reloading the module: same module
instance, higher generation.

**Commands (Windows, then VM immediately):**

```powershell
curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[<id of 8.8.8.8>],\"active\":false}'
```

```bash
start=$(date +%s); until ping -c1 -W1 8.8.8.8 >/dev/null; do sleep 1; done; echo "passes after $(( $(date +%s) - start )) s"
sudo dmesg | grep -E 'firewall_module: (loaded|ruleset installed)' | tail -3
```

**Expected:** passes after ≤ `POLL_INTERVAL_SECONDS` + a few seconds (Python's apply); a single
`loaded` line before the last installs (no reload), generation incremented, one ip fewer.

Output (captured at review):

```
```

---

## 4. Task 8 steps 5–6 — Node.js down: failures reported, last rules kept; back up: recovery

**Proves:** an API outage never clears or replaces the kernel rules (rulings 5, 9), and the agent
recovers by itself.

**Commands (Windows: re-activate, then stop Node.js):**

```powershell
curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[<id of 8.8.8.8>],\"active\":true}'
# wait one interval, then:
docker compose --env-file .env.dev -f docker-compose.dev.yml stop backend
```

**Commands (VM, after two intervals):**

```bash
journalctl -u firewall-agent -n 4 --no-pager
ping -c3 8.8.8.8
sudo dmesg | grep 'ruleset installed' | tail -1
```

**Commands (Windows: start Node.js, change a rule):**

```powershell
docker compose --env-file .env.dev -f docker-compose.dev.yml start backend
curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[<id of 8.8.8.8>],\"active\":false}'
```

**Commands (VM, after one interval):**

```bash
journalctl -u firewall-agent -n 4 --no-pager
ping -c3 8.8.8.8
```

**Expected:** while down: `sync failed: stage=fetch reason=…` lines, `8.8.8.8` still 100% loss,
no new `ruleset installed` line; after start: `sync recovered after <n> failed poll(s)`, `sync ok`,
and `8.8.8.8` passes (the change made while recovering is applied).

Output (captured at review):

```
```

---

## 5. Task 8 step 7 — reboot: module, service and rules come back unattended

**Proves:** `modules-load.d` loads the module and systemd starts the agent at boot, and the agent
restores the current rules from the API with no manual step.

**Commands (Windows first: re-activate `8.8.8.8`; then VM):**

```powershell
curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[<id of 8.8.8.8>],\"active\":true}'
```

```bash
sudo systemctl reboot -i
# after logging in again:
uptime -s
lsmod | grep firewall_module
systemctl is-active firewall-agent
journalctl -b -u firewall-agent -o short-monotonic --no-pager | grep -m1 'sync ok'
sudo dmesg | grep -E 'firewall_module: (loaded|ruleset installed)' | head -2
ping -c3 8.8.8.8
ping -c3 8.8.4.4
```

**Expected:** `uptime -s` later than before the reboot (a new boot, not an inhibited one); module
listed; `active`; the first `sync ok` within seconds of the network coming up; `8.8.8.8` 100% loss,
`8.8.4.4` 0%. Between `loaded` and the first `ruleset installed` the module accepts everything
(documented fail-open at boot).

Output (captured at review):

```
```

---

## 6. Task 8 step 8 — a valid empty active ruleset clears the kernel on purpose

**Proves:** an empty but valid response is a real state and is sent (`RULE_COUNT = 0`), unlike a
failed request, which is never sent.

**Commands (Windows: deactivate every ip/port blacklist rule of user 1):**

```powershell
psql-q "select id,type,mode,value,active from rules where user_id=1 and type in ('ip','port') and mode='blacklist' and active;"
curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[<every id listed>],\"active\":false}'
```

**Commands (VM, after one interval):**

```bash
journalctl -u firewall-agent -n 2 --no-pager
sudo dmesg | grep 'ruleset installed' | tail -1
ping -c3 8.8.8.8
```

**Expected:** `sync ok: sent=0 …`; `ruleset installed: generation <g>, 0 ip, 0 port`; `8.8.8.8`
0% loss.

Output (captured at review):

```
```

---

## 7. Task 9 — system test: an application rule change observed as packet filtering

**Proves:** one automated run of the whole chain — create an ip rule and a port rule through the
API, observe both enforced (with controls), deactivate the ip rule and observe only it lifted,
delete both and observe the port open again. It only uses the reserved values `1.1.1.1` / `5555`,
asserts they are absent first, and deletes only the ids it created, even after a failure.

**Commands (VM; re-activate nothing — the test is independent of `8.8.8.8`):**

```bash
python3 tests/system_test.py; echo "exit $?"
```

**Commands (Windows, afterwards — cleanup worked):**

```powershell
curl.exe -s "$API/rules" -H "X-User-Id: 1" | Select-String -Pattern '1\.1\.1\.1|5555'
```

**Expected:** `PASS P0 preflight` … `PASS P5 cleanup`, `exit 0`; the Windows check prints nothing.

Output (captured at review):

```
```

---

## 8. Task 9 — the system test can fail

**Proves:** the test observes packets rather than the API: with the agent not syncing, the rule
reaches PostgreSQL but is never enforced, so P2 fails — and the `finally` cleanup still deletes it.

**Why the agent is frozen, not stopped:** P0 requires `systemctl is-active firewall-agent` ==
`active` (spec 08 §1), so after `systemctl stop` the run would end at `FAIL P0`, never reaching
P2. `SIGSTOP` keeps the unit active while the agent cannot poll; `SIGCONT` resumes it (the kernel
keeps its ruleset throughout). Spec 08's V9 says `systemctl stop`; the conflict is recorded under
Questions in `ralph/fix_plan.md` — the reviewer may run both forms.

**Commands (VM):**

```bash
sudo systemctl kill --signal=SIGSTOP firewall-agent
systemctl is-active firewall-agent          # still "active"
python3 tests/system_test.py; echo "exit $?"
sudo systemctl kill --signal=SIGCONT firewall-agent
journalctl -u firewall-agent -n 2 --no-pager
```

**Commands (Windows, afterwards):**

```powershell
curl.exe -s "$API/rules" -H "X-User-Id: 1" | Select-String -Pattern '1\.1\.1\.1|5555'
```

**Expected:** `PASS P0`, `PASS P1`, `FAIL P2 ip rule enforced: 1.1.1.1 still reachable after 20.0s
(never enforced)`, `cleanup: DELETE ids [<id>] accepted`, `exit 1`; the agent logs `sync ok` again
after `SIGCONT`; the Windows check prints nothing. (Literal spec form, for comparison:
`sudo systemctl stop firewall-agent` → `FAIL P0 preflight: systemctl is-active firewall-agent !=
active`, `exit 1`, nothing created; then `sudo systemctl start firewall-agent`.)

Output (captured at review):

```
```

---

## 9. Why — the brief's three questions

Answered in `README.md` § "Why", with file:line citations; walked through once more with the
reviewer at the end of the VM phase.

Output (captured at review):

```
```
