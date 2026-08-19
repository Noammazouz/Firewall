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
from main.__main__ import wait_for_database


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
