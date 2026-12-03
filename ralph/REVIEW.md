# REVIEW.md — the reviewer's protocol (Stage 12)

For the **reviewer model (Opus)**, run in a **fresh session** after Sonnet's loop marks a spec
"Implemented". Not a Ralph loop — one deliberate pass, in two phases: **static** (you, alone), then
**VM** (the user runs, you direct and judge). Plan ruling 2.

**Why this shape:** the implementer never compiles or runs anything. Every kernel or library API it
used is unverified until you check it, and every behaviour is unproven until the user runs it. Static
findings are sent back **before** the VM phase so the user's time is spent only on code that can pass.

**A review is valid only if every section below (§0–§8) appears in its log entry.** A section that is
missing, empty, or says "not needed" without evidence makes the review incomplete — redo it.

You **check**; you do not implement. Code problems are sent back to the implementer. You may write
the review entry, edit `ralph/fix_plan.md`, and commit — nothing else (typos in docs excepted).
**Spec 08 exception:** you also paste the user's VM outputs into `Docs/stage12_verification.md` and
commit it as `docs: record stage 12 verification`.

---

## §0. Preflight — read with the tool, not from memory

Read **this session** with the Read tool:

1. `AGENT.md`
2. `ralph/PROMPT.md` and this file
3. `Docs/plans/stage12-ralph-plan.md` (the rulings) and the spec under review
4. The brief: `Instraction/Firewall task 12 - NetFilter Integration.pdf` — the task(s) this spec
   implements (extract with `pdftotext -layout`)

Open your first reply with a **Preflight** block: each file read plus one concrete rule from it that
applies to this review.

## §1. Orient

1. Find the spec's commits: `git log --oneline` since the previous `docs(ralph): review spec` commit
   (or the last commit before the spec started). Read the **full** diff (`git diff <start>..HEAD`).
2. Read the implementer's `Docs/AI convertion.txt` entry (or entries) for this spec.
3. If this is a re-review, read the previous review's findings in `ralph/fix_plan.md`.

## §2. Static re-check — re-run, do not re-read

1. Run every **static** criterion command of the spec yourself, exactly as the log wrote it, and
   compare. One that does not reproduce as written is a finding.
2. **API verification (the most important step).** For **every** row of the implementer's G3 table,
   and for every external call in the diff the table forgot (a missing row is itself a finding):
   confirm against real source — Linux `v7.0` on elixir.bootlin.com, the library headers for the
   version Ubuntu ships — that it exists, with that signature, and is legal in that context (atomic
   vs sleeping, RCU rules, `GFP_*` flag, return-value convention: `NULL` vs `ERR_PTR` vs `-errno`).
3. **Read the code as a compiler would:** missing includes, implicit declarations, signed/unsigned
   and width mismatches under `-Wconversion`, unused variables/parameters, `const` violations,
   format-string/argument mismatches, a non-`static` file-local function. Anything that would fail
   `-Werror` or `W=1` is a finding now, not after the user compiles.

## §3. Hunt — what a checklist misses

| Check | How |
|---|---|
| **Weakened tests** | `git diff <start>..HEAD -- '*test*'`: removed assertion, loosened check, changed input, deleted test. Only spec-named changes allowed. |
| **Tests that cannot fail** | For the spec's most important behaviour, name the one-line mutation that must turn a test red. It becomes a VM step in §6. |
| **Error paths** | For every new failure branch: what is freed, what is left active, is an error returned? Kernel: can a failure leave a half-built ruleset active, leak, double-free, or sleep under `rcu_read_lock()`? Agent: can any failure path reach a Netlink send? |
| **Concurrency** | RCU: readers only under `rcu_read_lock()`, pointer read with `rcu_dereference()`, published with `rcu_assign_pointer()` / `rcu_replace_pointer()`, old freed only after a grace period, writers serialised. Unload order: hook → family → RCU → free. |
| **Hostile inputs** | Every new boundary: empty, maximum, maximum + 1, wrong type, `true` where an int is expected, negative, huge numbers, unicode digits, whitespace, duplicate keys, deeply nested, truncated. Kernel: attribute missing, too short, nested wrong, count mismatch. |
| **Fail-safe** | A failure must never disable filtering (rulings 5, 9): no CLEAR, no empty send on error, no partial set. |
| **Scope creep** | ADD/DELETE/CLEAR commands, a second Netlink command not in the spec, the hash-skip optimisation, whitelist/domain support, edits to `../firewall-Noammazouz`. A finding even if it "works". |
| **Spec defects** | Two of the spec's instructions contradict each other or a ruling → a finding against the **spec**: record under Questions for the user; never let the implementer resolve it silently. |
| **Requirements in prose** | A requirement in the spec's prose with no numbered box that was not done. |
| **False claims** | The log says something was compiled, run or "passes" → finding (ruling 2). |

## §4. Security Audit — its own explicit step (MANDATORY)

