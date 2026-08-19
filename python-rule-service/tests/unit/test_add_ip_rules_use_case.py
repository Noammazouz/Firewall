import pytest

from application.use_cases.add_ip_rules_use_case import AddIpRulesUseCase
from domain.entities import FirewallRule
from domain.enums import RuleMode, RuleType
from domain.errors import ApplicationError
from fixtures.fake_rule_repository import FakeRuleRepository


def test_execute_stores_a_valid_rule_through_the_repository() -> None:
    repository = FakeRuleRepository()
    use_case = AddIpRulesUseCase(repository)

    result = use_case.execute(["203.0.113.10"], RuleMode.BLACKLIST, user_id=1)

    assert len(result) == 1
    assert result[0].value == "203.0.113.10"
    assert result[0].user_id == 1
    assert result[0].mode == RuleMode.BLACKLIST
    assert result[0].type == RuleType.IP
    assert repository.stored == result


def test_execute_skips_duplicates_within_the_same_batch() -> None:
    repository = FakeRuleRepository()
    use_case = AddIpRulesUseCase(repository)

    result = use_case.execute(
        ["203.0.113.10", "203.0.113.10"], RuleMode.BLACKLIST, user_id=1
    )

    assert len(result) == 1
    assert len(repository.stored) == 1


def test_execute_skips_duplicates_already_in_storage() -> None:
    existing = FirewallRule(
        id=1,
        user_id=1,
        type=RuleType.IP,
        mode=RuleMode.BLACKLIST,
        value="203.0.113.10",
        active=True,
        expires_at=None,
    )
    repository = FakeRuleRepository(stored=[existing])
    use_case = AddIpRulesUseCase(repository)

    result = use_case.execute(["203.0.113.10"], RuleMode.BLACKLIST, user_id=1)

    assert result == []
    assert repository.stored == [existing]


def test_execute_raises_on_invalid_ip_without_calling_the_repository() -> None:
    repository = FakeRuleRepository()
    use_case = AddIpRulesUseCase(repository)

    with pytest.raises(ApplicationError) as excinfo:
        use_case.execute(["not-an-ip"], RuleMode.BLACKLIST, user_id=1)

    assert excinfo.value.code == "INVALID_IPV4"
    assert repository.stored == []
