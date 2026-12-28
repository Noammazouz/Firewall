#!/usr/bin/env bash
#
# Gate G6 (Security Audit) in one reproducible run.
#
#   bash scripts/audit-g6.sh <base>        # <base>: the last commit before the work to audit
#
# Before every push, so that every commit about to be published is searched:
#
#   bash scripts/audit-g6.sh "$(git merge-base HEAD <branch it will be merged into>)"
#
# Prints, in this order:
#   1. one summary line per dependency audit (the audits run at the same time)
#   2. one row per category of the "Security Checklist" in .cursor/rules/FIREWALL_RULES.md: the pattern,
#      the number of ADDED lines in `git diff <base>` that match it, a control - the same pattern run
#      over tracked files where it must match - and samples: lines the pattern must or must not match.
#      The control proves that one alternative of the pattern works. The samples prove every top-level
#      alternative: each has a line that nothing else in the pattern matches. The options inside a group,
#      as in req\.(body|params|query|headers), are not proved one by one.
#   3. how often the real secrets appear in tracked files, in the diff and in every commit of <base>..HEAD,
#      messages included (counts only, never a value). NUL bytes are removed first, so UTF-16 is found too.
#
# The script counts; it does not judge. A match in a category row, or a vulnerability an audit reports, is
# something for the reader to look at and does not change the exit code.
#
# Each real secret is defined once in an env file, on a plain `NAME=value` line, in quotes if it has special
# characters (single quotes are best: nothing inside them is expanded). The script refuses anything else.
#
# Exit: 0 nothing below happened; 2 missing or unknown <base>; 1 if any of these did:
#   - an audit gave no result
#   - a control matched nothing, or a sample gave the wrong result
#   - a real secret was found
#   - .env.dev is missing, or a value is missing, empty or not readable (see env_value) in .env.dev or in
#     an existing .env.prod
#   - .env.dev or an existing .env.prod defines CLOUDAMQP_URL or POSTGRES_PASSWORD more than once
#   - a search could not run
# A missing .env.prod is not a failure. The last line names every value that was not searched for.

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

# fail <reason> : reports it and makes the script exit 1
fail() {
  echo "  FAIL: $1"
  failed=1
}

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

# The options overrule the user's npm settings. With offline=true npm asks nobody, and with omit=dev or
# NODE_ENV=production the full audit skips packages; each then says "found 0 vulnerabilities".
for service in node-service frontend; do
  [[ -f "$service/package.json" ]] || continue
  start_audit "$service: npm audit" "$service" \
    npm audit --offline=false --include=dev --include=optional --include=peer
  start_audit "$service: npm audit --omit=dev" "$service" npm audit --offline=false --omit=dev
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

ADDED="$(added_lines)" || fail "git diff did not run, so the counts of added lines are wrong"

# wrong_samples <pattern> <samples> : prints each sample line that did not give the wanted result
wrong_samples() {
  sed -n 's/^+ //p' <<<"$2" | grep -viE -e "$1"   # had to match
  sed -n 's/^- //p' <<<"$2" | grep -iE -e "$1"    # had to stay unmatched
  grep -vE '^[+-] .' <<<"$2"                      # neither kind: a typing error in the list
}

# row <category> <pattern> <control path...> : patterns are extended regexes, matched ignoring case.
# Samples come on stdin, one a line: "+ text" must match, "- text" must not.
row() {
  local category="$1" pattern="$2" added control samples wrong
  shift 2
  samples="$(cat)"
  wrong="$(wrong_samples "$pattern" "$samples")"
  added="$(printf '%s\n' "$ADDED" | grep -ciE -e "$pattern")"
  control="$(git ls-files -z -- "$@" | xargs -0 -r cat | grep -ciE -e "$pattern")"
  echo
  echo "[$category]"
  echo "  pattern: $pattern"
  echo "  added lines: $added"
  echo "  control: $control in $*"
  if [[ "$control" -eq 0 ]]; then
    fail "[$category] the control matched nothing, so the pattern proves nothing"
  fi
  if [[ -n "$wrong" ]]; then
    fail "[$category] wrong result for the sample: ${wrong//$'\n'/ | }"
  elif [[ "$samples" != *"+ "* ]]; then
    fail "[$category] no sample that must match"
  else
    echo "  samples: $(wc -l <<<"$samples") as expected"
  fi
}

echo
echo "== Security checklist: added lines in git diff <base> =="

row "Input Validation" \
  'req\.(body|params|query|headers)|safeParse\(|\.parse\(|model_validate|formData\.get(All)?\(|searchParams' \
  node-service/src python-rule-service/src <<'SAMPLES'
