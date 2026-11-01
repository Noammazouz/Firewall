from enum import StrEnum


class RuleMode(StrEnum):
    BLACKLIST = "blacklist"
    WHITELIST = "whitelist"


class RuleType(StrEnum):
    IP = "ip"
    DOMAIN = "domain"
    PORT = "port"


class CommandType(StrEnum):
    CREATE_RULES = "create_rules"
