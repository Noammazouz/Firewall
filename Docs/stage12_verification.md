# Stage 12 — Netfilter Integration Verification (Tasks 8–9)

§10 re-runs Tasks 8–9 after the Stage 1-12 close-out (protocol 2).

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
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ uname -r; python3 --version; ping -V
7.0.0-30-generic
Python 3.14.4
ping from iputils 20250605
libcap: yes, IDN: yes, NLS: no, error.h: yes, getrandom(): yes, __fpending(): yes
$ ls -l /tmp/checkpatch.pl     (checkpatch.pl, spelling.txt, const_structs.checkpatch fetched with wget from git.kernel.org, ?h=v7.0)
-rw-rw-r-- 1 vboxuser vboxuser 243447 Dec  7  2026 /tmp/checkpatch.pl
$ cd kernel && make -B W=1 2>&1 | tail -5 && cd ..
  BTF [M] firewall_module.ko
Skipping BTF generation for firewall_module.ko due to unavailability of vmlinux
make[4]: warning:  Clock skew detected.  Your build may be incomplete.
make[2]: Leaving directory '/media/sf_kernel-Noammazouz/kernel'
make[1]: Leaving directory '/usr/src/linux-headers-7.0.0-30-generic'
$ (cd kernel && make -B W=1 2>&1 | grep -E 'warning:|error:' | grep -v 'Clock skew'; echo "kernel build done")
warning: the compiler differs from the one used to build the kernel
kernel build done
$ perl /tmp/checkpatch.pl --no-tree -f kernel/firewall_module.c | grep -E '^(total|WARNING|ERROR)'
WARNING: Prefer kzalloc_obj over kzalloc with sizeof
WARNING: Macros with flow control statements should be avoided
WARNING: Possible unnecessary 'out of memory' message
total: 0 errors, 3 warnings, 686 lines checked
$ perl /tmp/checkpatch.pl --no-tree -f kernel/firewall_protocol.h | tail -3
total: 0 errors, 0 warnings, 81 lines checked

kernel/firewall_protocol.h has no obvious style problems and is ready for submission.
$ cd firewall-agent && make -B 2>&1 | tail -3 && make -B test 2>&1 | tail -5 && cd ..
mkdir -p build
cc -I/usr/include/x86_64-linux-gnu -isystem /usr/include/mit-krb5 -isystem /usr/include/mit-krb5 -I/usr/include/p11-kit-1 -I/usr/include/cjson -I/usr/include/libnl3 -I../kernel -Isrc -std=c11 -O2 -g -Wall -Wextra -Werror -Wformat=2 -Wconversion -Wshadow -Wstrict-prototypes -Wmissing-prototypes -D_POSIX_C_SOURCE=200809L src/main.c src/rules.c src/netlink.c src/config.c src/http.c src/sync.c src/agent.c src/log.c -o build/firewall-agent -lcurl -lcjson -lnl-genl-3 -lnl-3
RUN  test_a7_valid_empty_applied
RUN  test_a8_long_sequence
RUN  test_a9_many_fetch_failures
0 failure(s)
make: warning:  Clock skew detected.  Your build may be incomplete.
$ sudo sh deploy/uninstall.sh && sudo sh deploy/install.sh 2>&1 | tail -5
==> 1. stop and disable firewall-agent.service, remove the unit
Removed '/etc/systemd/system/multi-user.target.wants/firewall-agent.service'.
==> 2. remove /usr/local/sbin/firewall-agent
make: Entering directory '/media/sf_kernel-Noammazouz/firewall-agent'
rm -f /usr/local/sbin/firewall-agent
make: Leaving directory '/media/sf_kernel-Noammazouz/firewall-agent'
==> 3. remove /etc/modules-load.d/firewall.conf
==> 4. unload firewall_module
==> 5. remove the module from /lib/modules/7.0.0-30-generic/extra, depmod
make: Entering directory '/media/sf_kernel-Noammazouz/kernel'
rm -f /lib/modules/7.0.0-30-generic/extra/firewall_module.ko
depmod -a 7.0.0-30-generic
make: Leaving directory '/media/sf_kernel-Noammazouz/kernel'
kept /etc/firewall-agent.conf (operator data) - remove it by hand if no longer needed
==> done
     CGroup: /system.slice/firewall-agent.service
             └─7118 "(firewall-agent)"

Dec 07 15:15:35 Ubuntu1 systemd[1]: Started firewall-agent.service - Firewall agent - syncs the Node.js rules API into firewall_module.
==> done
$ modinfo firewall_module | grep '^version'; cat /sys/module/firewall_module/version
version:        1.0.0
1.0.0
$ /usr/local/sbin/firewall-agent --version
firewall-agent 1.0.0 (protocol 1)
$ sudo grep -E '^(FIREWALL_USER_ID|POLL_INTERVAL_SECONDS)' /etc/firewall-agent.conf
FIREWALL_USER_ID=1
POLL_INTERVAL_SECONDS=10
$ systemctl is-active firewall-agent; sudo journalctl -u firewall-agent -n 3 --no-pager
active
Dec 07 15:19:26 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 07 15:19:36 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 07 15:19:47 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0

Judged: pass. "Clock skew" = shared-folder timestamps; "compiler differs" = VM toolchain, not our file;
the 3 checkpatch warnings were accepted at the spec 03/04 reviews. uninstall.sh ran first because
install.sh does not reload a newer .ko over a loaded one (spec 07 carried Low).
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
(Windows PowerShell, from ..\firewall-Noammazouz; writes made with Invoke-RestMethod:
 $API = "http://localhost:3000/api/firewall"; $Hd = @{ 'X-User-Id' = '1' }
 function Send-Fw($m, $p, $b) { Invoke-RestMethod -Method $m -Uri "$API$p" -Headers $Hd -ContentType 'application/json' -Body $b | ConvertTo-Json -Compress })

PS> psql-q "select id,user_id,type,mode,value,active from rules where value='8.8.8.8';"
  id   | user_id | type |   mode    |  value  | active
-------+---------+------+-----------+---------+--------
 30487 |       1 | ip   | blacklist | 8.8.8.8 | t
(1 row)

The rule already existed and was active, so step 1 was exercised as "activate" through the app:
PS> Send-Fw Patch '/rules/status' '{"ids":[30487],"active":false}'
{"status":"accepted","operation_id":"cbd5fed4-bc68-4559-879f-df56534d4bdf"}
PS> Start-Sleep 15
PS> psql-q "select id,user_id,type,mode,value,active from rules where value='8.8.8.8';"
  id   | user_id | type |   mode    |  value  | active
-------+---------+------+-----------+---------+--------
 30487 |       1 | ip   | blacklist | 8.8.8.8 | f
(1 row)

PS> Send-Fw Patch '/rules/status' '{"ids":[30487],"active":true}'
{"status":"accepted","operation_id":"86e4e987-174c-4150-baf0-df7c6c336a5f"}
PS> Start-Sleep 3
PS> psql-q "select id,user_id,type,mode,value,active from rules where value='8.8.8.8';"
  id   | user_id | type |   mode    |  value  | active
-------+---------+------+-----------+---------+--------
 30487 |       1 | ip   | blacklist | 8.8.8.8 | t
(1 row)

Judged: pass (two earlier paste attempts sent nothing - a line-by-line `if/elseif` and the `fw`
alias of Format-Wide; the row was unchanged by them).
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
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ lsmod | grep firewall_module
firewall_module        20480  0
$ systemctl is-active firewall-agent
active
$ sudo journalctl -u firewall-agent -n 5 --no-pager
Dec 07 15:23:17 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 07 15:23:27 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 07 15:23:37 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 07 15:23:47 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 07 15:23:58 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
$ sudo dmesg | grep -E 'firewall_module: (loaded|ruleset installed)' | tail -3
[ 2454.392809] firewall_module: ruleset installed: generation 49, 3 ip, 0 port
[ 2463.650595] firewall_module: ruleset installed: generation 50, 3 ip, 0 port
[ 2472.924033] firewall_module: ruleset installed: generation 51, 3 ip, 0 port
$ ping -c3 8.8.8.8
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 0 received, 100% packet loss, time 2018ms

$ ping -c3 8.8.4.4
PING 8.8.4.4 (8.8.4.4) 56(84) bytes of data.
64 bytes from 8.8.4.4: icmp_seq=1 ttl=255 time=19.8 ms
64 bytes from 8.8.4.4: icmp_seq=2 ttl=255 time=19.1 ms
64 bytes from 8.8.4.4: icmp_seq=3 ttl=255 time=16.2 ms

--- 8.8.4.4 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 1998ms
rtt min/avg/max/mdev = 16.219/18.374/19.822/1.553 ms