+ const ids = req.body.ids;
+ const parsed = AddRulesSchema.safeParse(input);
+ command = CreateRules.model_validate(payload)
+ const body = JSON.parse(text);
+ const value = formData.get('value');
+ const { tab } = await searchParams;
- const total = rules.length;
SAMPLES
row "ReDoS" \
  'new RegExp\(|re\.(compile|match|fullmatch|search|sub)\(|\.regex\(|= */\^|\([^()]*[+*]\)[+*{]' \
  node-service/src python-rule-service/src <<'SAMPLES'
+ const pattern = new RegExp(source);
+ LABEL = re.compile(text)
+ value: z.string().regex(LABEL),
+ const LABEL = /^[a-z]+$/;
+ (a+)+
- const ratio = total / count;
SAMPLES
row "Error Leakage" \
  '\.stack([^a-z_]|$)|stack_info|exc_info|traceback|(err|error)\.message|str(ing)?\((e|err|error|exc)\)' \
  node-service/src python-rule-service/src <<'SAMPLES'
+ res.json({ detail: error.stack });
+ return { message: err.message };
+ detail = str(exc)
+ const text = String(error);
+ const text = String(err);
+ const text = String(e);
+ log.error("failed", stack_info=True)
+ log.error("failed", exc_info=True)
+ import traceback
- const text = String(port);
SAMPLES
row "Injection" \
  'eval\(|new Function\(|child_process|execSync|subprocess|os\.system|sql\.raw|sql`|(^|[^a-z_.])text\(|(^|[^a-z0-9_.])exec\(|(^|[^a-z0-9_])(execFile|spawn)(Sync)?\(|db\.execute\(' \
  node-service/scripts python-rule-service/src <<'SAMPLES'
+ eval(source)
+ import { exec } from 'node:child_process';
+ session.execute(text(query))
+ exec(cmd)
+ spawn(cmd)
+ childProcess.spawnSync(cmd)
+ execFile(cmd)
+ await db.execute(query);
+ const run = new Function(source);
+ execSync(cmd)
+ import subprocess
+ os.system(cmd)
+ sql.raw(source)
+ await db.run(sql`select ${value}`);
- pattern.exec(text)
- const match = LABEL.exec(value);
- await addIpRules.execute(input);
SAMPLES
row "Path Traversal" \
  'readFile|writeFile|createReadStream|sendFile|express\.static|path\.(join|resolve)|(^|[^a-z_])open\(|os\.path|Path\(' \
  node-service/tests python-rule-service/scripts <<'SAMPLES'
+ const raw = await readFile(name);
+ const file = path.join(root, name);
+ await writeFile(name, raw);
+ const stream = createReadStream(name);
+ res.sendFile(name);
+ app.use(express.static(root));
+ with open(name) as handle:
+ source = Path(name)
+ size = os.path.getsize(name)
- await connection.reopen(name);
SAMPLES
row "XSS" \
  'innerHTML|document\.write|res[^;]*\.(json|send|write|end|sendFile)\(|text/html' \
  node-service/src <<'SAMPLES'
+ <div dangerouslySetInnerHTML={{ __html: value }} />
+ element.innerHTML = value;
+ document.write(value);
+ const type = 'text/html';
+ res.status(200).json(body);
- return <td>{rule.value}</td>;
SAMPLES
row "Sensitive Data" \
  '(password|passwd|secret|token|api_?key)[a-z_]*["'\'']? *[:=]|(amqps?|postgres(ql)?(\+psycopg)?)://[^ /]*:[^ /]*@|BEGIN [A-Z ]*PRIVATE KEY|NEXT_PUBLIC_' \
  .env.example <<'SAMPLES'
+ POSTGRES_PASSWORD=invented
+ const url = 'amqps://user:invented@host/vhost';
+ -----BEGIN RSA PRIVATE KEY-----
+ const api = process.env.NEXT_PUBLIC_API_URL;
- const api = env.API_URL;
SAMPLES
row "Rate Limiting" \
  'rateLimit|RATE_LIMIT|(router|app)\.(get|post|put|patch|delete|use)\(' \
  node-service/src <<'SAMPLES'
+ const limiter = rateLimit(options);
+ router.post('/ips', handler);
+ const max = CONSTANTS.RATE_LIMIT.WRITE;
- const rules = await getRules();
SAMPLES
row "CORS" \
  'cors|Access-Control-|allowedOrigins|origin:' \
  node-service/src <<'SAMPLES'
+ app.use(cors(options));
+ res.setHeader('Access-Control-Allow-Origin', value);
+ if (allowedOrigins.includes(value)) return;
+ origin: true,
- const source = rule.direction;
SAMPLES
row "Dependencies" \
  '^ *"(@[a-z0-9._-]+/)?[a-z0-9._-]+": *"([\^~]?[0-9]+\.|latest"|\*")|^[a-z0-9_.-]+(\[[a-z0-9,_-]+\])?(==|>=|~=)[0-9]' \
  node-service/package.json python-rule-service/requirements.txt <<'SAMPLES'
