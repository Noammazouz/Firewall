# Spec 01 — Task 0 + Task 2: scaffold the agent, define the Generic Netlink contract

Promise: `<promise>SPEC01-SCAFFOLD-COMPLETE</promise>` · max iterations 10
Rulings: 2 (write only), 7 (protocol), 9 (agent shape), 11 (flags), 13 (layout).
Start of spec (`<start>` below): the commit `docs(ralph): stage 12 plan, loop files and spec 01` —
find it with `git log --oneline --grep="stage 12 plan"`.

## Brief

> **Task 0** — Create a dedicated directory for the agent next to the kernel module. Keep HTTP/JSON
> handling outside the kernel directory. […] three capabilities: HTTP requests, JSON parsing, and
> Generic Netlink communication. Prefer existing libraries […] libcurl for HTTP, cJSON for JSON,
> and libnl for Netlink.
>
> **Task 2** — Create one small shared protocol between the user-space agent and the kernel module.
> […] one write command is enough: REPLACE_RULES. […] Define explicit attributes for the rule fields
> instead of sending arbitrary text or JSON into the kernel. Use bounded integer/string sizes […].
> Keep database IDs only if they are useful for logging/debugging. […] Keep the protocol versionable:
> the user-space and kernel code should share one declared protocol/family version.

## Goal

The agent directory exists and builds against all three libraries; the Netlink contract exists as
**one header** compiled by both sides. **Nothing behaves differently yet:** the kernel module still
enforces the stage-11 hardcoded lists, and the agent only reports its version.

## In scope

### 1. `kernel/firewall_protocol.h` — exactly this contract (ruling 7)

- Include guard `FIREWALL_PROTOCOL_H`. Only `#include <linux/types.h>`. UAPI types only (`__u8`,
  `__u16`, `__u32`, `__be32`) — never `u32`/`uint32_t` — so the same file compiles in the kernel and
  in user space.
- A short header comment: what the file is, that both sides include it, that a breaking change bumps
  `FIREWALL_GENL_VERSION`, and the byte order of every field.
- Constants:
  ```c
  #define FIREWALL_GENL_FAMILY_NAME  "FIREWALL"
  #define FIREWALL_GENL_VERSION      1
  #define FIREWALL_MAX_RULES         1024
  #define FIREWALL_PORT_MIN          1
  #define FIREWALL_PORT_MAX          65535
  ```
- Commands:
  ```c
  enum firewall_cmd {
      FIREWALL_CMD_UNSPEC,
      FIREWALL_CMD_REPLACE_RULES,   /* complete snapshot; kernel accepts all or keeps the old one */
      __FIREWALL_CMD_MAX,
  };
  #define FIREWALL_CMD_MAX (__FIREWALL_CMD_MAX - 1)
  ```
- Top-level attributes:
  ```c
  enum firewall_attr {
      FIREWALL_ATTR_UNSPEC,
      FIREWALL_ATTR_RULE_COUNT,     /* __u32, mandatory, 0..FIREWALL_MAX_RULES; 0 = clear on purpose */
      FIREWALL_ATTR_RULES,          /* nested: FIREWALL_RULES_ATTR_RULE entries; absent iff count 0 */
      __FIREWALL_ATTR_MAX,
  };
  #define FIREWALL_ATTR_MAX (__FIREWALL_ATTR_MAX - 1)
  ```
- Entries of the `FIREWALL_ATTR_RULES` list:
  ```c
  enum firewall_rules_attr {
      FIREWALL_RULES_ATTR_UNSPEC,
      FIREWALL_RULES_ATTR_RULE,     /* nested: one rule, FIREWALL_RULE_ATTR_* */
      __FIREWALL_RULES_ATTR_MAX,
  };
  #define FIREWALL_RULES_ATTR_MAX (__FIREWALL_RULES_ATTR_MAX - 1)
  ```
