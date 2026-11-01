from typing import Protocol
from uuid import UUID

from domain.enums import CommandType


class ProcessedOperationRepositoryPort(Protocol):
    def record_if_new(self, operation_id: UUID, command_type: CommandType) -> bool:
        """
        Records the operation_id and returns True, or returns False if it was already recorded.

        Must run inside the caller's transaction and never commits: the row only becomes
        permanent if the rule mutation that follows it commits too.
        """
        ...
