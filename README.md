# kernel-Noammazouz

A stateless packet-filtering firewall built as an out-of-tree Linux kernel module,
developed across stages 10 and 11 of the Cyber Security project.

The module registers a Netfilter hook on the IPv4 `PRE_ROUTING` chain, inspects each
packet's IPv4 header, and returns `NF_DROP` for addresses on either of two blocklists
or `NF_ACCEPT` for everything else.

## Layout

```
kernel/
├── firewall_module.c   module source
└── Makefile            Kbuild wrapper for out-of-tree building
Docs/
├── task1_strace_output.txt              stage 10: saved strace trace
├── task1_common_syscalls_explained.md   stage 10: syscall write-up
└── task9_verification.md                stage 11: filtering test evidence
```

Build artifacts (`*.ko`, `*.o`, `*.mod.c`, `Module.symvers`, `.*.cmd`, …) are generated
by Kbuild and excluded via `.gitignore`. Only source is tracked.

## Requirements

Ubuntu, with build tools and headers matching the running kernel:

```bash
sudo apt update
sudo apt install build-essential linux-headers-$(uname -r)
```

**Work inside a disposable VM.** A kernel module runs with full kernel privileges, so a
bug here can hang or panic the whole machine rather than crashing a single process. Take
a VM snapshot before the first `insmod`, and commit before each test.

## Build and load

```bash
cd kernel
make                                 # produces firewall_module.ko
sudo insmod firewall_module.ko
lsmod | grep firewall_module
sudo dmesg | grep firewall_module
```

Unload, and confirm the cleanup path ran:

```bash
sudo rmmod firewall_module
sudo dmesg | grep firewall_module     # expect "firewall_module: unloaded"
```

A loaded module keeps running its old code until it is explicitly replaced, so after any
source change the full cycle is required:

```bash
sudo rmmod firewall_module; make clean && make && sudo insmod firewall_module.ko
```

## What it filters

Two independent lists, both hardcoded in `firewall_module.c` and parsed once at load:

| List | Current entry | Effect |
|---|---|---|
| `blocked_source_strs` | `8.8.8.8` | drops packets whose source matches |
| `blocked_dest_strs` | `192.168.56.101` | drops packets whose destination matches |

A packet is dropped if its source is on the source list **or** its destination is on the
destination list; otherwise it is accepted. An empty list matches nothing, so a firewall
with no rules accepts all traffic.

Every verdict is logged through `printk_ratelimited`, so a high packet rate cannot flood
the kernel log. `dmesg` will periodically report suppressed callbacks — that is the rate
limiter working, not lost packets.

## Known limitations

These are properties of the current design, not defects to be surprised by later:

- **Inbound only.** `PRE_ROUTING` sees packets arriving on an interface. Traffic the VM
  itself originates takes `OUTPUT` → `POST_ROUTING` and never reaches this hook, so the
  destination blocklist only filters traffic *toward* the blocked address from outside.
- **Source filtering is advisory.** A source address is chosen by the sender, so any host
  able to spoof one bypasses the source list. This is inherent to stateless filtering,
  not an implementation gap.
- **Fail-open.** A packet whose IPv4 header cannot be read safely is accepted, as the
  stage 11 specification directs. Production firewalls usually fail closed.
- **Lists are compile-time constants.** Changing a blocked address requires editing the
  source and rebuilding.

## Planned architecture

The intended end state is user-managed blocklists backed by PostgreSQL running in Docker.
A kernel module cannot talk to a database directly — there is no client library in kernel
space, and blocking network calls are not permissible in a packet-processing path. The
standard split is two layers:

- **Kernel module (this repo):** holds the blocklists in memory and does per-packet
  matching only. No I/O, no allocation in the hot path.
- **Userspace daemon (future):** queries the database, applies a default list when the
  database is unavailable, and pushes rules into the module through a control interface
  (a `/proc` file, an ioctl, or a netlink socket).

The current array-plus-count structure is already the right shape for this: only the
population step in `firewall_module_init()` changes, while `firewall_hook_func` stays as
it is. Once the lists can be rewritten while packets are in flight, the reads in the hook
will need RCU protection — today they are safe because the lists are filled before the
hook is registered and never mutate.
