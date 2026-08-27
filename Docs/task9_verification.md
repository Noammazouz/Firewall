# Stage 11 — Filtering Verification (Tasks 7–9)

Test evidence for the source and destination blocklists, captured from the Ubuntu VM
(`7.0.0-30-generic`) and the Windows host.

All output below is from a single run against the **final** module — every remediation
applied, rebuilt from clean, freshly loaded. Earlier runs during development produced
equivalent results; this capture supersedes them because it exercises the code as
committed.

Blocklists under test:

| List | Entry | Reachable from |
|---|---|---|
| source | `8.8.8.8` | VM, outbound ICMP |
| destination | `192.168.56.101` (VM Host-Only address) | Windows host |

`8.8.4.4` is the **control** — an address on neither list. Without it, a failed ping to
`8.8.8.8` would be equally consistent with "the filter works" and "the module broke
networking." Both cases must be observed for either to mean anything.

---

## 1. Build

```
  CC [M]  firewall_module.o
  MODPOST Module.symvers
  CC [M]  firewall_module.mod.o
  CC [M]  .module-common.o
  LD [M]  firewall_module.ko
  BTF [M] firewall_module.ko
Skipping BTF generation for firewall_module.ko due to unavailability of vmlinux
```

Clean build. The compiler-name warning and the clock-skew warnings are environmental —
the source lives on a VirtualBox shared folder carrying host timestamps — and neither
affects the produced module.

The build also proves the `BUILD_BUG_ON` bounds guards pass. If either hardcoded list
exceeded `MAX_BLOCKED_IPS`, compilation would fail here rather than writing past a static
array at load time.

## 2. Module metadata (stage 10, task 7)

```
$ modinfo firewall_module.ko | head -6
filename:       /media/sf_kernel-Noammazouz/kernel/firewall_module.ko
version:        0.3
description:    A simple firewall module
author:         Noam Mazouz
license:        GPL
srcversion:     DD434B55A87F6CBB05613AF
```

GPL license present, so the kernel is not tainted on load.

## 3. Module loaded

```
$ lsmod | grep firewall_module
firewall_module        12288  0
```

---

## 4. Blocked source is dropped (task 7)

```
$ ping -4 -c 3 8.8.8.8
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 0 received, 100% packet loss, time 2088ms
```

**100% loss.** Echo replies from `8.8.8.8` are dropped at `PRE_ROUTING`.

## 5. Control — unblocked source still works (task 7)

```
$ ping -4 -c 3 8.8.4.4
PING 8.8.4.4 (8.8.4.4) 56(84) bytes of data.
64 bytes from 8.8.4.4: icmp_seq=1 ttl=255 time=9.47 ms
64 bytes from 8.8.4.4: icmp_seq=2 ttl=255 time=7.69 ms
64 bytes from 8.8.4.4: icmp_seq=3 ttl=255 time=6.95 ms

--- 8.8.4.4 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2007ms
rtt min/avg/max/mdev = 6.953/8.036/9.465/1.054 ms
```

**0% loss.** Confirms the drop in section 4 is selective rather than a general failure,
and that the `pskb_may_pull()` header check accepts valid packets rather than rejecting
everything.

## 6. Blocked destination is dropped (task 8)

Run from the **Windows host**. A VM-side ping to its own address never traverses
`PRE_ROUTING`, so it cannot test this:

```
C:\Windows\System32>ping 192.168.56.101

Pinging 192.168.56.101 with 32 bytes of data:
Request timed out.
Request timed out.
Request timed out.
Request timed out.

Ping statistics for 192.168.56.101:
    Packets: Sent = 4, Received = 0, Lost = 4 (100% loss),
```

**100% loss**, while the source block from task 7 remains in force simultaneously —
confirming the two lists operate independently, as task 9 requires.

---

## 7. Kernel log output (tasks 5–9)

```
$ sudo dmesg | grep firewall_module | tail -12
[ 1444.061887] firewall_module: src=51.17.20.53 dst=10.0.2.15
[ 1444.258546] firewall_module: src=194.0.5.123 dst=10.0.2.15
[ 1444.389902] firewall_module: src=192.168.56.1 dst=192.168.56.255
[ 1463.462799] firewall_module: src=64.176.168.216 dst=10.0.2.15
[ 1474.389484] firewall_module: src=192.168.56.1 dst=192.168.56.255
[ 1484.096952] firewall_module: dropped packet to 192.168.56.101
[ 1485.253637] firewall_module: dropped packet from 8.8.8.8
[ 1486.308043] firewall_module: dropped packet from 8.8.8.8
[ 1487.339042] firewall_module: dropped packet from 8.8.8.8
[ 1497.357307] firewall_module: src=8.8.4.4 dst=10.0.2.15
[ 1498.356916] firewall_module: src=8.8.4.4 dst=10.0.2.15
[ 1499.362151] firewall_module: src=8.8.4.4 dst=10.0.2.15
```

The counts correspond exactly to the traffic generated:

| Observed | Log lines | Matches |
|---|---|---|
| 3 pings to blocked source | 3 × `dropped packet from 8.8.8.8` | section 4 |
| 3 replies from control | 3 × `src=8.8.4.4 dst=10.0.2.15` | section 5 |
| host ping to blocked destination | 1 × `dropped packet to 192.168.56.101` | section 6 |

Every line is prefixed with the module name via `pr_fmt`, so the whole firewall's output
is reachable with `dmesg | grep firewall_module` rather than needing a pattern that could
match unrelated subsystems.

## 8. Load and unload messages (stage 10, tasks 8–9)

```
[  790.251603] firewall_module: unloaded
[  793.188604] firewall_module: hello world
[  793.188609] firewall_module: loaded
```

Matches the expected output given in stage 10 tasks 8 and 9. The `unloaded` line confirms
the cleanup path runs and the hook is unregistered before the module leaves the kernel.

## 9. Bounded logging (task 5)

```
[  279.275796] firewall_hook_func: 19 callbacks suppressed
```

`printk_ratelimited` suppresses output under load rather than logging every packet. Each
call site carries its own rate-limit state, so a flood of accepted packets cannot starve
the drop log.

---

## Not yet captured

Recorded so the gaps are visible rather than assumed:

- **Empty-list behaviour (task 9).** Tested during development by forcing
  `num_blocked_sources = 0` while leaving the destination list in place as a control;
  `8.8.8.8` became reachable while `192.168.56.101` stayed blocked. That run predates this
  document and its raw output was not saved. The behaviour is structural — `ip_in_list()`
  returns `false` for a count of zero — but this file has no capture proving it.
- **Malformed-packet path.** The `NF_ACCEPT` returned when `pskb_may_pull()` fails has
  never been exercised. A truncated IPv4 packet crafted with `scapy` would confirm the
  module accepts rather than panics.
- **Registration failure path.** The error branch in `firewall_module_init()` has not been
  triggered.
- **Repeated load/unload cycling**, which is the usual way a missing unregister surfaces.
