"""
Unit tests for the container entry point's database readiness wait.

No database and no container needed: `wait_for_database` only ever calls the factory it
is handed, so a fake that raises on cue exercises every branch. `retry_seconds=0`
throughout - the retry *delay* is not the behaviour under test, and sleeping for it would
make these the slowest tests in the suite for no added confidence.
"""

from typing import Any

import pytest
from sqlalchemy.exc import OperationalError

from domain.errors import ApplicationError
from main.__main__ import check_schema_is_current, expected_schema_head, wait_for_database


def _operational_error() -> OperationalError:
    # The real failure mode: psycopg cannot reach the host. Constructed directly rather
    # than provoked, so the test needs no unreachable address of its own.
    return OperationalError("SELECT 1", None, Exception("connection refused"))


class _FakeSession:
    def __init__(self, error: Exception | None) -> None:
        self._error = error

    def __enter__(self) -> "_FakeSession":
        return self

    def __exit__(self, *exc_info: Any) -> bool:
        return False

    def execute(self, statement: Any) -> None:
        if self._error is not None:
            raise self._error


class _FakeSessionFactory:
    """Yields a session per call, raising the next queued error (None = success)."""

    def __init__(self, errors: list[Exception | None]) -> None:
        self._errors = errors
        self.calls = 0

    def __call__(self) -> _FakeSession:
        error = self._errors[min(self.calls, len(self._errors) - 1)]
        self.calls += 1
        return _FakeSession(error)


def test_wait_for_database_returns_immediately_when_the_first_query_succeeds() -> None:
    factory = _FakeSessionFactory([None])

    wait_for_database(factory, max_attempts=5, retry_seconds=0)  # type: ignore[arg-type]

    assert factory.calls == 1


def test_wait_for_database_retries_until_the_database_becomes_reachable() -> None:
    # Two refusals then success - the compose race this retry loop exists for.
    factory = _FakeSessionFactory([_operational_error(), _operational_error(), None])

    wait_for_database(factory, max_attempts=5, retry_seconds=0)  # type: ignore[arg-type]

    assert factory.calls == 3


def test_wait_for_database_raises_database_unreachable_after_max_attempts() -> None:
    factory = _FakeSessionFactory([_operational_error()])

    with pytest.raises(ApplicationError) as excinfo:
        wait_for_database(factory, max_attempts=3, retry_seconds=0)  # type: ignore[arg-type]

    assert excinfo.value.code == "DATABASE_UNREACHABLE"
    assert factory.calls == 3


def test_wait_for_database_does_not_leak_driver_detail_into_the_error_message() -> None:
    # FIREWALL_RULES: never expose internal detail in a message a log consumer outside
    # the service would see. The driver's text can carry host and credential fragments.
    factory = _FakeSessionFactory([_operational_error()])

    with pytest.raises(ApplicationError) as excinfo:
        wait_for_database(factory, max_attempts=2, retry_seconds=0)  # type: ignore[arg-type]

    assert "connection refused" not in excinfo.value.message
    assert "SELECT 1" not in excinfo.value.message


class _FakeVersionSession(_FakeSession):
    def __init__(self, versions: list[str], error: Exception | None) -> None:
        super().__init__(error)
        self._versions = versions

    def __enter__(self) -> "_FakeVersionSession":
        return self

    def execute(self, statement: Any) -> Any:
        super().execute(statement)

        class _Result:
            def __init__(self, rows: list[str]) -> None:
                self._rows = rows

            def scalars(self) -> list[str]:
                return self._rows

        return _Result(self._versions)


def _version_factory(versions: list[str], error: Exception | None = None) -> Any:
    return lambda: _FakeVersionSession(versions, error)


def test_check_schema_is_current_passes_when_the_version_matches_the_head() -> None:
    check_schema_is_current(_version_factory(["0002_processed_operations"]), "0002_processed_operations")


def test_check_schema_is_current_refuses_an_older_version() -> None:
    with pytest.raises(ApplicationError) as raised:
        check_schema_is_current(_version_factory(["0001_baseline"]), "0002_processed_operations")
    assert raised.value.code == "DATABASE_SCHEMA_OUTDATED"
    assert "0002_processed_operations" in raised.value.message
    assert "alembic upgrade head" in raised.value.message


def test_check_schema_is_current_refuses_a_missing_alembic_version_table() -> None:
    factory = _version_factory([], _operational_error())
    with pytest.raises(ApplicationError) as raised:
        check_schema_is_current(factory, "0002_processed_operations")
    assert raised.value.code == "DATABASE_SCHEMA_OUTDATED"
    assert "connection refused" not in raised.value.message


def test_check_schema_is_current_refuses_an_unstamped_empty_table() -> None:
    with pytest.raises(ApplicationError) as raised:
        check_schema_is_current(_version_factory([]), "0002_processed_operations")
    assert raised.value.code == "DATABASE_SCHEMA_OUTDATED"


def test_check_schema_is_current_refuses_a_table_holding_the_head_and_another_row() -> None:
    # "Exact match" means exactly [head]: a stray second row is not a current schema.
    with pytest.raises(ApplicationError) as raised:
        check_schema_is_current(
            _version_factory(["0002_processed_operations", "0001_baseline"]), "0002_processed_operations"
        )
    assert raised.value.code == "DATABASE_SCHEMA_OUTDATED"


def test_expected_schema_head_reads_the_shipped_migrations() -> None:
    assert expected_schema_head() == "0002_processed_operations"
