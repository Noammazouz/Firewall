import re
from dataclasses import dataclass
from typing import ClassVar, Self

from option import Err, Ok, Result

from domain.enums import RuleType
from domain.errors import ApplicationError, ErrorCode
from domain.value_objects._bounded import bounded_repr

# Same rule as the Node service's Domain (node-service/src/domain/value-objects/Domain.ts): at
# least one dot; every label is 1-63 letters, digits or hyphens and neither starts nor ends with
# a hyphen; the last label is not only digits, so nothing shaped like an IPv4 address is a
# domain. Checked label by label, so the time grows linearly with the input. The cross-language
# contract (ruling 10) proves the two services accept the same set.
_LABEL_PATTERN = re.compile(r"[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?")
_DIGITS_ONLY_PATTERN = re.compile(r"[0-9]+")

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
    labels = trimmed.split(".")
    # fullmatch, not match: Python's `$` would also accept a trailing newline.
    return (
        len(labels) > 1
        and all(_LABEL_PATTERN.fullmatch(label) for label in labels)
        and not _DIGITS_ONLY_PATTERN.fullmatch(labels[-1])
    )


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
