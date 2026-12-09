from enum import StrEnum


class RuleMode(StrEnum):
    BLACKLIST = "blacklist"
    WHITELIST = "whitelist"


class RuleType(StrEnum):
    IP = "ip"
    DOMAIN = "domain"
    PORT = "port"


class RuleDirection(StrEnum):
    """Which side of a packet an IP rule matches; `any` is the pre-direction behaviour."""

    SRC = "src"
    DST = "dst"
    ANY = "any"


class CommandType(StrEnum):
    CREATE_RULES = "create_rules"
    DELETE_RULES = "delete_rules"
    SET_RULE_STATUS = "set_rule_status"
