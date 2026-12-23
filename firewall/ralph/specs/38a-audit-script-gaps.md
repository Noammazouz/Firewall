# Spec 38a — Close the gaps in the audit script

**Completion promise:** `<promise>AUDIT-GAPS-COMPLETE</promise>` · **Max iterations:** 10

**Depends on:** spec 39 Reviewed. Runs before spec 40. **Plan rulings:** 20–23. **From:** Q2 and Q4 (user, 2026-12-23), items C1–C4 of
the review of spec 38.

## Why

`scripts/audit-g6.sh` can say `RESULT: OK` when it should not:

| Item | Gap |
|---|---|
| C1 | A secret committed and removed again before the audit is not found. The repo is public and a push sends both commits |
| C2 | An audit that did not run, or a missing `.env.dev`, still ends in OK |
| C3 | The broker password without the rest of its URL, and a value in a UTF-16 file, are not found |
| C4 | The patterns do not know common Next.js code, which arrives with spec 40 |

On 2026-12-23 a manual search of the whole history (all branches, counts only) found none of the real values. This spec improves the
check; there is no leak to clean up.

## What to do

### A. Secrets (C1, C3)

1. Count each value in three places: tracked files, the diff, and **every commit in `<base>..HEAD`**, merge commits and commit messages included.
   `git log -p -m --text <base>..HEAD` gives all of that.
2. Use `--text` for the diff too, and remove NUL bytes (`tr -d '\000'`) before `grep` in all three places. That finds UTF-16 and binary files.
3. Add a third value: the password part of `CLOUDAMQP_URL`, shown as `CLOUDAMQP_URL (password only)`. If it contains `%` codes, search for the
   decoded form too. If no password can be read from a URL that is set, fail.
4. The placeholder rule of spec 38 stays, also for the password part. Any other count above 0 fails. Still counts only, never a value.

### B. No false OK (C2)

1. `NO RESULT` for any audit → exit 1. An audit that ran and found something still does not fail the script.
2. `.env.dev` missing, or one of its two values missing or empty → exit 1. `.env.prod` missing → "not checked" and no failure: not every
   machine needs it. If it exists, an empty value fails.
3. The last line names what was not checked, if anything. It never says "no secret found" about a value that was not searched for.

### C. Patterns (C4)

1. Add to the existing patterns:

   | Category | Must also match |
   |---|---|
   | Input Validation | `formData.get(`, `searchParams` |
   | Error Leakage | `String(error)`, `String(err)`, `String(e)` |
   | Injection | `exec(cmd)`, `spawn(cmd)`, `db.execute(`. Not `pattern.exec(text)`, which is a regex call |
   | Dependencies | `"next": "latest"`, `"next": "*"` |
   | Sensitive Data | `NEXT_PUBLIC_` |

2. The control proves only that **one** alternative of a pattern works. Give every category sample lines in the script: at least one for each row
   above, and the `pattern.exec(text)` line as one that must not match. A sample with the wrong result fails the script and names its category.

### D. Docs

`AGENT.md`: the new exit rules, and the check **before every push**: run the script with `<base>` = `git merge-base HEAD <branch it will be merged
into>`, so that every commit about to be published is searched. Update the script's own header comment.

## Acceptance criteria

Use invented credentials in a clone outside the repo for 1–5, so that no real value and no test commit touches this repo. Delete the clone.

1. ☐ C1: a value committed and removed in the next commit → exit 1, history count above 0, diff 0. The same with the value only in a commit message.
2. ☐ C3: the broker password alone → exit 1; its decoded form when the URL has `%` codes → exit 1; a UTF-16 file → exit 1.
3. ☐ None of the outputs of 1 and 2 contains the value (`grep -cF` → 0).
4. ☐ C2: an audit that cannot run → exit 1. `.env.dev` missing → exit 1. An empty `POSTGRES_PASSWORD` in it → exit 1. `.env.prod` missing → exit 0
   and "not checked".
5. ☐ A clean clone → exit 0.
6. ☐ C4: every sample gives the wanted result. Mutation: remove one new alternative → exit 1 and the category is named; restored → exit 0.
7. ☐ Mutations of A and B: remove the history search, the NUL removal and the `NO RESULT` rule, in turn. Each makes a case from 1, 2 or 4 wrongly exit 0.
8. ☐ In this repo: `bash scripts/audit-g6.sh <base>` and the before-push run from D both exit 0. Outputs pasted whole.
9. ☐ No argument and `nosuchref` still exit 2.
10. ☐ The script still takes about a minute, run alone (paste `time`).
11. ☐ G1–G10.

**Commit:** `chore: close the gaps in the security audit script`

## Out of scope

Fixing audit findings; a hook or CI that runs the script (close-out); any product code; searching for secrets that are not in the two env files.

## If blocked

A real value is found in this repo's history → write only the count and the file name under "Blocked" and stop. The user decides what to do: the
credential must be replaced, not only removed.
