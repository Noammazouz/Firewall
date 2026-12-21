from domain.errors import ApplicationError, ErrorCode


def test_a_code_compares_equal_to_its_string_so_existing_assertions_hold() -> None:
    assert ErrorCode.INVALID_IPV4 == "INVALID_IPV4"
    assert ApplicationError(code=ErrorCode.INVALID_IPV4, message="m").code == "INVALID_IPV4"


def test_every_new_code_this_phase_names_exists() -> None:
    for name in ("INVALID_DOMAIN", "INVALID_PORT", "EMPTY_IDS", "INVALID_RULE_ID", "RULES_NOT_FOUND"):
        assert ErrorCode(name).value == name
