_MAX_SHOWN = 64
_MAX_INT_BITS = 64  # an int this wide has at most 20 digits, far under the 64-char cap anyway


def bounded_repr(raw: object) -> str:
    """
    A value as it may appear in an error message: `repr`-escaped and capped.

    A rejected value came from a message producer and can be arbitrarily long or carry
    control characters (a newline would forge a log line). `repr` escapes those, the cap
    bounds the size. Spec 21's handler logs the error *code* only, as Project 8 does; this
    keeps the message itself safe for any other consumer of an ApplicationError.
    """
    # `repr` of an int with more than 4300 digits raises ValueError (CPython's int->str limit),
    # and `parse` must never raise: describe a huge int by its size instead of printing it.
    if isinstance(raw, int) and raw.bit_length() > _MAX_INT_BITS:
        return f"<int of {raw.bit_length()} bits>"
    text = repr(raw)
    return text if len(text) <= _MAX_SHOWN else f"{text[:_MAX_SHOWN]}..."