+     "zod": "^4.1.0",
+     "@types/node": "22.0.0",
+     "next": "latest",
+     "next": "*"
+ pydantic-settings==2.0.0
-     "private": true,
SAMPLES
row "Authentication" \
  'x-user-id|authorization|bearer|jwt|cookie|session|authenticat' \
  node-service/src python-rule-service/src <<'SAMPLES'
+ const user = req.header('X-User-Id');
+ const store = await cookies();
+ const header = req.headers.authorization;
+ const scheme = 'Bearer';
+ import jwt from 'jsonwebtoken';
+ const user = session.user;
+ if (!isAuthenticated(user)) return;
- const rule = rules[0];
SAMPLES
row "Logging" \
  'console\.(log|error|warn|info|debug)|(logger|_log|log)\.(debug|info|warn|warning|error|exception|critical)\(|(^|[^a-z_])print\(' \
  node-service/src python-rule-service/src python-rule-service/scripts <<'SAMPLES'
+ console.error(error);
+ logger.info('ready');
+ print(value)
- const dialog = openDialog();
SAMPLES

# ---- 3. The real secrets ---------------------------------------------------------------------------

# env_value <file> <name> : the value of the NAME= line, as Compose and `source` read it: without CR, one
# layer of quotes, spaces after the value, or a comment (a # with a space before it). Prints nothing for a
# line that needs guessing: escapes, $, quotes inside, tabs or text after a closing quote, and, without
# quotes, a space, & ; | < > ( ) or a ~ at the start or after a : (a shell reads those as syntax or expands
# them, Compose does not). check_value then fails. The same characters in quotes are read as they are.
env_value() {
  local line value end='( +#.*| *)$' shell_syntax='[&;|<>()]|(^|:)~'
  local bare="^([^[:space:]\"'\\\\\$\`]*)$end" double="^\"([^\"\\\\\$\`]*)\"$end" single="^'([^'\\\\]*)'$end"
  line="$(sed -n "s/^$2=//p" "$1" | tail -n 1 | tr -d '\r')"
  if [[ "$line" =~ $bare ]]; then
    value="${BASH_REMATCH[1]}"
    if [[ ! "$value" =~ $shell_syntax ]]; then printf '%s' "$value"; fi
  elif [[ "$line" =~ $double || "$line" =~ $single ]]; then
    printf '%s' "${BASH_REMATCH[1]}"
  fi
}

# definitions <file> <name> : how many lines define NAME, in every form Compose accepts: NAME=, NAME = and
# NAME:, each also with spaces or `export` before the name. A comment line is not one.
definitions() {
  grep -cE "^[[:space:]]*(export[[:space:]]+)?$2[[:space:]]*[=:]" "$1"
}

