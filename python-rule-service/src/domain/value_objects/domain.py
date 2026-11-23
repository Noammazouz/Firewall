import re
from dataclasses import dataclass
from typing import ClassVar, Self

from option import Err, Ok, Result

from domain.enums import RuleType
from domain.errors import ApplicationError, ErrorCode
from domain.value_objects._bounded import bounded_repr

# Same rule as the Node service's Domain (node-service/src/domain/value-objects/Domain.ts):
# 1-63 chars per label, no leading/trailing hyphen on the first label, at least one dot.
# Node's pattern is ported with the repeated group made non-capturing (identical matches, no
# per-repetition capture bookkeeping on a 100 000-character input), so the two services accept
# exactly the same set - the cross-language contract (ruling 10) is what proves it.
_DOMAIN_PATTERN = re.compile(r"(?!-)[a-zA-Z0-9-]{1,63}(?<!-)(?:\.[a-zA-Z0-9-]{1,63})+")

# ECMAScript WhiteSpace + LineTerminator (ECMA-262 section 12.2 and 12.3): exactly what
# JavaScript's String.prototype.trim() removes - which Node's Domain uses. Python's
# str.strip() differs (it also strips U+001C-U+001F and U+0085, and does not strip U+FEFF),
# so using it would let the two services disagree on the same input.
_JS_WHITESPACE = (
    "\u0009\u000b\u000c\u0020\u00a0\ufeff"  # TAB, VT, FF, SP, NBSP, ZWNBSP (BOM)
    "\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"  # Zs
    "\u202f\u205f\u3000"  # Zs
    "\u000a\u000d\u2028\u2029"  # LF, CR, LS, PS (LineTerminator)
)


def _js_trim(text: str) -> str:
    return text.strip(_JS_WHITESPACE)


def _is_valid(trimmed: str) -> bool:
    if not trimmed:
        return False
    if "://" in trimmed or "/" in trimmed or ":" in trimmed:
        return False
    # fullmatch, not match: Python's `$` would also accept a trailing newline.
    return bool(_DOMAIN_PATTERN.fullmatch(trimmed))


@dataclass(frozen=True)
class Domain:
    """A syntactically valid domain name, stored trimmed and lower-cased."""

    rule_type: ClassVar[RuleType] = RuleType.DOMAIN

    value: str

    def __post_init__(self) -> None:
        # A guard against bugs: parse() builds normalised values, so anything else
        # reaching the constructor is a programming error. Raises, never returns.
        if self.value != _js_trim(self.value).lower() or not _is_valid(self.value):
            raise ApplicationError(code=ErrorCode.INVALID_DOMAIN, message="Invalid domain.")

    @classmethod
    def parse(cls, raw: str) -> Result[Self, ApplicationError]:
        """The expected-failure entry point: raw text -> a Domain, or an Err. Never raises."""
        trimmed = _js_trim(raw)
        if not _is_valid(trimmed):
            return Err(
                ApplicationError(
                    code=ErrorCode.INVALID_DOMAIN,
                    message=(
                        f"Invalid domain: {bounded_repr(raw)}. "
                        "Must not include protocol, path, or port."
                    ),
                )
            )
        return Ok(cls(trimmed.lower()))

    @classmethod
    def parse_trimmed(cls, raw: str) -> Result[Self, ApplicationError]:
        """
        Like `parse`, but surrounding whitespace is an error instead of being trimmed.

        For queue messages: Node's Zod schema trims every domain *before* publishing, so a
        message that still carries surrounding whitespace was not produced by our publisher -
        the same reasoning as the strict contract models (spec 19). `parse` stays equal to
        Node's `Domain` (cross-language contract, ruling 10); this is the stricter message rule.
        """
        if _js_trim(raw) != raw:
            return Err(
                ApplicationError(
                    code=ErrorCode.INVALID_DOMAIN,
                    message=f"Invalid domain: {bounded_repr(raw)}. Must not have surrounding whitespace.",
                )
            )
        return cls.parse(raw)

    def __str__(self) -> str:
        return self.value
