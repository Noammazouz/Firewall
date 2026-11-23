_MAX_SHOWN = 64


def bounded_repr(raw: object) -> str:
    """
    A value as it may appear in an error message: `repr`-escaped and capped.

    A rejected value came from a message producer and can be arbitrarily long or carry
    control characters (a newline would forge a log line). `repr` escapes those, the cap
    bounds the size. Spec 21's handler logs the error *code* only, as Project 8 does; this
    keeps the message itself safe for any other consumer of an ApplicationError.
    """
    text = repr(raw)
    return text if len(text) <= _MAX_SHOWN else f"{text[:_MAX_SHOWN]}..."
