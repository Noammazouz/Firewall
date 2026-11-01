"""
Task 4 acceptance-criteria proof: insert one firewall rule through the Python
application layer, verify it landed in PostgreSQL, then remove it.

Run from python-rule-service/, with the dev database up:
    python scripts/verify_task4.py
"""

import sys
from pathlib import Path

# Not a second, competing mechanism: pyproject.toml's `pythonpath = ["src", "tests"]`
# only takes effect inside a pytest session. This script runs as a plain
# `python scripts/verify_task4.py`, outside pytest entirely, so it still needs its
# own sys.path entry to import the bare `domain.x` / `main.x` module names.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

from sqlalchemy import delete

from adapters.outbound.persistence.models import RuleRow
from domain.enums import RuleMode
from domain.errors import ApplicationError
from main.app import bootstrap
from main.boundary import parse_ip_values
from main.logger import get_logger

# RFC 5737 TEST-NET-3 - reserved for documentation, never a real routable address,
# so it cannot collide with a rule an operator actually created.
_TEST_IP = "203.0.113.77"
# Seeded in the dev database (see ralph/fix_plan.md); reused, never deleted - this
# script only removes rows it inserts itself.
_SEEDED_USER_ID = 1


def main() -> int:
    app = bootstrap()
    logger = get_logger(__name__)
    print(f"Connecting to: {app.settings.DATABASE_URI_REDACTED}")

    with app.session_factory() as session:
        use_case = app.add_ip_rules_use_case(session)
        try:
            # save_many no longer commits - the transaction is the caller's (spec 13).
            with session.begin():
                inserted = use_case.execute(
                    parse_ip_values([_TEST_IP]), RuleMode.BLACKLIST, _SEEDED_USER_ID
                )
        except ApplicationError as error:
            logger.error("verify_task4.insert_failed", code=error.code, message=error.message)
            return 1

        if not inserted:
            logger.error("verify_task4.no_rows_inserted", value=_TEST_IP)
            print(
                f"No rule was inserted - a row for {_TEST_IP!r} may already exist "
                "from a previous run. Remove it manually and retry."
            )
            return 1

        rule = inserted[0]
        # The insert's transaction has already committed by this point, so the row outlives any
        # failure below. Cleanup therefore belongs in `finally`, not after the last
        # statement - otherwise a crash between here and the delete leaves test data
        # in the database. Anything added later must stay inside this `try`.
        try:
            print(f"Inserted rule: {rule}")
        finally:
            with session.begin():
                session.execute(delete(RuleRow).where(RuleRow.id == rule.id))
            print(f"Cleaned up rule id={rule.id}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