- One rule:
  ```c
  enum firewall_rule_attr {
      FIREWALL_RULE_ATTR_UNSPEC,
      FIREWALL_RULE_ATTR_ID,        /* __u32, database id, logging only */
      FIREWALL_RULE_ATTR_TYPE,      /* __u8, enum firewall_rule_type */
      FIREWALL_RULE_ATTR_IPV4,      /* __be32, network byte order; present iff type IP */
      FIREWALL_RULE_ATTR_PORT,      /* __u16, host byte order, FIREWALL_PORT_MIN..MAX; iff type PORT */
      __FIREWALL_RULE_ATTR_MAX,
  };
  #define FIREWALL_RULE_ATTR_MAX (__FIREWALL_RULE_ATTR_MAX - 1)

  enum firewall_rule_type {
      FIREWALL_RULE_TYPE_UNSPEC,
      FIREWALL_RULE_TYPE_IP,        /* blacklist: drop if source OR destination matches (ruling 4) */
      FIREWALL_RULE_TYPE_PORT,      /* blacklist: drop TCP/UDP whose destination port matches */
      __FIREWALL_RULE_TYPE_MAX,
  };
  #define FIREWALL_RULE_TYPE_MAX (__FIREWALL_RULE_TYPE_MAX - 1)
  ```
- **No** CLEAR / ADD / DELETE / GET command, no mode attribute (only blacklist is sent — ruling 4),
  no string attributes.

### 2. `kernel/firewall_module.c` — include the header, prove it compiles kernel-side

- Add `#include <net/genetlink.h>` and `#include "firewall_protocol.h"`.
- In `firewall_module_init()`, next to the existing `BUILD_BUG_ON`s, add:
  `BUILD_BUG_ON(sizeof(FIREWALL_GENL_FAMILY_NAME) > GENL_NAMSIZ);`
- **Frozen:** everything else — the hook, the lists, the log text, `MODULE_VERSION("0.3")`, the
  4-space indentation (it is converted to kernel style in spec 03, not now). Additions only; no line
  of the current file is removed or changed.

### 3. `firewall-agent/` — the tree

```
firewall-agent/
├── Makefile
├── src/
│   ├── agent_version.h     #define FIREWALL_AGENT_VERSION "0.1.0"
│   └── main.c
└── tests/
    ├── test_harness.h
    ├── test_main.c
    └── test_protocol.c
```

**`src/main.c`** — only this behaviour:
- `firewall-agent --version` → prints `firewall-agent 0.1.0 (protocol 1)` (both numbers from the
  constants, not literals) to stdout, exit 0.
- Any other argument list (including none) → prints a one-line usage to stderr, exit 2.
- `int main(int argc, char **argv)`; no HTTP, JSON or Netlink calls yet; no global state.

**`Makefile`** (ruling 11):
- `PKGS := libcurl libcjson libnl-3.0 libnl-genl-3.0`; `CPPFLAGS` from `pkg-config --cflags $(PKGS)`
  plus `-I../kernel -Isrc`; `LDLIBS` from `pkg-config --libs $(PKGS)`. All three libraries are linked
  now (unused yet) so the review proves the dependencies resolve.
- `CFLAGS := -std=c11 -O2 -g -Wall -Wextra -Werror -Wformat=2 -Wconversion -Wshadow
  -Wstrict-prototypes -Wmissing-prototypes -D_POSIX_C_SOURCE=200809L`.
- Output in `build/`: `build/firewall-agent`, `build/test_runner`.
- Targets: `all` (default, the agent), `test` (builds `build/test_runner` from `tests/*.c` with the
  same flags **plus** `-fsanitize=address,undefined -fno-omit-frame-pointer`, then runs it; the target
  fails if the runner exits non-zero), `clean`. `.PHONY` for all three.
- `tests/` never compiles `src/main.c` (later specs will add `src/*.c` without a `main` to the test
  build — leave a variable for that, e.g. `LIB_SRCS :=` empty now).

**Test harness** — no new dependency (no cmocka/Unity):
- `tests/test_harness.h`: a failure counter and macros `ASSERT_TRUE(expr)`, `ASSERT_EQ_INT(a, b)`
  (print file:line, both values as `long long`, increment the counter — do not abort), and
  `RUN_TEST(fn)` (prints the test name, runs it). Declares `extern int test_failures;`.
- `tests/test_main.c`: defines `test_failures`, calls each suite's entry function, prints
  `N failure(s)` and returns `test_failures == 0 ? 0 : 1`.