Judged: pass.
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
PS> Send-Fw Patch '/rules/status' '{"ids":[30487],"active":false}'
{"status":"accepted","operation_id":"905ec99e-92b5-487c-8b93-670383298fc7"}

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ start=$(date +%s); until ping -c1 -W1 8.8.8.8 >/dev/null; do sleep 1; done; echo "8.8.8.8 passes after $(( $(date +%s) - start )) s"
8.8.8.8 passes after 4 s
$ sudo dmesg | grep -c 'firewall_module: loaded'
3
$ sudo dmesg | grep 'ruleset installed' | tail -2
[ 2584.186844] firewall_module: ruleset installed: generation 63, 3 ip, 0 port
[ 2593.440048] firewall_module: ruleset installed: generation 64, 2 ip, 0 port
$ sudo journalctl -u firewall-agent -n 2 --no-pager
Dec 07 15:25:58 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 07 15:26:08 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=2 skipped_inactive=1 skipped_domain=0 skipped_whitelist=0
$ ping -c3 8.8.8.8
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.
64 bytes from 8.8.8.8: icmp_seq=1 ttl=255 time=19.0 ms
64 bytes from 8.8.8.8: icmp_seq=2 ttl=255 time=18.2 ms
64 bytes from 8.8.8.8: icmp_seq=3 ttl=255 time=19.5 ms

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2026ms
rtt min/avg/max/mdev = 18.151/18.896/19.510/0.562 ms

Judged: pass. 4 s <= one 10 s interval. The `loaded` count (3) is every load since boot (earlier
sessions + the V1 reinstall); the proof of no reload is the generation, rising without reset from
49-51 (section 2) to 63-64 - a reload restarts it at 1.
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
PS> Send-Fw Patch '/rules/status' '{"ids":[30487],"active":true}'
{"status":"accepted","operation_id":"56501ab2-6645-47f3-9a60-379a46ebbc3d"}
PS> Start-Sleep 15
PS> docker compose --env-file .env.dev -f docker-compose.dev.yml stop backend
[+] stop 1/1
 ✔ Container firewall-noammazouz-dev-backend-1 Stopped                                                              1.7s

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ sleep 25
$ sudo journalctl -u firewall-agent -n 4 --no-pager
Dec 07 15:27:48 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 07 15:27:59 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 07 15:28:14 Ubuntu1 firewall-agent[7118]: firewall-agent: error: sync failed: stage=fetch reason=transport status=0 (Timeout was reached) consecutive_failures=1
Dec 07 15:28:29 Ubuntu1 firewall-agent[7118]: firewall-agent: error: sync failed: stage=fetch reason=transport status=0 (Timeout was reached) consecutive_failures=2
$ sudo dmesg | grep 'ruleset installed' | tail -2; sleep 10; sudo dmesg | grep 'ruleset installed' | tail -1
[ 2688.279975] firewall_module: ruleset installed: generation 74, 3 ip, 0 port
[ 2698.315892] firewall_module: ruleset installed: generation 75, 3 ip, 0 port
[ 2698.315892] firewall_module: ruleset installed: generation 75, 3 ip, 0 port
$ ping -c3 8.8.8.8
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 0 received, 100% packet loss, time 2085ms

PS> docker compose --env-file .env.dev -f docker-compose.dev.yml start backend
[+] start 1/1
 ✔ Container firewall-noammazouz-dev-backend-1 Started                                                              0.3s
