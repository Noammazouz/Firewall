#!/usr/bin/env bash
#
# Runs every test in the repo: node-service (Jest) + frontend (type check, Jest) + python-rule-service (pytest).
#
#   ./scripts/test-all.sh
#
# Lives at the repo root rather than in node-service/package.json deliberately - the
# same reasoning as decision log #8 in docs/plans/pdf-compliance-plan.md: this
# orchestrates independent toolchains plus Postgres, so requiring npm to invoke it
# would make a Node package manager a prerequisite for running Python tests.
#
# Starts the dev database if it is not already up, because 40 of the Python tests are
# integration tests against real Postgres by design (Project 6 Task 5). The container is
# left running afterwards - stopping something the caller may have started themselves
# would be a surprise, and starting it is cheap to undo.

set -uo pipefail   # deliberately NOT -e: a failing suite must not abort the run before
                   # the others get to report. Exit status is accumulated instead.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

COMPOSE=(docker compose --env-file .env.dev -f docker-compose.dev.yml)
PYTHON="python-rule-service/venv/Scripts/python.exe"
[[ -x "$PYTHON" ]] || PYTHON="python-rule-service/venv/bin/python"   # non-Windows layout

node_status=0
frontend_status=0
python_status=0

banner() { printf '\n\033[1m=== %s ===\033[0m\n' "$1"; }

# ---- Node: 633 tests, needs no database ----------------------------------------------
banner "node-service (Jest)"
( cd node-service && npm test ) || node_status=$?

# ---- Front end: type check, then 486 tests; needs no database and no API ----------------
banner "frontend (tsc, Jest)"
( cd frontend && npm run typecheck && npm test ) || frontend_status=$?

# ---- Database: required by the 40 Python integration tests ----------------------------
banner "dev database"
if "${COMPOSE[@]}" ps --status running --format '{{.Service}}' 2>/dev/null | grep -qx db; then
  echo "already running"
else
  echo "not running - starting it"
  "${COMPOSE[@]}" up -d db || { echo "could not start the database" >&2; exit 1; }
fi

# pg_isready rather than a fixed sleep: the container reports "running" the moment the
# process starts, which is well before Postgres accepts connections. Polling turns a
# guessed delay into an observed condition.
printf 'waiting for postgres'
for _ in $(seq 1 30); do
  if "${COMPOSE[@]}" exec -T db pg_isready -q 2>/dev/null; then echo " - ready"; break; fi
  printf '.'
  sleep 1
done
if ! "${COMPOSE[@]}" exec -T db pg_isready -q 2>/dev/null; then
  echo " - TIMED OUT" >&2
  echo "Postgres did not accept connections in 30s. Integration tests would hang, not fail." >&2
  exit 1
fi

# ---- Python: 669 tests (629 unit + 40 integration) --------------------------------------
# Settings reads os.environ and its model_config points at a literal .env that does not
# exist here, so both env files must be in the process before pytest starts. Without
# this the integration tests fail on config validation, which looks nothing like the
# database problem a reader would assume. Subshell so the exports do not leak.
banner "python-rule-service (pytest)"
(
  set -a
  # shellcheck disable=SC1091
  source .env.dev                      # shared POSTGRES_* credentials
  # shellcheck disable=SC1091
  source python-rule-service/.env.dev  # this service's ENV/LOG_LEVEL/DB location
  set +a
  cd python-rule-service
  # Type gate first (Project 9, plan ruling 19): strict mypy over src/, needs no database.
  "../$PYTHON" -m mypy src || exit $?
  "../$PYTHON" -m pytest
) || python_status=$?

# ---- Summary -------------------------------------------------------------------------
banner "summary"
[[ $node_status -eq 0 ]]   && echo "  node-service          PASS" || echo "  node-service          FAIL (exit $node_status)"
[[ $frontend_status -eq 0 ]] && echo "  frontend              PASS" || echo "  frontend              FAIL (exit $frontend_status)"
[[ $python_status -eq 0 ]] && echo "  python-rule-service   PASS" || echo "  python-rule-service   FAIL (exit $python_status)"

if [[ $node_status -ne 0 || $frontend_status -ne 0 || $python_status -ne 0 ]]; then
  echo
  echo "One or more suites failed."
  exit 1
fi

echo
echo "All suites passed."