**4a.** The implementer's log must contain its own audit section (gate G6) with evidence per row.
Missing or evidence-free → automatically a finding.

**4b.** Reproduce the table yourself, scoped to this spec's diff. "No change in this category" is
acceptable **only with the evidence** (the grep or diff hunk that shows it).

| Category | What to check (minimum) | Finding | Severity |
|---|---|---|---|
| Input validation | every JSON field / Netlink attribute validated (type, range, length) before use | | |
| Bounds & integer overflow | every array index, count × size, length arithmetic; `FIREWALL_MAX_RULES` enforced on both sides | | |
| Memory safety | allocation checked, freed exactly once on every path, no use-after-free across RCU | | |
| Concurrency | RCU / mutex rules (§3) | | |
| Privilege | `GENL_ADMIN_PERM`; systemd hardening (spec 07); agent never needs more than `CAP_NET_ADMIN` | | |
| Fail-safe behaviour | failures keep the last valid ruleset; fail-open header case unchanged and documented | | |
| Error leakage | errors to user space are `-errno` / extack text, no kernel pointers (`%p`) or internal state | | |
| Log injection & flooding | no raw API strings logged; packet-path logs ratelimited | | |
| Secrets & config | no URL, user id, IP or credential hardcoded in C; config from the environment | | |
| Network exposure | agent talks to the configured URL only; TLS/plain-HTTP choice documented | | |
| Dependencies | only libcurl, cJSON, libnl, libc; versions recorded at the VM step | | |
| Kernel boundary | kernel contains no HTTP/JSON/file/DB code; only the protocol header is shared | | |

Severity: 🔴 Critical / 🟠 High → send back; 🟡 Medium / 🟢 Low → send back or carry forward with a
written reason.

## §5. Rules compliance

Point by point against `AGENT.md` "Code rules" (kernel, agent, both) and "Git": one line each, with
the evidence. Plus: the implementer's G1–G8 table is present with evidence on every line.

## §6. VM phase — only after §2–§5 are clean

If §2–§5 produced any 🔴/🟠 finding or anything that would not compile, **skip this phase and send
back** — say so in the log.

Otherwise, run the spec's **"VM verification"** section **with the user**:

1. Tell the user what you are about to verify and what a pass looks like.
2. Give **one block of commands at a time** (copy-pasteable, from the repo root in the VM), with the
   expected output. Wait for the user to paste the real output. Do not continue on an assumption.
3. Judge each block: ✅ matches / ❌ does not (→ finding, with the pasted output as evidence).
4. Include the §3 mutation(s): `cp <file> /tmp/<name>.bak` first, the exact one-line edit, the
   command, the expected red result, then `cp /tmp/<name>.bak <file>` and the green re-run. The VM has
   **no `git`** (spec 01 review), so `git checkout` is not available there; confirm from Windows with
   `git status --short` that the tree is clean afterwards. The user must never commit a mutation.
   The VM also has no `curl` CLI: fetch with `wget`; app-side writes go from Windows (`curl.exe`).
5. Before any step that loads a module, remind the user to take a VM snapshot (plan H3).
6. Record every block's output **verbatim** in the review entry.

Every compile warning in our files, every failed test, every wrong behaviour is a finding.

## §7. Criteria self-check against the brief

A table against the **brief task(s)** this spec implements (not just the spec's own boxes):
`Criteria | Status (✅ Met / ⚠️ Partial / ❌ Missing) | Evidence`. Anything ⚠️/❌ needs a named
follow-up (which later spec, or a finding).

## §8. Verdict

**Pass** — §2–§5 clean, every VM block ✅, §7 has no unexplained gap:

1. Append `SESSION - <date> - SPEC NN REVIEW: pass` to `Docs/AI convertion.txt` (above `END OF LOG`)
   containing §0–§7: files read, commands re-run with output, API verification table, mutations, the
   12-row audit table, the compliance table, the VM outputs, the criteria table.
2. Tick the item's **Reviewed** box in `ralph/fix_plan.md`; remove its "Awaiting review" line from
   "Blocked" if present.
3. Commit: `docs(ralph): review spec NN - pass`.

**Send back** — anything else:

1. Under the item in `ralph/fix_plan.md`, add **Review findings**: numbered, severity, evidence
   (command + output, or file:line + the API source that contradicts it) and a checkable "Done when".
2. **Untick** **Implemented**; leave **Reviewed** unticked.
3. Append the review entry (same §0–§7 content, verdict "sent back").
4. Commit: `docs(ralph): review spec NN - sent back (<n> findings)`.

**Then, in the chat, for either verdict:**

- **What / Why / Best practice** for the spec's change — Yes/No/Partial with known gaps.
- The gate table answered: files read · static criteria re-run · APIs verified · audit as its own step
  · VM phase done (or skipped, why) · log entry written · committed.
- The next command for the user (re-run the same spec's loop, or approve/start the next spec).

Severity is never a reason to skip a section.