PS> do { Start-Sleep 2; try { $ok = (Invoke-RestMethod http://localhost:3000/health).status } catch { $ok = $null } } until ($ok -eq 'ok'); "node healthy"
node healthy
PS> Send-Fw Patch '/rules/status' '{"ids":[30487],"active":false}'
{"status":"accepted","operation_id":"940878ed-402b-483b-9566-9a6351074738"}

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ sudo journalctl -u firewall-agent -n 5 --no-pager
Dec 07 15:30:19 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync recovered after 9 failed poll(s)
Dec 07 15:30:19 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=2 skipped_inactive=1 skipped_domain=0 skipped_whitelist=0
Dec 07 15:30:29 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=2 skipped_inactive=1 skipped_domain=0 skipped_whitelist=0
Dec 07 15:30:39 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=2 skipped_inactive=1 skipped_domain=0 skipped_whitelist=0
Dec 07 15:30:49 Ubuntu1 firewall-agent[7118]: firewall-agent: info: sync ok: sent=2 skipped_inactive=1 skipped_domain=0 skipped_whitelist=0
$ sudo dmesg | grep 'ruleset installed' | tail -2
[ 2858.544693] firewall_module: ruleset installed: generation 78, 2 ip, 0 port
[ 2868.563308] firewall_module: ruleset installed: generation 79, 2 ip, 0 port
$ ping -c3 8.8.8.8
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.
64 bytes from 8.8.8.8: icmp_seq=1 ttl=255 time=16.9 ms
64 bytes from 8.8.8.8: icmp_seq=2 ttl=255 time=18.2 ms
64 bytes from 8.8.8.8: icmp_seq=3 ttl=255 time=13.7 ms

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2003ms
rtt min/avg/max/mdev = 13.737/16.265/18.202/1.870 ms

Judged: pass. While down: failures reported, generation frozen at 75 (3 ip), 8.8.8.8 still dropped.
Docker keeps port 3000 bound with the container stopped, so failures are timeouts, not refusals.
Back up: recovered after 9 failed polls with no manual step; the change made during recovery
(deactivate) was applied (2 ip, 8.8.8.8 passes).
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
PS> Send-Fw Patch '/rules/status' '{"ids":[30487],"active":true}'
{"status":"accepted","operation_id":"b329dec1-4190-4e18-9c08-b118072f821f"}

(VM: sudo systemctl reboot -i, then after logging in:)
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ uptime -s
2026-12-07 15:32:46
$ lsmod | grep firewall_module
firewall_module        20480  0
$ systemctl is-active firewall-agent
active
$ sudo journalctl -b -u firewall-agent -o short-monotonic --no-pager | head -4
[   23.349370] Ubuntu1 systemd[1]: Started firewall-agent.service - Firewall agent - syncs the Node.js rules API into firewall_module.
[   23.686515] Ubuntu1 firewall-agent[1911]: firewall-agent: info: started: poll_interval=10s
[   23.726975] Ubuntu1 firewall-agent[1911]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
[   33.746568] Ubuntu1 firewall-agent[1911]: firewall-agent: info: sync ok: sent=3 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
$ sudo dmesg | grep -E 'firewall_module: (loaded|ruleset installed)' | head -2
[    9.439558] firewall_module: loaded
[   23.792307] firewall_module: ruleset installed: generation 1, 3 ip, 0 port
$ ping -c3 8.8.8.8
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 0 received, 100% packet loss, time 2028ms

$ ping -c3 8.8.4.4
PING 8.8.4.4 (8.8.4.4) 56(84) bytes of data.
64 bytes from 8.8.4.4: icmp_seq=1 ttl=255 time=18.3 ms
64 bytes from 8.8.4.4: icmp_seq=2 ttl=255 time=14.7 ms
64 bytes from 8.8.4.4: icmp_seq=3 ttl=255 time=16.6 ms

--- 8.8.4.4 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2018ms
rtt min/avg/max/mdev = 14.734/16.555/18.291/1.453 ms

Judged: pass. New boot at 15:32:46, after the last pre-reboot journal line (15:30:49); monotonic
times are since that boot. Module loaded at 9.4 s, agent started 23.3 s, first sync 23.7 s,
generation 1 with 3 ip at 23.8 s; fail-open window ~14 s (documented). No manual step.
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
PS> $ids = @((Invoke-RestMethod "$API/rules" -Headers $Hd).ips.blacklist + (Invoke-RestMethod "$API/rules" -Headers $Hd).ports.blacklist | Where-Object active | ForEach-Object id); "ids: $($ids -join ',')"
ids: 467,469,30487
PS> Send-Fw Patch '/rules/status' "{`"ids`":[$($ids -join ',')],`"active`":false}"
{"status":"accepted","operation_id":"0cac78e1-7c72-4eb0-b3e4-b94bf29561bf"}
PS> psql-q "select id,type,mode,value,active from rules where user_id=1 and type in ('ip','port') and mode='blacklist';"
  id   | type |   mode    |    value     | active
-------+------+-----------+--------------+--------
   467 | ip   | blacklist | 203.0.113.24 | f
   469 | ip   | blacklist | 203.0.113.45 | f
 30487 | ip   | blacklist | 8.8.8.8      | f
(3 rows)

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ sudo journalctl -u firewall-agent -n 2 --no-pager
Dec 07 15:36:40 Ubuntu1 firewall-agent[1911]: firewall-agent: info: sync ok: sent=0 skipped_inactive=3 skipped_domain=0 skipped_whitelist=0
Dec 07 15:36:50 Ubuntu1 firewall-agent[1911]: firewall-agent: info: sync ok: sent=0 skipped_inactive=3 skipped_domain=0 skipped_whitelist=0
$ sudo dmesg | grep 'ruleset installed' | tail -1
[  244.640200] firewall_module: ruleset installed: generation 23, 0 ip, 0 port
$ ping -c3 8.8.8.8
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.
64 bytes from 8.8.8.8: icmp_seq=1 ttl=255 time=13.9 ms
64 bytes from 8.8.8.8: icmp_seq=2 ttl=255 time=16.5 ms
64 bytes from 8.8.8.8: icmp_seq=3 ttl=255 time=17.2 ms

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2009ms
rtt min/avg/max/mdev = 13.911/15.857/17.202/1.409 ms

Judged: pass - a valid empty response is a successful sync (sent=0) and clears the kernel on purpose.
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
(Before the run, the Node rate-limit counter - 100 requests / 15 min per client address, shared
with the agent's polls - was reset by restarting the container:)
PS> docker compose --env-file .env.dev -f docker-compose.dev.yml restart backend
[+] restart 0/1
 - Container firewall-noammazouz-dev-backend-1 Restarting                                                           0.9s
PS> do { Start-Sleep 2; try { $ok = (Invoke-RestMethod http://localhost:3000/health).status } catch { $ok = $null } } until ($ok -eq 'ok'); "node healthy"
node healthy

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ sudo journalctl -u firewall-agent -n 1 --no-pager
Dec 07 15:38:50 Ubuntu1 firewall-agent[1911]: firewall-agent: info: sync ok: sent=0 skipped_inactive=3 skipped_domain=0 skipped_whitelist=0
$ time python3 tests/system_test.py; echo "exit $?"
PASS P0 preflight
PASS P1 create ip blacklist rule
PASS P2 ip rule enforced
PASS P3 port rule enforced
PASS P4 deactivate ip rule
PASS P5 cleanup

real	0m41.665s
user	0m0.215s
sys	0m0.123s
exit 0

PS> (Invoke-WebRequest "$API/rules" -Headers $Hd -UseBasicParsing).Content | Select-String -Pattern '1\.1\.1\.1|5555'; "check done"
check done

Judged: pass - all six steps, exit 0, no test rule left.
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
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ sudo systemctl kill --signal=SIGSTOP firewall-agent
$ systemctl is-active firewall-agent
active
$ python3 tests/system_test.py; echo "exit $?"
PASS P0 preflight
PASS P1 create ip blacklist rule
FAIL P2 ip rule enforced: 1.1.1.1 still reachable after 20.0s (never enforced)
cleanup: DELETE ids [30490] accepted
exit 1
$ sudo systemctl kill --signal=SIGCONT firewall-agent
$ sleep 12; sudo journalctl -u firewall-agent -n 2 --no-pager
Dec 07 15:41:27 Ubuntu1 firewall-agent[1911]: firewall-agent: info: sync ok: sent=0 skipped_inactive=3 skipped_domain=0 skipped_whitelist=0
Dec 07 15:41:37 Ubuntu1 firewall-agent[1911]: firewall-agent: info: sync ok: sent=0 skipped_inactive=3 skipped_domain=0 skipped_whitelist=0

PS> (Invoke-WebRequest "$API/rules" -Headers $Hd -UseBasicParsing).Content | Select-String -Pattern '1\.1\.1\.1|5555'; "check done"
check done

Judged: pass - the SIGSTOP form (the user's choice, 2026-12-07, resolving the V9/P0 spec conflict).
The rule reached PostgreSQL (P1) but was never enforced, the test failed at P2, the finally
cleanup deleted only this run's id, exit 1; the agent resumed by itself after SIGCONT.
```

---

## 9. Why — the brief's three questions

Answered in `README.md` § "Why", with file:line citations; walked through once more with the
reviewer at the end of the VM phase.

Output (captured at review):

```
Walked through with the user at the end of the VM phase (2026-12-07), against README "Why":
- PostgreSQL is authoritative: the only durable, shared copy. Section 5 shows the kernel copy is a
  cache: after the reboot the module started empty (generation 1 only after the first poll) and the
  agent rebuilt it from the API. Sections 3-4: whatever the database says, the next poll makes the
  kernel match - never the other way round.
- The agent talks to Node.js, not the database: Node owns the read contract and the X-User-Id
  boundary; the firewall host holds a URL and a user id, no DB credentials; Python stays the single
  writer (every write above went POST/PATCH -> RabbitMQ -> Python), Node the single reader.
- Generic Netlink is only the user-space-to-kernel boundary: the kernel cannot do HTTP/TLS/JSON
  and the packet path cannot block; only a typed, bounded, policy-checked message crosses
  (kernel/firewall_protocol.h:39-69, firewall_module.c:286-297), and only from a CAP_NET_ADMIN
  sender (GENL_ADMIN_PERM, :470). Section 4: with Node down nothing crossed, and nothing changed.
```

---

## 10. Close-out re-verification (protocol 2, direction)

**Proves:** after the Stage 1-12 close-out (rule `direction`, protocol `2`, three IP sets, a second hook
at `LOCAL_OUT`, the initramfs refresh in `deploy/`), what is **installed** is what the code says, and
Task 8's eight steps plus the direction checks still hold. §0–§9 above are the Stage 12 record and stay
as they were; this section re-runs them against module `2.0.0`, agent `2.0.0`, protocol `2`.

Written in advance, with the commands and the expected results, **before** the run. Every `Output
(<date>):` block below is empty on purpose: the reviewer fills it verbatim from `ralph/REVIEW.md` §6
**M17**, with the user, and judges each block in 10.12. Nothing here was run by the loop (ruling 20).

**Conventions** (unchanged from the top of this file): VM commands run from the repo root
(`cd /media/sf_kernel-Noammazouz`); a manual agent run passes its environment with `sudo env …`, never
`sudo -E`; the reboot is `sudo systemctl reboot -i`; the VM has no `git` and no `curl` CLI, so app
writes are made **from Windows** with `curl.exe` (the `$API` / `@H` helpers of the top of this file),
and downloads in the VM use `wget`.

**Reserved addresses and ports.** `8.8.8.8` (Task 8 rule, `any`), `8.8.4.4` and port `5556` (controls,
on no list), `1.1.1.1` (direction steps in 10.10, and the system test's P1), `1.0.0.1` and port `5555`
(system test). `tests/system_test.py` refuses to start if its reserved values already exist, so delete
the 10.10 rule before 10.11.

**Run order.** 10.0 → 10.7 as numbered, then **10.9 (the reboot, Task 8 step 7) before 10.8 (step 8)**,
the order Stage 12 used: step 8 empties the ruleset, and the reboot check needs a rule to enforce.
Then 10.10, 10.11, 10.12.

**Mapping to Task 8.** 10.3 = step 1 (§1) · 10.4 = steps 2–3 (§2) · 10.5 = step 4 (§3) ·
10.6 = steps 5–6 (§4) · 10.9 = step 7 (§5) · 10.8 = step 8 (§6). 10.10 and 10.11 are new
(direction; Task 9 with P3a–P3c).

**What changed in what you will see (compare with §2–§6 above):**

| Was (§0–§8) | Is now |
|---|---|
| `ruleset installed: generation <g>, <n> ip, <m> port` | `ruleset installed: generation <g>, <n> ip (<a> any, <s> src, <d> dst), <m> port` — `n = a + s + d` |
| `firewall-agent 1.0.0 (protocol 1)`, module `1.0.0` | `firewall-agent 2.0.0 (protocol 2)`, module `2.0.0` |
| one hook, `PRE_ROUTING`; `ping` to a blocked address times out because the **reply** is dropped | two hooks (`PRE_ROUTING`, `LOCAL_OUT`); an `any` or `dst` rule drops the **outgoing** packet, so the send fails with EPERM — but this VM's `ping` (iputils 20250605) prints no such text and just waits, so it still shows `100% packet loss`; read EPERM from `udp1` below |
| `dropped <src> -> <dst> (ip rule)` | `dropped <src> -> <dst> (ip rule: any\|src\|dst)` — the set that matched |
| boot loaded whatever module the last initramfs build held | `install.sh` step 7 / `uninstall.sh` step 6 regenerate the initramfs; the loaded module equals the build |

**`udp1`** — define once per shell in the VM (the same helper as `ralph/REVIEW.md` M12). It prints
`sendto: [Errno 1] Operation not permitted` when the packet is dropped at `LOCAL_OUT` (EPERM, **Python's**
message from `sendto`, not ping's) and `sendto ok` when the send was allowed:

```bash
udp1() { python3 -c "
import socket,sys
s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
try: s.sendto(b'x',(sys.argv[1],9)); print('sendto ok')
except OSError as e: print('sendto:',e)" "$1"; }
```

**Kernel build warning filter** (§0's, extended): `2>&1 | grep -E 'warning:|error:|Error' | grep -vE 'Clock skew|in the future|compiler differs'`.

---

### 10.0 Uninstall first (the module changed)

**Proves:** a clean slate before the new module goes in: `install.sh` never reloads a newer `.ko` over a
loaded one, so the old one must be removed (§0's note), and `uninstall.sh` now also refreshes the
initramfs.

> **Take a VM snapshot now** (H3): 10.2 loads a module and 10.9 reboots.

**Commands (VM):**

```bash
sudo sh deploy/uninstall.sh
systemctl is-active firewall-agent; lsmod | grep firewall_module; ls /etc/firewall-agent.conf
```

**Expected:** the steps `==> 1.` … `==> 6.` (the last one `initramfs: update-initramfs -u -k …`), then
`kept /etc/firewall-agent.conf (operator data) …` and `==> done`; `is-active` prints `inactive` (or
`unknown`), `lsmod` prints nothing, the conf file is still listed.

Output (2026-12-21):

```text
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ cd /media/sf_kernel-Noammazouz
sudo sh deploy/uninstall.sh
systemctl is-active firewall-agent; lsmod | grep firewall_module; ls /etc/firewall-agent.conf
==> 1. stop and disable firewall-agent.service, remove the unit
Removed '/etc/systemd/system/multi-user.target.wants/firewall-agent.service'.
==> 2. remove /usr/local/sbin/firewall-agent and /usr/local/share/doc/firewall-agent/README.md
make: Entering directory '/media/sf_kernel-Noammazouz/firewall-agent'
rm -f /usr/local/sbin/firewall-agent
make: Leaving directory '/media/sf_kernel-Noammazouz/firewall-agent'
==> 3. remove /etc/modules-load.d/firewall.conf
==> 4. unload firewall_module
==> 5. remove the module from /lib/modules/7.0.0-30-generic/extra, depmod
make: Entering directory '/media/sf_kernel-Noammazouz/kernel'
rm -f /lib/modules/7.0.0-30-generic/extra/firewall_module.ko
depmod -a 7.0.0-30-generic
make: Leaving directory '/media/sf_kernel-Noammazouz/kernel'
==> 6. initramfs: update-initramfs -u -k 7.0.0-30-generic (drop the boot-time copy)
update-initramfs: Generating /boot/initrd.img-7.0.0-30-generic
kept /etc/firewall-agent.conf (operator data) - remove it by hand if no longer needed
==> done
inactive
/etc/firewall-agent.conf
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

Judged: pass. uninstall steps 1-6 (6 = initramfs regenerated), conf kept, service inactive, module unloaded.
```

### 10.1 Build and unit tests at the new versions

**Proves:** the sources at HEAD build warning-free and the unit tests pass.

**Commands (VM):**

```bash
make -C kernel -B W=1 2>&1 | grep -E 'warning:|error:|Error' | grep -vE 'Clock skew|in the future|compiler differs'; echo "kernel build done"
make -C firewall-agent -B && make -C firewall-agent -B test 2>&1 | tail -5
```

**Expected:** nothing before `kernel build done` (0 warnings from our files); the agent builds under
`-Werror`; the last lines of `make test` end with `0 failure(s)`.

Output (2026-12-21):

```text
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ make -C kernel -B W=1 2>&1 | grep -E 'warning:|error:|Error' | grep -vE 'Clock skew|in the future|compiler differs'; echo "kernel build done"
make -C firewall-agent -B && make -C firewall-agent -B test 2>&1 | tail -5
kernel build done
make: Entering directory '/media/sf_kernel-Noammazouz/firewall-agent'
mkdir -p build
cc -I/usr/include/x86_64-linux-gnu -isystem /usr/include/mit-krb5 -isystem /usr/include/mit-krb5 -I/usr/include/p11-kit-1 -I/usr/include/cjson -I/usr/include/libnl3 -I../kernel -Isrc -std=c11 -O2 -g -Wall -Wextra -Werror -Wformat=2 -Wconversion -Wshadow -Wstrict-prototypes -Wmissing-prototypes -D_POSIX_C_SOURCE=200809L src/main.c src/rules.c src/netlink.c src/config.c src/http.c src/sync.c src/agent.c src/log.c -o build/firewall-agent -lcurl -lcjson -lnl-genl-3 -lnl-3
make: Leaving directory '/media/sf_kernel-Noammazouz/firewall-agent'
RUN  test_a7_valid_empty_applied
RUN  test_a8_long_sequence
RUN  test_a9_many_fetch_failures
0 failure(s)
make: Leaving directory '/media/sf_kernel-Noammazouz/firewall-agent'
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

Judged: pass. Nothing before "kernel build done" (0 warnings from our files); agent -Werror build; 0 failure(s).
```

### 10.2 Install and the installed versions

**Proves:** `install.sh` puts both binaries in place **together** (one breaking protocol change), the
boot-time copy of the module is refreshed (step 7), and what is loaded is what was built.

**Commands (VM):**

```bash
sudo sh deploy/install.sh
/usr/local/sbin/firewall-agent --version
modinfo -F version /lib/modules/$(uname -r)/extra/firewall_module.ko
cat /sys/module/firewall_module/srcversion; modinfo -F srcversion kernel/firewall_module.ko
systemctl is-active firewall-agent
sleep 15; sudo dmesg | grep 'ruleset installed' | tail -1
```

**Expected:** the install prints `==> 1.` … `==> 7.` (step 7 is the initramfs: `update-initramfs -u -k
7.0.0-30-generic`) and `==> done`; `firewall-agent 2.0.0 (protocol 2)`; module version `2.0.0`; the two
`srcversion` values are **identical**; `active`; a line of the form `ruleset installed: generation <g>,
N ip (A any, S src, D dst), P port` with `N = A + S + D` (three counts, the new format).

Output (2026-12-21):

```text
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ sudo sh deploy/install.sh
/usr/local/sbin/firewall-agent --version
modinfo -F version /lib/modules/$(uname -r)/extra/firewall_module.ko
cat /sys/module/firewall_module/srcversion; modinfo -F srcversion kernel/firewall_module.ko
systemctl is-active firewall-agent
sleep 15; sudo dmesg | grep 'ruleset installed' | tail -1
==> 1. checking build outputs
==> 2. kernel module -> /lib/modules/7.0.0-30-generic/extra, depmod, modprobe
make: Entering directory '/media/sf_kernel-Noammazouz/kernel'
mkdir -p /lib/modules/7.0.0-30-generic/extra
install -m 0644 firewall_module.ko /lib/modules/7.0.0-30-generic/extra/
depmod -a 7.0.0-30-generic
make: Leaving directory '/media/sf_kernel-Noammazouz/kernel'
==> 3. boot-time load: /etc/modules-load.d/firewall.conf
==> 4. agent -> /usr/local/sbin/firewall-agent, README -> /usr/local/share/doc/firewall-agent/README.md
make: Entering directory '/media/sf_kernel-Noammazouz/firewall-agent'
install -D -m 0755 build/firewall-agent /usr/local/sbin/firewall-agent
make: Leaving directory '/media/sf_kernel-Noammazouz/firewall-agent'
==> 5. configuration: /etc/firewall-agent.conf
kept existing /etc/firewall-agent.conf
==> 6. systemd unit: /etc/systemd/system/firewall-agent.service
Created symlink '/etc/systemd/system/multi-user.target.wants/firewall-agent.service' → '/etc/systemd/system/firewall-agent.service'.
● firewall-agent.service - Firewall agent - syncs the Node.js rules API into firewall_module
     Loaded: loaded (/etc/systemd/system/firewall-agent.service; enabled; preset: enabled)
     Active: active (running) since Mon 2026-12-21 13:47:58 UTC; 30ms ago
 Invocation: b1aab44864d3422ab5e4d21c59b17d8d
       Docs: file:///usr/local/share/doc/firewall-agent/README.md
   Main PID: 10094 ((firewall-agen))
      Tasks: 1 (limit: 4023)
     Memory: 1.9M (peak: 1.9M)
        CPU: 16ms
     CGroup: /system.slice/firewall-agent.service
             └─10094 "(firewall-agent)"

Dec 21 13:47:58 Ubuntu1 systemd[1]: Started firewall-agent.service - Firewa…ule.
Hint: Some lines were ellipsized, use -l to show in full.
==> 7. initramfs: update-initramfs -u -k 7.0.0-30-generic (the boot-time copy of the module)
update-initramfs: Generating /boot/initrd.img-7.0.0-30-generic
==> done
firewall-agent 2.0.0 (protocol 2)
2.0.0
8FE7F8F0E0101C6EE515A19
8FE7F8F0E0101C6EE515A19
active
[  987.163785] firewall_module: ruleset installed: generation 5, 0 ip (0 any, 0 src, 0 dst), 0 port
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

Judged: pass. Steps 1-7 + done (7 = initramfs), firewall-agent 2.0.0 (protocol 2), module 2.0.0, loaded srcversion
= build srcversion (8FE7F8F0E0101C6EE515A19), active, three-count ruleset line. 0 ip: user 1 had no active
ip/port blacklist rule yet (10.3 creates 8.8.8.8).
```

### 10.3 Task 8 step 1 — a blacklist rule through the application, present in PostgreSQL

**Proves:** as §1: the rule is written by the application's own flow, not by hand. `8.8.8.8` has no
direction in the request, so the app stores `any`.

**Commands (Windows):** as §1 — the POST (or the PATCH if the rule exists but is inactive) and the
`psql-q` check; then read the direction back through the read API:

```powershell
curl.exe -s -X POST "$API/ips" @H -d '{\"values\":[\"8.8.8.8\"],\"mode\":\"blacklist\"}'
# if the rule already exists but is inactive, activate it instead:
# curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[<id>],\"active\":true}'
psql-q "select id,type,mode,value,active from rules where value='8.8.8.8';"
curl.exe -s "$API/rules" -H "X-User-Id: 1" | Select-String -Pattern '8\.8\.8\.8.{0,120}'
```

**Expected:** as §1 (`202` `{"status":"accepted",…}`; one row `ip | blacklist | 8.8.8.8 | t`), and the
GET shows `"direction":"any"` on the `8.8.8.8` rule.

Output (2026-12-21):

```text
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> $API = "http://localhost:3000/api/firewall"
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> $H   = @("-H", "X-User-Id: 1", "-H", "Content-Type: application/json")
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> function psql-q($sql) { $sql | docker compose --env-file .env.dev -f docker-compose.dev.yml exec -T db sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB' }
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X POST "$API/ips" @H -d '{\"values\":[\"8.8.8.8\"],\"mode\":\"blacklist\"}'
{"status":"accepted","operation_id":"95f0e4f8-ce43-4794-9a19-e8e46aa51678"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> psql-q "select id,type,mode,value,active from rules where value='8.8.8.8';"
 id  | type |   mode    |  value  | active
-----+------+-----------+---------+--------
 195 | ip   | blacklist | 8.8.8.8 | t
(1 row)

PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s "$API/rules" -H "X-User-Id: 1" | Select-String -Pattern '8\.8\.8\.8.{0,120}'

{"ips":{"blacklist":[{"id":195,"userId":1,"type":"ip","mode":"blacklist","direction":"any","value":"8.8.8.8","active":t
rue,"expiresAt":null}],"whitelist":[]},"domains":{"blacklist":[],"whitelist":[]},"ports":{"blacklist":[],"whitelist":[]
}}


PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>

Judged: pass. 8.8.8.8 created through the app (id 195), active in PostgreSQL, read API returns "direction":"any".
```

### 10.4 Task 8 steps 2–3 — the agent fetches, the kernel receives, matching traffic is dropped

**Proves:** as §2, with the new log format; `8.8.8.8` (`any`) is dropped, the control `8.8.4.4` passes.

**Commands (VM):**

```bash
lsmod | grep firewall_module
systemctl is-active firewall-agent
journalctl -u firewall-agent -n 5 --no-pager
sudo dmesg | grep 'ruleset installed' | tail -1
ping -c3 8.8.8.8
ping -c3 8.8.4.4
sudo dmesg | grep dropped | tail -2
```

**Expected:** module listed; `active`; `sync ok: sent=<n> …` lines; `ruleset installed: generation <g>,
<n> ip (<a> any, <s> src, <d> dst), <m> port` with the `8.8.8.8` rule counted under `any`; `8.8.8.8`
100% packet loss, `8.8.4.4` 0% loss; a `dropped <vm-ip> -> 8.8.8.8 (ip rule: any)` line (dropped at
`LOCAL_OUT`; before the second hook it was the reply at `PRE_ROUTING`).

Output (2026-12-21):

```text
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ lsmod | grep firewall_module
systemctl is-active firewall-agent
journalctl -u firewall-agent -n 5 --no-pager
sudo dmesg | grep 'ruleset installed' | tail -1
ping -c3 8.8.8.8
ping -c3 8.8.4.4
sudo dmesg | grep dropped | tail -2
firewall_module        20480  0
active
Hint: You are currently not seeing messages from other users and the system.
      Users in groups 'adm', 'systemd-journal' can see all messages.
      Pass -q to turn off this notice.
-- No entries --
[ 1127.593496] firewall_module: ruleset installed: generation 19, 1 ip (1 any, 0 src, 0 dst), 0 port
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 0 received, 100% packet loss, time 2077ms

PING 8.8.4.4 (8.8.4.4) 56(84) bytes of data.
64 bytes from 8.8.4.4: icmp_seq=1 ttl=255 time=19.8 ms
64 bytes from 8.8.4.4: icmp_seq=2 ttl=255 time=16.0 ms
64 bytes from 8.8.4.4: icmp_seq=3 ttl=255 time=15.8 ms

--- 8.8.4.4 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2028ms
rtt min/avg/max/mdev = 15.757/17.157/19.751/1.835 ms
[ 1133.206013] firewall_module: dropped 10.0.2.15 -> 8.8.8.8 (ip rule: any)
[ 1134.237997] firewall_module: dropped 10.0.2.15 -> 8.8.8.8 (ip rule: any)
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ sudo journalctl -u firewall-agent -n 5 --no-pager
Dec 21 13:52:31 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=1 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 21 13:52:41 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=1 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 21 13:52:51 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=1 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 21 13:53:01 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=1 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 21 13:53:11 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=1 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

Judged: pass. Generation 19 counts 8.8.8.8 under any; 8.8.8.8 100% loss / 8.8.4.4 0%; dropped at LOCAL_OUT
(10.0.2.15 -> 8.8.8.8, ip rule: any). The journalctl line as written in 10.4 printed "-- No entries --" (vboxuser
is not in adm / systemd-journal); re-run with sudo: sync ok sent=1. Review note L5: §10's journalctl lines need sudo.
```

### 10.5 Task 8 step 4 — deactivate through the application; filtering changes within one interval

**Proves:** as §3: a rule change takes effect without reloading the module — same instance, higher
generation.

**Commands (Windows, then VM immediately):** as §3.

```powershell
curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[<id of 8.8.8.8>],\"active\":false}'
```

```bash
start=$(date +%s); until ping -c1 -W1 8.8.8.8 >/dev/null; do sleep 1; done; echo "passes after $(( $(date +%s) - start )) s"
sudo dmesg | grep -c 'firewall_module: loaded'
sudo dmesg | grep 'ruleset installed' | tail -2
```

**Expected:** passes after ≤ `POLL_INTERVAL_SECONDS` + a few seconds; the `loaded` count has not grown
since 10.2 (no reload); the generation rose without a reset, and the last line has one `any` fewer.

Output (2026-12-21):

```text
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[195],\"active\":false}'
{"status":"accepted","operation_id":"bed5e75d-a9e2-45d6-8afc-901296235650"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ start=$(date +%s); until ping -c1 -W1 8.8.8.8 >/dev/null; do sleep 1; done; echo "passes after $(( $(date +%s) - start )) s"
sudo dmesg | grep -c 'firewall_module: loaded'
sudo dmesg | grep 'ruleset installed' | tail -2
passes after 0 s
2
[ 1297.979133] firewall_module: ruleset installed: generation 36, 0 ip (0 any, 0 src, 0 dst), 0 port
[ 1307.995188] firewall_module: ruleset installed: generation 37, 0 ip (0 any, 0 src, 0 dst), 0 port
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

Judged: pass. 8.8.8.8 passes (0 s: the VM loop started after the next sync had applied the change - within one
interval); loaded count 2, unchanged since 10.2 (no reload); generation rose 19 -> 37, 0 ip.
```

### 10.6 Task 8 steps 5–6 — Node.js down: failures reported, last rules kept; back up: recovery

**Proves:** as §4: an API outage never clears or replaces the kernel rules (rulings 5, 9), and the agent
recovers by itself.

**Commands:** exactly §4's four blocks (Windows: re-activate `8.8.8.8`, wait one interval, stop
`backend`; VM after two intervals; Windows: start `backend`, deactivate `8.8.8.8`; VM after one
interval). The only change is the log format of the `dmesg` line.

**Expected:** while down: `sync failed: stage=fetch reason=… consecutive_failures=<n>` lines, `8.8.8.8`
still 100% loss, **no new** `ruleset installed` line (generation frozen); after the start: `sync
recovered after <n> failed poll(s)`, `sync ok`, and `8.8.8.8` passes (the change made while recovering
is applied).

Output (2026-12-21):

```text
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[195],\"active\":true}'
{"status":"accepted","operation_id":"74e56233-1f34-4976-a53c-72ebbede2d71"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> Start-Sleep 15
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> docker compose --env-file .env.dev -f docker-compose.dev.yml stop backend
[+] stop 1/1
 ✔ Container firewall-noammazouz-dev-backend-1 Stopped                                                              1.7s
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ sudo journalctl -u firewall-agent -n 4 --no-pager
ping -c3 8.8.8.8
sudo dmesg | grep 'ruleset installed' | tail -1; sleep 10; sudo dmesg | grep 'ruleset installed' | tail -1
Dec 21 13:54:51 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=1 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 21 13:55:01 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=1 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 21 13:55:16 Ubuntu1 firewall-agent[10094]: firewall-agent: error: sync failed: stage=fetch reason=transport status=0 (Timeout was reached) consecutive_failures=1
Dec 21 13:55:31 Ubuntu1 firewall-agent[10094]: firewall-agent: error: sync failed: stage=fetch reason=transport status=0 (Timeout was reached) consecutive_failures=2
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 0 received, 100% packet loss, time 2038ms

[ 1368.167351] firewall_module: ruleset installed: generation 43, 1 ip (1 any, 0 src, 0 dst), 0 port
[ 1368.167351] firewall_module: ruleset installed: generation 43, 1 ip (1 any, 0 src, 0 dst), 0 port
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> docker compose --env-file .env.dev -f docker-compose.dev.yml start backend
[+] start 4/4
 ✔ Container firewall-noammazouz-dev-db-1      Healthy                                                              0.0s
 ✔ Container firewall-noammazouz-dev-migrate-1 Exited                                                               2.5s
 ✔ Container firewall-noammazouz-dev-seed-1    Exited                                                               5.8s
 ✔ Container firewall-noammazouz-dev-backend-1 Started                                                              0.4s
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> do { Start-Sleep 2; try { $ok = (Invoke-RestMethod http://localhost:3000/health).status } catch { $ok = $null } } until ($ok -eq 'ok'); "node healthy"
node healthy
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[195],\"active\":false}'
{"status":"accepted","operation_id":"d3a5d2f6-e5b9-4e95-bd0a-4e410b72bd2c"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ sudo journalctl -u firewall-agent -n 5 --no-pager
sudo dmesg | grep 'ruleset installed' | tail -1
ping -c3 8.8.8.8
Dec 21 13:57:21 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync recovered after 9 failed poll(s)
Dec 21 13:57:21 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=1 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 21 13:57:31 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=1 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
Dec 21 13:57:41 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=0 skipped_inactive=1 skipped_domain=0 skipped_whitelist=0
Dec 21 13:57:51 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=0 skipped_inactive=1 skipped_domain=0 skipped_whitelist=0
[ 1538.500716] firewall_module: ruleset installed: generation 47, 0 ip (0 any, 0 src, 0 dst), 0 port
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.
64 bytes from 8.8.8.8: icmp_seq=1 ttl=255 time=14.7 ms
64 bytes from 8.8.8.8: icmp_seq=2 ttl=255 time=14.0 ms
64 bytes from 8.8.8.8: icmp_seq=3 ttl=255 time=15.2 ms

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2012ms
rtt min/avg/max/mdev = 14.046/14.649/15.184/0.467 ms
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

Judged: pass. Down: fetch/transport failures 1, 2; generation frozen at 43 (1 ip any); 8.8.8.8 still dropped.
Up: recovered after 9 failed polls, the deactivation made while recovering applied (sent=0 skipped_inactive=1,
generation 47, 0 ip), 8.8.8.8 passes.
```

### 10.7 Re-activate `8.8.8.8` after the outage test

**Proves:** nothing new — it leaves the stack ready for 10.9: `8.8.8.8` active again, Node.js healthy.
(Not a Task 8 step: housekeeping.)

**Commands (Windows):**

```powershell
curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[<id of 8.8.8.8>],\"active\":true}'
do { Start-Sleep 2; try { $ok = (Invoke-RestMethod http://localhost:3000/health).status } catch { $ok = $null } } until ($ok -eq 'ok'); "node healthy"
```

**Commands (VM, after one interval):**

```bash
ping -c3 8.8.8.8; ping -c3 8.8.4.4
```

**Expected:** `node healthy`; `8.8.8.8` 100% loss, `8.8.4.4` 0%.

Output (2026-12-21):

```text
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[195],\"active\":true}'
{"status":"accepted","operation_id":"d83e89ea-a34b-4a31-b711-f25849b4cd01"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> do { Start-Sleep 2; try { $ok = (Invoke-RestMethod http://localhost:3000/health).status } catch { $ok = $null } } until ($ok -eq 'ok'); "node healthy"
node healthy
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ ping -c3 8.8.8.8; ping -c3 8.8.4.4
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 0 received, 100% packet loss, time 2072ms

PING 8.8.4.4 (8.8.4.4) 56(84) bytes of data.
64 bytes from 8.8.4.4: icmp_seq=1 ttl=255 time=16.5 ms
64 bytes from 8.8.4.4: icmp_seq=2 ttl=255 time=17.5 ms
64 bytes from 8.8.4.4: icmp_seq=3 ttl=255 time=19.3 ms

--- 8.8.4.4 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2025ms
rtt min/avg/max/mdev = 16.465/17.781/19.333/1.182 ms
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

Judged: pass. 195 re-activated, node healthy; 8.8.8.8 100% loss, 8.8.4.4 0%.
```

### 10.8 Task 8 step 8 — a valid empty active ruleset clears the kernel on purpose

**Proves:** as §6: an empty but valid response is a real state (`RULE_COUNT = 0`), unlike a failed
request. **Run after 10.9** (see Run order).

**Commands:** exactly §6 (Windows: list and deactivate every ip/port blacklist rule of user 1; VM after one
interval: `journalctl -u firewall-agent -n 2 --no-pager`, `sudo dmesg | grep 'ruleset installed' | tail
-1`, `ping -c3 8.8.8.8`).

**Expected:** `sync ok: sent=0 …`; `ruleset installed: generation <g>, 0 ip (0 any, 0 src, 0 dst), 0
port`; `8.8.8.8` 0% loss. Re-activate the rules you deactivated for the run, if they were active before.

Output (2026-12-21):

```text
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> psql-q "select id,type,mode,value,active from rules where user_id=1 and type in ('ip','port') and mode='blacklist' and active;"
 id  | type |   mode    |  value  | active
-----+------+-----------+---------+--------
 195 | ip   | blacklist | 8.8.8.8 | t
(1 row)

PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[195],\"active\":false}'
{"status":"accepted","operation_id":"b7f85014-a2ee-4015-a212-d9812f8a3f5d"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ sudo journalctl -u firewall-agent -n 2 --no-pager
sudo dmesg | grep 'ruleset installed' | tail -1
ping -c3 8.8.8.8
Dec 21 14:03:32 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=0 skipped_inactive=1 skipped_domain=0 skipped_whitelist=0
Dec 21 14:03:42 Ubuntu1 firewall-agent[10094]: firewall-agent: info: sync ok: sent=0 skipped_inactive=1 skipped_domain=0 skipped_whitelist=0
[ 1889.296357] firewall_module: ruleset installed: generation 82, 0 ip (0 any, 0 src, 0 dst), 0 port
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.
64 bytes from 8.8.8.8: icmp_seq=1 ttl=255 time=18.2 ms
64 bytes from 8.8.8.8: icmp_seq=2 ttl=255 time=15.3 ms
64 bytes from 8.8.8.8: icmp_seq=3 ttl=255 time=13.4 ms

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2006ms
rtt min/avg/max/mdev = 13.383/15.631/18.201/1.979 ms
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

Judged: pass. Run in numbered order, before 10.9 (user's call; 10.9 re-activates 8.8.8.8 itself, so the "Run
order" note is unneeded - review note L6). sync ok sent=0, generation 82 0 ip (0 any, 0 src, 0 dst) 0 port, 8.8.8.8 0%.
```

### 10.9 Task 8 step 7 — reboot: module, service and rules come back unattended

**Proves:** as §5, and that the module the boot loads is **the one just built** — not an older copy
inside a stale initramfs (Q11, spec 16a) — with both hooks registered.

> **Take a VM snapshot now** (H3). **Windows first:** re-activate `8.8.8.8` as in §5.

**Commands (Windows):**

```powershell
curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[<id of 8.8.8.8>],\"active\":true}'
```

**Commands (VM):**

```bash
sudo systemctl reboot -i
# after logging in again, repo root:
uptime -s
lsmod | grep firewall_module
systemctl is-active firewall-agent
journalctl -b -u firewall-agent -o short-monotonic --no-pager | grep -m1 'sync ok'
sudo dmesg | grep -E 'firewall_module: (loaded|ruleset installed)' | head -2
cat /sys/module/firewall_module/srcversion
modinfo -F srcversion kernel/firewall_module.ko
sudo nft list hooks ip | grep -E 'hook (prerouting|output)|firewall_hook_func'
ping -c3 8.8.8.8
ping -c3 8.8.4.4
```

**Expected:** `uptime -s` later than before the reboot; module listed and `active` with no manual step;
the first `sync ok` within seconds of the network; `loaded` then `ruleset installed: generation 1, … ip
(<a> any, <s> src, <d> dst), …`; the two `srcversion` values are **identical** (the loaded module equals
the build); `firewall_hook_func` listed under **both** `hook prerouting` and `hook output`; `8.8.8.8`
100% loss, `8.8.4.4` 0%.

Output (2026-12-21):

```text
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X PATCH "$API/rules/status" @H -d '{\"ids\":[195],\"active\":true}'
{"status":"accepted","operation_id":"2bbea4fc-eaf8-49d9-9015-8f183b240abf"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>

(VM: sudo systemctl reboot -i, then after logging in:)
vboxuser@Ubuntu1:~/Desktop$ cd /media/sf_kernel-Noammazouz
uptime -s
lsmod | grep firewall_module
systemctl is-active firewall-agent
sudo journalctl -b -u firewall-agent -o short-monotonic --no-pager | grep -m1 'sync ok'
sudo dmesg | grep -E 'firewall_module: (loaded|ruleset installed)' | head -2
cat /sys/module/firewall_module/srcversion
modinfo -F srcversion kernel/firewall_module.ko
sudo nft list hooks ip | grep -E 'hook (prerouting|output)|firewall_hook_func'
ping -c3 8.8.8.8
ping -c3 8.8.4.4
2026-12-21 14:06:00
firewall_module        20480  0
active
[sudo: authenticate] Password:           
[   24.183258] Ubuntu1 firewall-agent[1731]: firewall-agent: info: sync ok: sent=1 skipped_inactive=0 skipped_domain=0 skipped_whitelist=0
[    3.945412] firewall_module: loaded
[   24.308137] firewall_module: ruleset installed: generation 1, 1 ip (1 any, 0 src, 0 dst), 0 port
8FE7F8F0E0101C6EE515A19
8FE7F8F0E0101C6EE515A19
	hook prerouting {
		-2147483648 firewall_hook_func [firewall_module]
	hook output {
		-2147483648 firewall_hook_func [firewall_module]
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 0 received, 100% packet loss, time 2058ms

PING 8.8.4.4 (8.8.4.4) 56(84) bytes of data.
64 bytes from 8.8.4.4: icmp_seq=1 ttl=255 time=14.6 ms
64 bytes from 8.8.4.4: icmp_seq=2 ttl=255 time=16.6 ms
64 bytes from 8.8.4.4: icmp_seq=3 ttl=255 time=16.3 ms

--- 8.8.4.4 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2097ms
rtt min/avg/max/mdev = 14.608/15.847/16.642/0.888 ms
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

Judged: pass. New boot (uptime -s 14:06:00, after 10.8's 14:03:42 lines; dmesg clock reset; generation 1 - the
pre-reboot uptime was not pasted). Module loaded at 3.9 s and the agent active with no manual step; first sync ok
at 24.2 s restored 1 ip (1 any); loaded srcversion = build (8FE7F8F0E0101C6EE515A19, Q11); firewall_hook_func
under hook prerouting and hook output; 8.8.8.8 100% loss, 8.8.4.4 0%.
```

### 10.10 Direction — `dst`, `src`, `any` through the application, observed as packets

**Proves:** plan item 1's "Done when": the same address behaves differently per direction, end to end.
Uses `1.1.1.1` (a rule with `dst` stops the VM's own packets at `LOCAL_OUT`; with `src` it only drops
packets arriving **from** it, which a VM that cannot see `1.1.1.1`'s traffic first sends out freely) and
the control `8.8.4.4`. The app has no "change direction": a change is **delete + create**. Define `udp1`
(above) in the VM shell first.

**Commands (Windows → VM, one case at a time; wait one `POLL_INTERVAL_SECONDS` after each Windows
write):**

```powershell
# (a) dst
curl.exe -s -X POST "$API/ips" @H -d '{\"values\":[\"1.1.1.1\"],\"mode\":\"blacklist\",\"direction\":\"dst\"}'
```

```bash
udp1 1.1.1.1; ping -c3 -W2 1.1.1.1; ping -c3 8.8.4.4
sudo dmesg | grep dropped | tail -2
sudo dmesg | grep 'ruleset installed' | tail -1
```

```powershell
# (b) delete it, create again as src  (<id> from: curl.exe -s "$API/rules" -H "X-User-Id: 1")
curl.exe -s -X DELETE "$API/rules" @H -d '{\"ids\":[<id>]}'
curl.exe -s -X POST "$API/ips" @H -d '{\"values\":[\"1.1.1.1\"],\"mode\":\"blacklist\",\"direction\":\"src\"}'
```

```bash
udp1 1.1.1.1; ping -c3 -W2 1.1.1.1; ping -c3 8.8.4.4
sudo dmesg | grep dropped | tail -2
```

```powershell
# (c) delete it, create again without direction (stored as any)
curl.exe -s -X DELETE "$API/rules" @H -d '{\"ids\":[<id>]}'
curl.exe -s -X POST "$API/ips" @H -d '{\"values\":[\"1.1.1.1\"],\"mode\":\"blacklist\"}'
```

```bash
udp1 1.1.1.1; ping -c3 8.8.4.4
sudo dmesg | grep dropped | tail -2
```

```powershell
# (d) clean up — delete the 1.1.1.1 rule
curl.exe -s -X DELETE "$API/rules" @H -d '{\"ids\":[<id>]}'
```

**Expected:**
- (a) `dst`: `udp1 1.1.1.1` → `sendto: [Errno 1] Operation not permitted` (dropped at `LOCAL_OUT`); ping
  100% loss; dmesg `dropped <vm-ip> -> 1.1.1.1 (ip rule: dst)`; the `ruleset installed` line counts
  `1 dst`; `8.8.4.4` answers.
- (b) `src`: `udp1 1.1.1.1` → `sendto ok` (the outgoing packet is not matched); ping still 100% loss (the
  reply, whose **source** is `1.1.1.1`, is dropped at `PRE_ROUTING`); dmesg `dropped 1.1.1.1 -> <vm-ip>
  (ip rule: src)`; `8.8.4.4` answers.
- (c) no direction = `any`: `udp1 1.1.1.1` → `Operation not permitted` again; it is dropped at
  `LOCAL_OUT`, so no reply can be observed; dmesg `dropped <vm-ip> -> 1.1.1.1 (ip rule: any)`; `8.8.4.4`
  answers.
- (d) clean: `1.1.1.1` answers again after one interval.
- In all three cases `8.8.4.4` answers: only the rule explains the difference (the control).

Output (2026-12-21):

```text
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ udp1() { python3 -c "
import socket,sys
s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
try: s.sendto(b'x',(sys.argv[1],9)); print('sendto ok')
except OSError as e: print('sendto:',e)" "$1"; }
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X POST "$API/ips" @H -d '{\"values\":[\"1.1.1.1\"],\"mode\":\"blacklist\",\"direction\":\"dst\"}'
{"status":"accepted","operation_id":"04835c29-20ac-4bed-bc46-43c466a3f9d2"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s "$API/rules" -H "X-User-Id: 1"
{"ips":{"blacklist":[{"id":195,"userId":1,"type":"ip","mode":"blacklist","direction":"any","value":"8.8.8.8","active":true,"expiresAt":null},{"id":196,"userId":1,"type":"ip","mode":"blacklist","direction":"dst","value":"1.1.1.1","active":true,"expiresAt":null}],"whitelist":[]},"domains":{"blacklist":[],"whitelist":[]},"ports":{"blacklist":[],"whitelist":[]}}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ udp1 1.1.1.1; ping -c3 -W2 1.1.1.1; ping -c3 8.8.4.4
sudo dmesg | grep dropped | tail -2
sudo dmesg | grep 'ruleset installed' | tail -1
sendto: [Errno 1] Operation not permitted
PING 1.1.1.1 (1.1.1.1) 56(84) bytes of data.

--- 1.1.1.1 ping statistics ---
3 packets transmitted, 0 received, 100% packet loss, time 2036ms

PING 8.8.4.4 (8.8.4.4) 56(84) bytes of data.
64 bytes from 8.8.4.4: icmp_seq=1 ttl=255 time=20.2 ms
64 bytes from 8.8.4.4: icmp_seq=2 ttl=255 time=17.4 ms
64 bytes from 8.8.4.4: icmp_seq=3 ttl=255 time=17.6 ms

--- 8.8.4.4 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2009ms
rtt min/avg/max/mdev = 17.379/18.416/20.228/1.285 ms
[  237.510850] firewall_module: dropped 10.0.2.15 -> 1.1.1.1 (ip rule: dst)
[  238.534527] firewall_module: dropped 10.0.2.15 -> 1.1.1.1 (ip rule: dst)
[  234.947220] firewall_module: ruleset installed: generation 22, 2 ip (1 any, 0 src, 1 dst), 0 port
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X DELETE "$API/rules" @H -d '{\"ids\":[196]}'
{"status":"accepted","operation_id":"0eadc138-99b9-46c3-bdca-55299f6d59cd"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X POST "$API/ips" @H -d '{\"values\":[\"1.1.1.1\"],\"mode\":\"blacklist\",\"direction\":\"src\"}'
{"status":"accepted","operation_id":"b5a70add-1ec2-4b47-9a17-0440931cc452"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s "$API/rules" -H "X-User-Id: 1"
{"ips":{"blacklist":[{"id":195,"userId":1,"type":"ip","mode":"blacklist","direction":"any","value":"8.8.8.8","active":true,"expiresAt":null},{"id":197,"userId":1,"type":"ip","mode":"blacklist","direction":"src","value":"1.1.1.1","active":true,"expiresAt":null}],"whitelist":[]},"domains":{"blacklist":[],"whitelist":[]},"ports":{"blacklist":[],"whitelist":[]}}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ udp1 1.1.1.1; ping -c3 -W2 1.1.1.1; ping -c3 8.8.4.4
sudo dmesg | grep dropped | tail -2
sudo dmesg | grep 'ruleset installed' | tail -1
sendto ok
PING 1.1.1.1 (1.1.1.1) 56(84) bytes of data.

--- 1.1.1.1 ping statistics ---
3 packets transmitted, 0 received, 100% packet loss, time 2130ms

PING 8.8.4.4 (8.8.4.4) 56(84) bytes of data.
64 bytes from 8.8.4.4: icmp_seq=1 ttl=255 time=15.3 ms
64 bytes from 8.8.4.4: icmp_seq=2 ttl=255 time=16.2 ms
64 bytes from 8.8.4.4: icmp_seq=3 ttl=255 time=15.5 ms

--- 8.8.4.4 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2013ms
rtt min/avg/max/mdev = 15.272/15.648/16.218/0.409 ms
[  315.476883] firewall_module: dropped 1.1.1.1 -> 10.0.2.15 (ip rule: src)
[  316.501656] firewall_module: dropped 1.1.1.1 -> 10.0.2.15 (ip rule: src)
[  315.267145] firewall_module: ruleset installed: generation 30, 2 ip (1 any, 1 src, 0 dst), 0 port
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X DELETE "$API/rules" @H -d '{\"ids\":[197]}'
{"status":"accepted","operation_id":"fec5d85b-2e11-4d77-974a-7646b7ecff39"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X POST "$API/ips" @H -d '{\"values\":[\"1.1.1.1\"],\"mode\":\"blacklist\"}'
{"status":"accepted","operation_id":"838514d7-329f-4f42-9786-6cefa1f577ad"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s "$API/rules" -H "X-User-Id: 1"
{"ips":{"blacklist":[{"id":195,"userId":1,"type":"ip","mode":"blacklist","direction":"any","value":"8.8.8.8","active":true,"expiresAt":null},{"id":198,"userId":1,"type":"ip","mode":"blacklist","direction":"any","value":"1.1.1.1","active":true,"expiresAt":null}],"whitelist":[]},"domains":{"blacklist":[],"whitelist":[]},"ports":{"blacklist":[],"whitelist":[]}}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ udp1 1.1.1.1; ping -c3 8.8.4.4
sudo dmesg | grep dropped | tail -2
sudo dmesg | grep 'ruleset installed' | tail -1
sendto: [Errno 1] Operation not permitted
PING 8.8.4.4 (8.8.4.4) 56(84) bytes of data.
64 bytes from 8.8.4.4: icmp_seq=1 ttl=255 time=15.9 ms
64 bytes from 8.8.4.4: icmp_seq=2 ttl=255 time=15.9 ms
64 bytes from 8.8.4.4: icmp_seq=3 ttl=255 time=44.1 ms

--- 8.8.4.4 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2003ms
rtt min/avg/max/mdev = 15.869/25.307/44.143/13.319 ms
[  316.501656] firewall_module: dropped 1.1.1.1 -> 10.0.2.15 (ip rule: src)
[  404.062593] firewall_module: dropped 10.0.2.15 -> 1.1.1.1 (ip rule: any)
[  405.541165] firewall_module: ruleset installed: generation 39, 2 ip (2 any, 0 src, 0 dst), 0 port

PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s -X DELETE "$API/rules" @H -d '{\"ids\":[198]}'
{"status":"accepted","operation_id":"85f4f56e-2db3-422e-9089-04dd5cf73751"}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s "$API/rules" -H "X-User-Id: 1"
{"ips":{"blacklist":[{"id":195,"userId":1,"type":"ip","mode":"blacklist","direction":"any","value":"8.8.8.8","active":true,"expiresAt":null}],"whitelist":[]},"domains":{"blacklist":[],"whitelist":[]},"ports":{"blacklist":[],"whitelist":[]}}
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>

vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ sudo dmesg | grep 'ruleset installed' | tail -1
udp1 1.1.1.1; ping -c3 -W2 1.1.1.1
[  455.714908] firewall_module: ruleset installed: generation 44, 1 ip (1 any, 0 src, 0 dst), 0 port
sendto ok
PING 1.1.1.1 (1.1.1.1) 56(84) bytes of data.
64 bytes from 1.1.1.1: icmp_seq=1 ttl=255 time=14.5 ms
64 bytes from 1.1.1.1: icmp_seq=2 ttl=255 time=16.3 ms
64 bytes from 1.1.1.1: icmp_seq=3 ttl=255 time=16.0 ms

--- 1.1.1.1 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2006ms
rtt min/avg/max/mdev = 14.538/15.593/16.256/0.754 ms
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

Judged: pass. (a) dst (id 196): sendto EPERM, dropped 10.0.2.15 -> 1.1.1.1 (ip rule: dst), 1 dst counted.
(b) src (id 197): sendto ok, ping 100% loss, dropped 1.1.1.1 -> 10.0.2.15 (ip rule: src), 1 src counted.
(c) no direction -> any (id 198): sendto EPERM, dropped 10.0.2.15 -> 1.1.1.1 (ip rule: any), 2 any counted.
(d) deleted: 1 ip (1 any), 1.1.1.1 answers (the ping in (d) was added by the reviewer - §10 gave no VM command,
review note L4). 8.8.4.4 answered in every case.
```

### 10.11 System test — the whole chain, with P3a–P3c

**Proves:** one automated run: create and enforce an ip rule and a port rule, then a `dst` rule (outgoing
dropped at once) and a `src` rule (reply dropped) on `1.0.0.1`, clean up, deactivate, delete.

**Commands (VM):**

```bash
python3 tests/system_test.py; echo "exit $?"
```

**Commands (Windows, afterwards — cleanup worked):**

```powershell
curl.exe -s "$API/rules" -H "X-User-Id: 1" | Select-String -Pattern '1\.1\.1\.1|1\.0\.0\.1|5555'
```

**Expected:** `PASS P0 preflight`, `PASS P1 create ip blacklist rule`, `PASS P2 ip rule enforced`, `PASS
P3 port rule enforced`, `PASS P3a ip dst rule: outgoing dropped`, `PASS P3b ip src rule: reply dropped`,
`PASS P3c direction cleanup`, `PASS P4 deactivate ip rule`, `PASS P5 cleanup`, `exit 0`; the Windows
check prints nothing. If the run ends at `FAIL P0 preflight` because a reserved value exists, delete it
and re-run (the test never touches rules it did not create).

Output (2026-12-21):

```text
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$ python3 tests/system_test.py; echo "exit $?"
PASS P0 preflight
PASS P1 create ip blacklist rule
PASS P2 ip rule enforced
PASS P3 port rule enforced
PASS P3a ip dst rule: outgoing dropped
PASS P3b ip src rule: reply dropped
PASS P3c direction cleanup
PASS P4 deactivate ip rule
PASS P5 cleanup
exit 0
vboxuser@Ubuntu1:/media/sf_kernel-Noammazouz$

PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz> curl.exe -s "$API/rules" -H "X-User-Id: 1" | Select-String -Pattern '1\.1\.1\.1|1\.0\.0\.1|5555'
PS C:\Users\mazou\OneDrive\desktop\firewall-Noammazouz>

Judged: pass. P0-P5 including P3a-P3c PASS, exit 0; no 1.1.1.1 / 1.0.0.1 / 5555 left in GET /rules.
```

### 10.12 Verdict

Filled in by the reviewer after M17, one row per block; "pass" only if the block's **Expected** held.

| Block | Pass / fail | Note |
|---|---|---|
| 10.0 Uninstall | pass | steps 1-6 (initramfs), conf kept |
| 10.1 Build + unit tests | pass | 0 warnings; 0 failure(s) |
| 10.2 Install + versions + srcversion | pass | 2.0.0 (protocol 2), module 2.0.0, srcversion equal |
| 10.3 Task 8 step 1 | pass | id 195, direction any |
| 10.4 Task 8 steps 2–3 | pass | 1 ip (1 any); dropped at LOCAL_OUT; journalctl needs sudo (L5) |
| 10.5 Task 8 step 4 | pass | no reload, generation 19 -> 37 |
| 10.6 Task 8 steps 5–6 | pass | frozen at 43 while down; recovered after 9 polls |
| 10.7 Re-activation | pass | housekeeping |
| 10.8 Task 8 step 8 | pass | 0 ip (0 any, 0 src, 0 dst); run before 10.9 (L6) |
| 10.9 Task 8 step 7, reboot | pass | unattended; srcversion = build; hook on prerouting + output |
| 10.10 Direction (a)–(d) | pass | dst EPERM / src reply dropped / any EPERM / clean |
| 10.11 System test | pass | P0-P5 incl. P3a-P3c, exit 0 |

**Done when** (plan item 4): `--version` prints `protocol 2`, dmesg shows the three IP counts, and every
block above is judged pass.
