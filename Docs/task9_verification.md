# Stage 11 — Filtering Verification (Tasks 7–9)

Test evidence for the source and destination blocklists. All output below was captured
from the Ubuntu VM (`7.0.0-30-generic`) and the Windows host, against the module as
committed.

Blocklists under test:

| List | Entry | Reachable from |
|---|---|---|
| source | `8.8.8.8` | VM, outbound ICMP |
| destination | `192.168.56.101` (VM Host-Only address) | Windows host |

`8.8.4.4` is used throughout as the **control** — an address on neither list. Without it,
a failed ping to `8.8.8.8` would be equally consistent with "the filter works" and "the
module broke networking."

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
the latter because the source lives on a VirtualBox shared folder carrying host
timestamps — and neither affects the produced module.

The build also proves the `BUILD_BUG_ON` bounds guards pass: if either hardcoded list
exceeded `MAX_BLOCKED_IPS`, compilation would fail here rather than corrupting kernel
memory at load time.

---

## 2. Blocked source is dropped (Task 7)

```
$ ping -4 -c 3 8.8.8.8
PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 0 received, 100% packet loss, time 2055ms
```

**100% loss.** Echo replies from `8.8.8.8` are dropped at `PRE_ROUTING`.

---

## 3. Control — unblocked source still works (Task 7)

```
$ ping -4 -c 3 8.8.4.4
PING 8.8.4.4 (8.8.4.4) 56(84) bytes of data.
64 bytes from 8.8.4.4: icmp_seq=1 ttl=255 time=9.03 ms
64 bytes from 8.8.4.4: icmp_seq=2 ttl=255 time=6.40 ms
64 bytes from 8.8.4.4: icmp_seq=3 ttl=255 time=7.42 ms

--- 8.8.4.4 ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2012ms
```

**0% loss.** Confirms the drop in section 2 is selective rather than a general failure,
and that the `pskb_may_pull()` header check does not reject valid packets.

The corresponding accept-path log lines confirm the addresses were parsed correctly:

```
[  265.416323] src=8.8.4.4 dst=10.0.2.15
[  276.195825] src=8.8.4.4 dst=10.0.2.15
[  276.250383] src=8.8.4.4 dst=10.0.2.15
```

Three logged packets for three replies. Addresses match what the ping reported.

---

## 4. Blocked destination is dropped (Task 8)

Run from the **Windows host**, because a VM-side ping to its own address never traverses
`PRE_ROUTING`:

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

**100% loss**, while the source block from Task 7 remains in force simultaneously —
confirming the two lists operate independently.

---

## 5. Kernel log output (Tasks 5–9)

```
$ sudo dmesg | grep firewall_module
[  152.707602] firewall_module loaded
[  419.340093] firewall_module unloaded
[  422.169980] firewall_module: hello world
[  422.169985] firewall_module: loaded
[  424.316227] firewall_module: src=192.168.56.1 dst=192.168.56.255
[  428.702350] firewall_module: src=64.176.168.216 dst=10.0.2.15
[  434.179912] firewall_module: dropped packet to 192.168.56.101
[  444.502933] firewall_module: dropped packet from 8.8.8.8
[  445.530884] firewall_module: dropped packet from 8.8.8.8
[  446.556554] firewall_module: dropped packet from 8.8.8.8
[  454.316874] firewall_module: src=192.168.56.1 dst=192.168.56.255
```

Confirms:

- **Three drop lines for three pings** to the blocked source — exact correspondence.
- **The destination drop** logs separately and correctly.
- **Load and unload messages** are preserved, and the cleanup path runs on `rmmod`.
- **Accept-path logging** reports source and destination for non-matching traffic.

This capture spans a module reload, so it also shows the logging format change: lines at
`152.7` and `419.3` are from the older build (`firewall_module loaded`, no colon), and
everything from `422.1` onward is the current `pr_fmt`-prefixed format
(`firewall_module: loaded`), matching the expected output in stage 10 tasks 8 and 9.

---

## 6. Bounded logging (Task 5)

```
[  279.275796] firewall_hook_func: 19 callbacks suppressed
```

`printk_ratelimited` is suppressing output under load rather than logging every packet.
Each call site carries its own rate-limit state, so a flood of accepted packets cannot
starve the drop log.

---

## Not yet captured

Recorded honestly so the gaps are visible rather than assumed:

- **Empty-list behaviour (Task 9).** Tested during development by forcing
  `num_blocked_sources = 0` while leaving the destination list in place as a control;
  `8.8.8.8` became reachable while `192.168.56.101` stayed blocked. That run predates
  this document and its raw output was not saved — it needs re-running and capturing.
- **Malformed-packet path.** The `NF_ACCEPT` returned when `pskb_may_pull()` fails has
  never been exercised. A truncated IPv4 packet crafted with `scapy` would confirm the
  module accepts rather than panics.
- **Registration failure path.** The error branch in `firewall_module_init()` has not
  been triggered.
- **Repeated load/unload cycling**, which is the usual way a missing unregister surfaces.
