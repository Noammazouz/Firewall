#!/usr/bin/env bash
#
# Gate G6 (Security Audit) in one reproducible run.
#
#   bash scripts/audit-g6.sh <base>        # <base>: the last commit before the work to audit
#
# Prints, in this order:
#   1. one summary line per dependency audit (the audits run at the same time)
#   2. one row per category of the "Security Checklist" in .cursor/rules/FIREWALL_RULES.md: the pattern,
#      the number of ADDED lines in `git diff <base>` that match it, and a control - the same pattern run
#      over tracked files where it must match. A control of 0 means the pattern is broken: the script fails.
#   3. how often the real secrets appear in tracked files and in the diff (counts only, never a value)
#
# The script counts; it does not judge. A match in a category row is something for the reader to look at.
#
# Exit: 0 every control matched and no secret was found; 1 otherwise; 2 missing or unknown <base>.

set -uo pipefail   # not -e: `grep -c` exits 1 on zero matches, and every section has to report

usage() {
  echo "usage: bash scripts/audit-g6.sh <base-commit>" >&2
  exit 2
}

[[ $# -eq 1 && -n "$1" ]] || usage

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"   # firewall/
cd "$ROOT" || exit 1
TOP="$(git rev-parse --show-toplevel)" || exit 1          # the combined repo (firewall/ + kernel/)
PREFIX="$(git rev-parse --show-prefix)"                   # "firewall/"

BASE="$(git rev-parse --verify --quiet "$1^{commit}")" || usage

failed=0

# ---- 1. Dependency audits --------------------------------------------------------------------------

WORK="$(mktemp -d)" || exit 1
trap 'rm -f "$WORK"/*; rmdir "$WORK"' EXIT

PIP_AUDIT="$ROOT/python-rule-service/venv/Scripts/pip-audit.exe"
[[ -x "$PIP_AUDIT" ]] || PIP_AUDIT="$ROOT/python-rule-service/venv/bin/pip-audit"   # non-Windows layout
[[ -x "$PIP_AUDIT" ]] || PIP_AUDIT="pip-audit"

AUDIT_LABELS=()

# start_audit <label> <directory> <command...> : runs the command in the background, output to a file
start_audit() {
  local label="$1" directory="$2" index="${#AUDIT_LABELS[@]}"
  shift 2
  AUDIT_LABELS+=("$label")
  ( cd "$directory" && "$@" >"$WORK/$index.out" 2>&1; echo $? >"$WORK/$index.status" ) &
}

for service in node-service frontend; do
  [[ -f "$service/package.json" ]] || continue
  start_audit "$service: npm audit" "$service" npm audit
  start_audit "$service: npm audit --omit=dev" "$service" npm audit --omit=dev
done
start_audit "python-rule-service: pip-audit" python-rule-service "$PIP_AUDIT" -r requirements.txt

# Sections 2 and 3 run while the audits do. Their output waits in a file, so the audits still print first.
# A { } group, not a subshell: `failed` has to survive it.
{

# ---- 2. The 12 categories --------------------------------------------------------------------------

# Every line added since <base>, without the files that quote the patterns below.
added_lines() {
  git -C "$TOP" diff --no-color --no-ext-diff "$BASE" -- . \
    ":(exclude)${PREFIX}docs/AI convestion.txt" \
    ":(exclude)${PREFIX}ralph" \
    ":(exclude)${PREFIX}scripts/audit-g6.sh" |
    awk '/^diff --git /{hunk=0; next} /^@@/{hunk=1; next} hunk && /^\+/{print substr($0, 2)}'
}

ADDED="$(added_lines)"

# row <category> <pattern> <control path...> : patterns are extended regexes, matched ignoring case
row() {
  local category="$1" pattern="$2" added control
  shift 2
  added="$(printf '%s\n' "$ADDED" | grep -ciE -e "$pattern")"
  control="$(git ls-files -z -- "$@" | xargs -0 -r cat | grep -ciE -e "$pattern")"
  echo
  echo "[$category]"
  echo "  pattern: $pattern"
  echo "  added lines: $added"
  echo "  control: $control in $*"
  if [[ "$control" -eq 0 ]]; then
    echo "  FAIL: the control matched nothing, so the pattern proves nothing"
    failed=1
  fi
}

echo
echo "== Security checklist: added lines in git diff <base> =="

row "Input Validation" \
  'req\.(body|params|query|headers)|safeParse\(|\.parse\(|model_validate' \
  node-service/src python-rule-service/src
row "ReDoS" \
  'new RegExp\(|re\.(compile|match|fullmatch|search|sub)\(|\.regex\(|= */\^|\([^()]*[+*]\)[+*{]' \
  node-service/src python-rule-service/src
row "Error Leakage" \
  '\.stack([^a-z_]|$)|stack_info|exc_info|traceback|(err|error)\.message|str\((e|err|error|exc)\)' \
  node-service/src python-rule-service/src
row "Injection" \
  'eval\(|new Function\(|child_process|execSync|subprocess|os\.system|sql\.raw|sql`|(^|[^a-z_.])text\(' \
  node-service/scripts python-rule-service/src
row "Path Traversal" \
  'readFile|writeFile|createReadStream|sendFile|express\.static|path\.(join|resolve)|(^|[^a-z_])open\(|os\.path|Path\(' \
  node-service/tests python-rule-service/scripts
row "XSS" \
  'dangerouslySetInnerHTML|innerHTML|document\.write|res[^;]*\.(json|send|write|end|sendFile)\(|text/html' \
  node-service/src
row "Sensitive Data" \
  '(password|passwd|secret|token|api_?key)[a-z_]*["'\'']? *[:=]|(amqps?|postgres(ql)?(\+psycopg)?)://[^ /]*:[^ /]*@|BEGIN [A-Z ]*PRIVATE KEY' \
  .env.example
row "Rate Limiting" \
  'rateLimit|RATE_LIMIT|(router|app)\.(get|post|put|patch|delete|use)\(' \
  node-service/src
row "CORS" \
  'cors|Access-Control-|allowedOrigins|origin:' \
  node-service/src
row "Dependencies" \
  '^ *"(@[a-z0-9._-]+/)?[a-z0-9._-]+": *"[\^~]?[0-9]+\.|^[a-z0-9_.-]+(\[[a-z0-9,_-]+\])?(==|>=|~=)[0-9]' \
  node-service/package.json python-rule-service/requirements.txt
row "Authentication" \
  'x-user-id|authorization|bearer|jwt|cookie|session|authenticat' \
  node-service/src python-rule-service/src
row "Logging" \
  'console\.(log|error|warn|info|debug)|(logger|_log|log)\.(debug|info|warn|warning|error|exception|critical)\(|(^|[^a-z_])print\(' \
  node-service/src python-rule-service/src python-rule-service/scripts

# ---- 3. The real secrets ---------------------------------------------------------------------------

# env_value <file> <name> : the value of the last NAME= line, without CR or one layer of quotes
env_value() {
  local value
  value="$(sed -n "s/^$2=//p" "$1" | tail -n 1 | tr -d '\r')"
  if [[ ${#value} -ge 2 && ( "$value" == \"*\" || "$value" == \'*\' ) ]]; then
    value="${value:1:${#value}-2}"
  fi
  printf '%s' "$value"
}

echo
echo "== Secrets (lines containing the real value; the value is never printed) =="

# The whole diff, nothing excluded: a secret is a leak wherever it is, also in the log or under ralph/.
# The value reaches grep through a pipe, so it is in no argument list and in no file.
for env_file in .env.dev .env.prod; do
  for name in CLOUDAMQP_URL POSTGRES_PASSWORD; do
    if [[ ! -f "$env_file" ]]; then
      echo "$env_file $name: file not found - not checked"
      continue
    fi
    value="$(env_value "$env_file" "$name")"
    if [[ -z "$value" ]]; then
      echo "$env_file $name: not set - not checked"
      continue
    fi
    if [[ -f .env.example && "$value" == "$(env_value .env.example "$name")" ]]; then
      echo "$env_file $name: placeholder (same as .env.example) - not counted"
      continue
    fi
    tracked="$(cd "$TOP" && git ls-files -z | xargs -0 -r cat 2>/dev/null | grep -cF -f <(printf '%s\n' "$value"))"
    in_diff="$(git -C "$TOP" diff --no-color --no-ext-diff "$BASE" | grep -cF -f <(printf '%s\n' "$value"))"
    echo "$env_file $name: tracked files $tracked, diff $in_diff"
    if [[ "$tracked" -ne 0 || "$in_diff" -ne 0 ]]; then
      echo "  FAIL: a real secret is in the repository or in the diff"
      failed=1
    fi
  done
done

} >"$WORK/report"
wait

echo "Security audit (G6), diff base ${BASE}"
echo
echo "== Dependency audits =="
for index in "${!AUDIT_LABELS[@]}"; do
  summary="$(grep -E '^(found )?[0-9]+ .*vulnerabilit|^No known vulnerabilities|^Found [0-9]+ known' \
    "$WORK/$index.out" | tail -n 1)"
  [[ -n "$summary" ]] || summary="NO RESULT - the audit did not run: $(tail -n 1 "$WORK/$index.out")"
  echo "${AUDIT_LABELS[$index]} -> ${summary} (exit $(cat "$WORK/$index.status"))"
done
cat "$WORK/report"

echo
if [[ $failed -ne 0 ]]; then
  echo "RESULT: FAIL"
  exit 1
fi
echo "RESULT: OK (every control matched, no secret found)"
