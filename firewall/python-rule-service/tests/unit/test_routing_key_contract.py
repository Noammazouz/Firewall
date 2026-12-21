"""
Cross-language routing contract (Project 9, spec 22 section 2, plan ruling 7).

contracts/routing-keys.json is the one mapping from command type to routing-key suffix.
This test and node-service/tests/unit/main/routingKeysContract.test.ts each assert their
own service's table equals the file, so the publisher and the consumer cannot disagree
about a key - a disagreement would mean a command published under a key the consumer
rejects, or one no queue is bound to.
"""

import json
from pathlib import Path

from domain.enums import CommandType
from main.settings import ROUTING_SUFFIXES

_CONTRACT = Path(__file__).resolve().parents[3] / "contracts" / "routing-keys.json"


def _load_contract() -> dict[str, str]:
    loaded: object = json.loads(_CONTRACT.read_text(encoding="utf-8"))
    assert isinstance(loaded, dict)
    return {str(key): str(value) for key, value in loaded.items()}


def test_routing_suffixes_equal_the_shared_contract_file() -> None:
    assert {command_type.value: suffix for command_type, suffix in ROUTING_SUFFIXES.items()} == (
        _load_contract()
    )


def test_the_contract_file_names_every_command_type_and_nothing_else() -> None:
    assert sorted(_load_contract()) == sorted(member.value for member in CommandType)