# url_password <url> : the password between "user:" and "@host", or nothing if there is none
url_password() {
  local authority="${1#*://}"
  authority="${authority%%[/?#]*}"
  if [[ "$1" == *://* && "$authority" == *:*@* ]]; then
    authority="${authority%@*}"
    printf '%s' "${authority#*:}"
  fi
}

# percent_decode <text> : turns every %XX into its byte
percent_decode() {
  printf '%b' "$(printf '%s' "$1" | sed -E 's/\\/\\\\/g; s/%([0-9A-Fa-f]{2})/\\x\1/g')"
}

# The three places to search. Nothing is excluded: a secret is a leak wherever it is, also in the log or
# under ralph/. The history includes what a later commit removed again, because a push sends both commits.
tracked_files() {
  local file
  git -C "$TOP" ls-files -z |
    while IFS= read -r -d '' file; do
      if [[ -f "$TOP/$file" ]]; then printf '%s\0' "$TOP/$file"; fi   # not one deleted but still tracked
    done |
    xargs -0 -r cat
}
whole_diff() {
  git -C "$TOP" diff --no-color --no-ext-diff --no-textconv --text "$BASE"
}
commit_history() {
  git -C "$TOP" -c log.diffMerges=separate -c log.showRoot=true log -p -m --text --format=raw \
    --no-color --no-ext-diff --no-textconv "$BASE..HEAD"
}

# collect <function> : its output without NUL bytes (that makes UTF-16 text searchable), in $WORK/<function>
collect() {
  "$1" | tr -d '\000' >"$WORK/$1" || fail "$1: could not be read, so the counts below prove nothing"
}

# count_lines <place> <value...> : how many lines contain one of the values; "error" if grep did not run.
# The values reach grep through a pipe, so they are in no argument list and in no file.
count_lines() {
  local place="$1" count
  shift
  count="$(LC_ALL=C grep -acF -f <(printf '%s\n' "$@") "$WORK/$place")"
  if [[ $? -gt 1 ]]; then count="error"; fi
  printf '%s' "$count"
}

searched=0        # how many values were searched for
NOT_CHECKED=()    # what was not, and why

# check_value <label> <value> <placeholder> [<other form of the value>...]
check_value() {
  local label="$1" value="$2" placeholder="$3" tracked in_diff in_history
  shift 3
  if [[ -z "$value" ]]; then
    echo "$label: missing, empty or not readable - not checked"
    fail "there is no value to search for"
    NOT_CHECKED+=("$label (missing, empty or not readable)")
    return
  fi
  if [[ "$value" == "$placeholder" ]]; then
    echo "$label: placeholder (same as .env.example) - not counted"
    NOT_CHECKED+=("$label (placeholder)")
    return
  fi
  tracked="$(count_lines tracked_files "$value" "$@")"
  in_diff="$(count_lines whole_diff "$value" "$@")"
  in_history="$(count_lines commit_history "$value" "$@")"
  searched=$((searched + 1))
  echo "$label: tracked files $tracked, diff $in_diff, history $in_history"
  if [[ "$tracked $in_diff $in_history" == *error* ]]; then
    fail "a search did not run"
  elif [[ "$tracked $in_diff $in_history" != "0 0 0" ]]; then
    fail "a real secret is in the repository, in the diff or in a commit since <base>"
  fi
}

# defined_once <file> <name> : false, after a FAIL, if the file defines NAME more than once. Which line
# would win is not worked out: the reader removes the others.
defined_once() {
  local count
  count="$(definitions "$1" "$2")"
  if [[ "$count" -le 1 ]]; then return 0; fi
  echo "$1 $2: defined $count times - not checked"
  fail "$1 defines $2 $count times; it has to be defined once"
  NOT_CHECKED+=("$1 $2 (defined $count times)")
  return 1
}

echo
echo "== Secrets (lines containing the real value; the value is never printed) =="

collect tracked_files
collect whole_diff
collect commit_history
echo "history: $(git rev-list --count "$BASE..HEAD") commits in <base>..HEAD, messages included"

example_url="" example_postgres=""
if [[ -f .env.example ]]; then
  example_url="$(env_value .env.example CLOUDAMQP_URL)"
  example_postgres="$(env_value .env.example POSTGRES_PASSWORD)"
fi

for env_file in .env.dev .env.prod; do
  if [[ ! -f "$env_file" ]]; then
    echo "$env_file: file not found - not checked"
    NOT_CHECKED+=("$env_file (file not found)")
    # Not every machine needs the production file.
    [[ "$env_file" == .env.prod ]] || fail "without $env_file no real value can be searched for"
    continue
  fi
  if defined_once "$env_file" CLOUDAMQP_URL; then
    url="$(env_value "$env_file" CLOUDAMQP_URL)"
    password="$(url_password "$url")"
    check_value "$env_file CLOUDAMQP_URL" "$url" "$example_url"
    check_value "$env_file CLOUDAMQP_URL (password only)" "$password" "$(url_password "$example_url")" \
      "$(percent_decode "$password")"
  fi
  if defined_once "$env_file" POSTGRES_PASSWORD; then
    check_value "$env_file POSTGRES_PASSWORD" "$(env_value "$env_file" POSTGRES_PASSWORD)" "$example_postgres"
  fi
done

} >"$WORK/report"
wait

echo "Security audit (G6), diff base ${BASE}"
echo
echo "== Dependency audits =="
for index in "${!AUDIT_LABELS[@]}"; do
  summary="$(grep -E '^(found )?[0-9]+ .*vulnerabilit|^No known vulnerabilities|^Found [0-9]+ known' \
    "$WORK/$index.out" | tail -n 1)"
  if [[ -n "$summary" ]]; then
    echo "${AUDIT_LABELS[$index]} -> ${summary} (exit $(cat "$WORK/$index.status"))"
  else
    echo "${AUDIT_LABELS[$index]} -> NO RESULT: $(tail -n 1 "$WORK/$index.out") (exit $(cat "$WORK/$index.status"))"
    fail "this audit did not run"
  fi
done
cat "$WORK/report"

not_checked=""
if [[ ${#NOT_CHECKED[@]} -gt 0 ]]; then
  not_checked="$(printf ', %s' "${NOT_CHECKED[@]}")"
  not_checked="; NOT CHECKED: ${not_checked:2}"
fi

echo
if [[ $failed -ne 0 ]]; then
  echo "RESULT: FAIL (see the FAIL lines above${not_checked})"
  exit 1
fi
echo "RESULT: OK (every audit ran, every control and sample matched, none of the $searched values searched for was found${not_checked})"