- `tests/test_protocol.c`: suite `run_protocol_tests(void)` (declared in a small header or in
  `test_harness.h`) with **at least these tests**, each `static void test_…(void)`:
  1. family name fits: `sizeof(FIREWALL_GENL_FAMILY_NAME) <= GENL_NAMSIZ` (`<linux/genetlink.h>`)
  2. `FIREWALL_GENL_VERSION == 1`
  3. command values: `UNSPEC == 0`, `REPLACE_RULES == 1`, `FIREWALL_CMD_MAX == REPLACE_RULES`
  4. top-level attribute values pinned (`UNSPEC 0, RULE_COUNT 1, RULES 2, MAX == RULES`)
  5. rule attribute values pinned (`UNSPEC 0, ID 1, TYPE 2, IPV4 3, PORT 4, MAX == PORT`) and rules-list
     values (`UNSPEC 0, RULE 1, MAX == RULE`)
  6. rule type values pinned (`UNSPEC 0, IP 1, PORT 2, MAX == PORT`)
  7. bounds: `FIREWALL_MAX_RULES == 1024`, `FIREWALL_PORT_MIN == 1`, `FIREWALL_PORT_MAX == 65535`,
     and `FIREWALL_PORT_MAX` fits a `__u16`

  Why pin the numbers: they are the wire format. Reordering an enum silently breaks a kernel built
  from an older header — the test makes that a visible, deliberate change.

### 4. `.gitignore`

Add `firewall-agent/build/` (keep every existing line).

## Out of scope (a finding if done)

HTTP, JSON or Netlink **code** in the agent; registering a Genl family; any change to the hook or the
hardcoded lists; kernel style reformatting; README edits; install/systemd files; touching
`../firewall-Noammazouz`.

## Static acceptance criteria (the implementer runs these; Git Bash, repo root)

1. Files exist:
   `ls kernel/firewall_protocol.h firewall-agent/Makefile firewall-agent/src/main.c firewall-agent/src/agent_version.h firewall-agent/tests/test_harness.h firewall-agent/tests/test_main.c firewall-agent/tests/test_protocol.c`
   → all listed, no error.
2. Header includes only `<linux/types.h>`: `grep -n '#include' kernel/firewall_protocol.h` → exactly
   one line, `#include <linux/types.h>`.
3. Header uses UAPI types only: `grep -nwE 'u8|u16|u32|u64|be32|uint8_t|uint16_t|uint32_t' kernel/firewall_protocol.h`
   → no output.
4. Only the allowed commands: `grep -oE 'FIREWALL_CMD_[A-Z_]+' kernel/firewall_protocol.h | sort -u`
   → exactly `FIREWALL_CMD_MAX`, `FIREWALL_CMD_REPLACE_RULES`, `FIREWALL_CMD_UNSPEC` (and
   `__FIREWALL_CMD_MAX` is matched as `FIREWALL_CMD_MAX` — that is expected).
5. No forbidden command or string attribute: `grep -nE 'CLEAR|_ADD|_DELETE|_GET|NLA_STRING|NLA_NUL_STRING|MODE' kernel/firewall_protocol.h`
   → no output.
6. Every constant and enum from §1 present:
   `for n in FIREWALL_GENL_FAMILY_NAME FIREWALL_GENL_VERSION FIREWALL_MAX_RULES FIREWALL_PORT_MIN FIREWALL_PORT_MAX FIREWALL_ATTR_RULE_COUNT FIREWALL_ATTR_RULES FIREWALL_RULES_ATTR_RULE FIREWALL_RULE_ATTR_ID FIREWALL_RULE_ATTR_TYPE FIREWALL_RULE_ATTR_IPV4 FIREWALL_RULE_ATTR_PORT FIREWALL_RULE_TYPE_IP FIREWALL_RULE_TYPE_PORT FIREWALL_ATTR_MAX FIREWALL_RULES_ATTR_MAX FIREWALL_RULE_ATTR_MAX FIREWALL_RULE_TYPE_MAX; do printf '%s %s\n' "$n" "$(grep -cw "$n" kernel/firewall_protocol.h)"; done`
   → every count ≥ 1.
7. Module diff is additions only and does not touch the hook:
   `git diff <start> -- kernel/firewall_module.c | grep -cE '^-[^-]'` → `0`;
   `git diff <start> -- kernel/firewall_module.c | grep -E '^\+[^+]'` → exactly the two includes and
   the one `BUILD_BUG_ON` line (comments allowed).
8. Kernel stays free of user-space libraries: `grep -rnE 'curl|cJSON|<netlink/' kernel/` → no output.
9. Makefile uses `pkg-config` for all four packages:
   `grep -nE 'libcurl|libcjson|libnl-3\.0|libnl-genl-3\.0|pkg-config' firewall-agent/Makefile`
   → the `PKGS` line and the `pkg-config --cflags` / `--libs` lines.
