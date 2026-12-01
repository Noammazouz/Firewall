import pytest
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from adapters.outbound.persistence.models import RuleRow
from adapters.outbound.persistence.postgres_rule_repository import PostgresRuleRepository
from domain.entities import FirewallRule
from domain.enums import RuleMode, RuleType
from domain.errors import ApplicationError

# RFC 5737 TEST-NET-3 - reserved, never a real routable address, so it cannot
# collide with a rule an operator actually created. Each test uses its own
# value so tests can run in any order without tripping each other's
# UniqueConstraint("user_id", "type", "value").
_IP_SAVE_MANY = "203.0.113.21"
_IP_FIND_DUPLICATE = "203.0.113.22"
_IP_FIND_DUPLICATE_ABSENT = "203.0.113.23"
_IP_UNIQUE_VIOLATION = "203.0.113.24"
_IP_USER_NOT_FOUND = "203.0.113.25"
_IP_BATCH_EXISTING = "203.0.113.45"  # spec 13 extra: beyond the .41-.44 it was assigned
_IP_BATCH_NEW = "203.0.113.46"
_PORT_TO_DOMAIN = 58080


def _new_rule(value: str | int, user_id: int, rule_type: RuleType = RuleType.IP) -> FirewallRule:
    return FirewallRule(
        id=None,  # not persisted yet - Postgres assigns the real id on insert
        user_id=user_id,
        type=rule_type,
        mode=RuleMode.BLACKLIST,
        value=value,
        active=True,
        expires_at=None,
    )


def _save_and_commit(
    session: Session, repository: PostgresRuleRepository, rules: list[FirewallRule]
) -> list[FirewallRule]:
    # save_many no longer commits - the caller's transaction owns that (spec 13). Setup only.
    saved = repository.save_many(rules)
    session.commit()
    return saved


def _delete_by_id(session: Session, rule_id: int) -> None:
    session.execute(delete(RuleRow).where(RuleRow.id == rule_id))
    session.commit()


def test_save_many_inserts_and_returns_rules_with_real_auto_generated_ids(
    db_session: Session, repository: PostgresRuleRepository, seeded_user_id: int
) -> None:
    inserted: list[FirewallRule] = []
    try:
        inserted = _save_and_commit(db_session, repository, [_new_rule(_IP_SAVE_MANY, seeded_user_id)])

        assert len(inserted) == 1
        assert inserted[0].id is not None
        assert isinstance(inserted[0].id, int)
        assert inserted[0].value == _IP_SAVE_MANY
        assert inserted[0].user_id == seeded_user_id
    finally:
        for rule in inserted:
            _delete_by_id(db_session, rule.id)


def test_find_duplicate_finds_an_existing_rule_and_returns_none_when_there_is_none(
    db_session: Session, repository: PostgresRuleRepository, seeded_user_id: int
) -> None:
    inserted: list[FirewallRule] = []
    try:
        inserted = _save_and_commit(
            db_session, repository, [_new_rule(_IP_FIND_DUPLICATE, seeded_user_id)]
        )

        found = repository.find_duplicate(RuleType.IP, _IP_FIND_DUPLICATE, seeded_user_id)
        assert found.is_some
        assert found.unwrap().id == inserted[0].id
        assert found.unwrap().value == _IP_FIND_DUPLICATE

        missing = repository.find_duplicate(RuleType.IP, _IP_FIND_DUPLICATE_ABSENT, seeded_user_id)
        assert missing.is_none
    finally:
        for rule in inserted:
            _delete_by_id(db_session, rule.id)


def test_saving_an_existing_rule_skips_it_without_raising_and_leaves_one_row(
    db_session: Session, repository: PostgresRuleRepository, seeded_user_id: int
) -> None:
    inserted: list[FirewallRule] = []
    try:
        inserted = _save_and_commit(
            db_session, repository, [_new_rule(_IP_UNIQUE_VIOLATION, seeded_user_id)]
        )

        again = repository.save_many([_new_rule(_IP_UNIQUE_VIOLATION, seeded_user_id)])
        db_session.commit()

        assert again == []
        count = db_session.scalar(
            select(func.count())
            .select_from(RuleRow)
            .where(
                RuleRow.user_id == seeded_user_id,
                RuleRow.type == "ip",
                RuleRow.value == _IP_UNIQUE_VIOLATION,
            )
        )
        assert count == 1
    finally:
        for rule in inserted:
            _delete_by_id(db_session, rule.id)


def test_a_batch_containing_an_existing_rule_inserts_only_the_new_ones(
    db_session: Session, repository: PostgresRuleRepository, seeded_user_id: int
) -> None:
    # The race the use case's find_duplicate pre-check cannot close: if the check passed and a
    # rival committed in between, a plain INSERT would fail the WHOLE batch. ON CONFLICT DO
    # NOTHING skips just the conflicting value (spec 13, plan ruling 7).
    inserted: list[FirewallRule] = []
    try:
        inserted = _save_and_commit(
            db_session, repository, [_new_rule(_IP_BATCH_EXISTING, seeded_user_id)]
        )

        saved = _save_and_commit(
            db_session,
            repository,
            [_new_rule(_IP_BATCH_EXISTING, seeded_user_id), _new_rule(_IP_BATCH_NEW, seeded_user_id)],
        )

        assert [rule.value for rule in saved] == [_IP_BATCH_NEW]
        inserted += saved
    finally:
        for rule in inserted:
            _delete_by_id(db_session, rule.id)


def test_rule_for_nonexistent_user_id_surfaces_as_user_not_found_error(
    repository: PostgresRuleRepository, nonexistent_user_id: int
) -> None:
    with pytest.raises(ApplicationError) as excinfo:
        repository.save_many([_new_rule(_IP_USER_NOT_FOUND, nonexistent_user_id)])
    assert excinfo.value.code == "USER_NOT_FOUND"


def test_to_domain_converts_a_ports_stored_string_back_to_an_int(
    db_session: Session, repository: PostgresRuleRepository, seeded_user_id: int
) -> None:
    inserted: list[FirewallRule] = []
    try:
        inserted = _save_and_commit(
            db_session,
            repository,
            [_new_rule(_PORT_TO_DOMAIN, seeded_user_id, rule_type=RuleType.PORT)],
        )

        assert inserted[0].value == _PORT_TO_DOMAIN
        assert isinstance(inserted[0].value, int)

        found = repository.find_duplicate(RuleType.PORT, str(_PORT_TO_DOMAIN), seeded_user_id)
        assert found.is_some
        assert found.unwrap().value == _PORT_TO_DOMAIN
        assert isinstance(found.unwrap().value, int)
    finally:
        for rule in inserted:
            _delete_by_id(db_session, rule.id)


def test_save_many_empty_list_returns_empty_without_touching_the_database(
    repository: PostgresRuleRepository,
) -> None:
    assert repository.save_many([]) == []
