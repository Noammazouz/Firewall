"""
What happened to one message, and how a database error is classified.

Kept apart from handler.py so the table below lives next to the one function that encodes
half of it, and so the enum can be imported without pulling in the handler's dependencies.
"""

from enum import Enum

from sqlalchemy.exc import DBAPIError, InterfaceError, OperationalError, SQLAlchemyError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError


class MessageOutcome(str, Enum):
    APPLIED = "applied"
    DUPLICATE = "duplicate"
    REJECTED = "rejected"  # permanent -> nack(requeue=False)
    REQUEUED_TEMPORARY = "requeued_temporary"  # temporary -> nack(requeue=True), consumer pauses
    REQUEUED_UNEXPECTED = "requeued_unexpected"  # unexpected, first delivery -> nack(requeue=True)
    DROPPED_UNEXPECTED = "dropped_unexpected"  # unexpected, already redelivered -> nack(requeue=False)


def is_temporary_database_error(error: SQLAlchemyError) -> bool:
    """
    True when retrying the same message later could succeed, False when it never will.

    A malformed message will not become valid by retrying it; a database outage may pass.
    The whole handler classification (plan ruling 9), top to bottom:

    | Raised                                          | Outcome               | Broker call            |
    |-------------------------------------------------|-----------------------|------------------------|
    | ApplicationError (any code)                     | REJECTED              | nack(requeue=False)    |
    | SQLAlchemyError, temporary (this function)      | REQUEUED_TEMPORARY    | nack(requeue=True)     |
    | SQLAlchemyError, not temporary                  | REJECTED              | nack(requeue=False)    |
    | any other Exception, first delivery             | REQUEUED_UNEXPECTED   | nack(requeue=True)     |
    | any other Exception, already redelivered        | DROPPED_UNEXPECTED    | nack(requeue=False)    |
    | no error, use case reports "applied"/"duplicate"| APPLIED / DUPLICATE   | ack                    |

    Temporary: OperationalError (connection refused/lost, server shutting down),
    InterfaceError (driver lost the connection), the pool's TimeoutError (no connection
    became free), and any DBAPIError whose connection SQLAlchemy has marked invalidated.
    Everything else - IntegrityError, DataError, ProgrammingError, ... - is a statement the
    database understood and refused, so the same statement is refused again: not temporary.
    """
    if isinstance(error, (OperationalError, InterfaceError, PoolTimeoutError)):
        return True
    return isinstance(error, DBAPIError) and error.connection_invalidated