10. Makefile flags: `for f in -std=c11 -Wall -Wextra -Werror -Wformat=2 -Wconversion -fsanitize=address,undefined -I../kernel; do printf '%s %s\n' "$f" "$(grep -c -- "$f" firewall-agent/Makefile)"; done`
    → every count ≥ 1.
11. No deployment value in the agent: `grep -rnE '([0-9]{1,3}\.){3}[0-9]{1,3}|https?://' firewall-agent/`
    → no output.
12. Version strings come from constants: `grep -n '"0.1.0"' firewall-agent/src/*.c` → no output
    (the literal lives only in `agent_version.h`); `grep -n 'FIREWALL_GENL_VERSION' firewall-agent/src/main.c` → ≥ 1 line.
13. Tests: `grep -c '^static void test_' firewall-agent/tests/test_protocol.c` → ≥ 7; every one of
    them is called through `RUN_TEST`:
    `diff <(grep -oE '^static void (test_[a-z0-9_]+)' firewall-agent/tests/test_protocol.c | awk '{print $3}' | sort) <(grep -oE 'RUN_TEST\((test_[a-z0-9_]+)\)' firewall-agent/tests/test_protocol.c | sed -E 's/RUN_TEST\((.*)\)/\1/' | sort)`
    → no output.
14. Build output ignored: `git check-ignore -v firewall-agent/build/firewall-agent` → matches the new
    `.gitignore` line.
15. Scope: `git diff --stat <start>..HEAD` → only the files named in this spec, `ralph/fix_plan.md`
    and `Docs/AI convertion.txt`.
16. Gates G1–G8 (PROMPT.md) in the log entry; G3 must cover at least `GENL_NAMSIZ` (both its kernel
    `include/net/genetlink.h`/uapi location in v7.0), `BUILD_BUG_ON`, and the four `pkg-config`
    package names as shipped by Ubuntu (cite packages.ubuntu.com file lists for the `.pc` files).

## VM verification (the reviewer walks the user through this — not the implementer)

Pass = every block matches.

- **V1 — dependencies (plan H2).** `sudo apt install build-essential linux-headers-$(uname -r)
  pkg-config libcurl4-openssl-dev libcjson-dev libnl-3-dev libnl-genl-3-dev netcat-openbsd`, then
  `pkg-config --modversion libcurl libcjson libnl-3.0 libnl-genl-3.0` → four versions (recorded in the
  review — security audit "Dependencies" row).
- **V2 — header compiles in user space on its own.**
  `gcc -std=c11 -Wall -Wextra -Werror -fsyntax-only -x c kernel/firewall_protocol.h` → no output.
- **V3 — agent builds clean.** `cd firewall-agent && make clean && make` → exit 0, no warning;
  `./build/firewall-agent --version` → `firewall-agent 0.1.0 (protocol 1)`, exit 0;
  `./build/firewall-agent; echo $?` → usage on stderr, `2`.
- **V4 — tests green under sanitizers.** `make test` → every test listed, `0 failure(s)`, exit 0, no
  ASan/UBSan report.
- **V5 — mutation.** Edit `kernel/firewall_protocol.h`: `FIREWALL_GENL_VERSION 1` → `2`;
  `make test` → red on the version test (exit non-zero); `git checkout -- kernel/firewall_protocol.h`;
  `make test` → green; `git status --short` → clean.
- **V6 — kernel builds and stage-11 behaviour is unchanged** (snapshot first).
  `cd kernel && make clean && make W=1 2>&1 | tee /tmp/k.log; grep -cE 'firewall_(module|protocol)\.[ch].*warning' /tmp/k.log`
  → `0`; `sudo insmod firewall_module.ko`; `ping -c3 8.8.8.8` → 100% loss; `ping -c3 8.8.4.4` → 0% loss;
  `sudo dmesg | grep firewall_module | tail -5` → `loaded` and drop lines; `sudo rmmod firewall_module`
  → `unloaded`.
- **V7 — kernel style on the new header.** Reviewer gives the fetch of `checkpatch.pl`,
  `spelling.txt` and `const_structs.checkpatch` from the `v7.0` tag into `/tmp/checkpatch/`; then
  `perl /tmp/checkpatch/checkpatch.pl --no-tree -f kernel/firewall_protocol.h` → `0 errors`
  (warnings listed and judged). `firewall_module.c` is **not** checked in this spec (frozen; spec 03).
