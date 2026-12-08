# AGENT.md — how this repo is built, tested and changed

Read this first, every session. Plan of record for the Stage 1-12 close-out:
`Docs/plans/closeout-ralph-plan.md` (rulings 1–26). Stage 12's plan, `Docs/plans/stage12-ralph-plan.md`
(rulings 1–13), applies where the close-out plan says so.

## Layout

```
kernel/                  firewall_module.c, firewall_protocol.h (shared with the agent), Makefile
firewall-agent/          user-space agent (C11): src/, tests/, Makefile      (stage 12)
ralph/                   PROMPT.md (implementer), REVIEW.md (reviewer), fix_plan.md, specs/
Docs/                    plans/, verification records, "AI convertion.txt" (the AI log)
Instraction/             the briefs (PDF) — read-only
```

The app side (Node read API, Python writer, PostgreSQL) is a **different repo**,
`../firewall-Noammazouz`. This stage **reads it and never edits it** (ruling 3).

## Where things run (ruling 2)

| Who | Where | Does |
|---|---|---|
| Implementer (Sonnet, Ralph loop) | Windows, this repo | **writes code only** — `git`, read, `grep`, fetch docs. Never builds, never runs tests, never touches the VM. |
| Reviewer (Opus) | Windows, this repo | static review, then hands the user the VM commands one block at a time |
| User | Ubuntu VM (VirtualBox, kernel `7.0.0-30-generic`), repo on a shared folder | every build, load, test, reboot |

VM facts (recorded at spec 01's review): Ubuntu **26.04 LTS**, gcc 15.2.0, libcurl 8.18.0, cJSON
1.7.19, libnl-3 / libnl-genl-3 3.12.0. Repo path in the VM: `/media/sf_kernel-Noammazouz`. The VM has
**no `git` and no `curl` CLI** (use `wget`, `python3`; restore mutations from a `/tmp` copy). Host-only
network: VM `192.168.56.101`, Windows host `192.168.56.1` (Node API on port 3000).

## Commands (run by the user in the VM, from the repo root)

```bash
# one-time dependencies (plan H2)
sudo apt install build-essential linux-headers-$(uname -r) pkg-config \
  libcurl4-openssl-dev libcjson-dev libnl-3-dev libnl-genl-3-dev netcat-openbsd

# kernel module — 0 warnings from our files is the bar
cd kernel && make clean && make W=1
sudo insmod firewall_module.ko && sudo dmesg | grep firewall_module | tail
sudo rmmod firewall_module

# agent — -Werror, so a warning is a build failure
cd firewall-agent && make clean && make
make test                 # unit tests, built with -fsanitize=address,undefined
```

Kernel style check (reviewer supplies the exact fetch command for the running kernel's tag):
`perl checkpatch.pl --no-tree -f kernel/<file>` → 0 errors.

## Code rules

**Kernel (`kernel/`)**
- Kernel coding style (tabs, 80-ish columns, `/* */` comments), `pr_fmt` prefix kept, `pr_*_ratelimited` in the packet path.
- The hook path: no allocation, no sleeping, no locks other than `rcu_read_lock()`, no I/O of any kind.
- Every `nla_*` attribute validated by policy **and** by explicit range checks before it is stored.
- Every allocation checked; every error path frees what it allocated; no partial state becomes active.
- No HTTP, JSON, file or database code, ever (brief Task 3).
- Every kernel API used must exist in Linux `v7.0` — cite it (https://elixir.bootlin.com/linux/v7.0/source).

**Agent (`firewall-agent/`)**
- C11; builds clean under `-Wall -Wextra -Werror -Wformat=2 -Wconversion`.
- libcurl / cJSON / libnl for HTTP / JSON / Netlink — no hand-rolled protocol code.
- Nothing deployment-specific hardcoded (URL, user id, interval come from the environment).
- Parsing/validation/conversion (`rules.c`) is **pure**: no I/O, testable without a kernel or a network.
- A failure never clears or replaces the kernel rules (rulings 5, 9). There is no CLEAR command.
- Logs carry rule ids, counts and reason codes — never a raw string from the API.
- Every return value checked; every `malloc` paired with a `free` on every path.

**Both**
- `kernel/firewall_protocol.h` is the single source of the Netlink contract; it includes only `<linux/types.h>`.
- No magic numbers — named constants from the protocol header.

## Git

- Branch `feature/closeout-stages-1-12` (cut from `feature/NetFilter`; close-out plan ruling 23). Conventional Commits (`feat(kernel): …`, `feat(agent): …`, `test(agent): …`, `docs: …`, `docs(ralph): …`).
- Never push, never commit on `main`, never `git reset --hard` / `git clean` / `rm -rf`.

## Docs

- Every session appends an entry to `Docs/AI convertion.txt`, **above** the `END OF LOG` footer.
- `README.md` is rewritten in spec 08 only, unless a spec says otherwise.
