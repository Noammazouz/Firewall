"""
Python half of the cross-language contract (plan ruling 10). Node's half is
node-service/tests/unit/domain/valueObjectContract.test.ts; both read
contracts/value-object-cases.json, so a disagreement between the services turns one of them red.
"""

import json
from pathlib import Path
from typing import Any

import pytest

from domain.value_objects.domain import Domain
from domain.value_objects.ip_address import IPv4Address
from domain.value_objects.port import Port

_FILE = Path(__file__).resolve().parents[3] / "contracts" / "value-object-cases.json"
_CASES: dict[str, list[dict[str, Any]]] = json.loads(_FILE.read_text(encoding="utf-8"))


def _ids(cases: list[dict[str, Any]]) -> list[str]:
    return [f"{index}-{case['note']}" for index, case in enumerate(cases)]


def test_at_least_fifteen_cases_per_type() -> None:
    for name in ("ipv4", "domain", "port"):
        assert len(_CASES[name]) >= 15, name


@pytest.mark.parametrize("case", _CASES["ipv4"], ids=_ids(_CASES["ipv4"]))
def test_ipv4_matches_the_contract(case: dict[str, Any]) -> None:
    result = IPv4Address.parse(case["input"])
    assert result.is_ok is case["valid"]
    if case["valid"]:
        assert str(result.unwrap()) == case["normalized"]


@pytest.mark.parametrize("case", _CASES["domain"], ids=_ids(_CASES["domain"]))
def test_domain_matches_the_contract(case: dict[str, Any]) -> None:
    result = Domain.parse(case["input"])
    assert result.is_ok is case["valid"]
    if case["valid"]:
        assert str(result.unwrap()) == case["normalized"]


@pytest.mark.parametrize("case", _CASES["port"], ids=_ids(_CASES["port"]))
def test_port_matches_the_contract(case: dict[str, Any]) -> None:
    result = Port.parse(case["input"])
    assert result.is_ok is case["valid"]
    if case["valid"]:
        assert result.unwrap().value == case["normalized"]
