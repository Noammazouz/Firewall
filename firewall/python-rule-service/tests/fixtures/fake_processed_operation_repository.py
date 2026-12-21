from dataclasses import dataclass, field
from uuid import UUID

from domain.enums import CommandType


@dataclass
class FakeProcessedOperationRepository:
    """
    In-memory stand-in for ProcessedOperationRepositoryPort.

    Records every record_if_new() call, and answers False for an id it has seen before -
    the same contract as the real ON CONFLICT DO NOTHING insert.
    """

    calls: list[tuple[UUID, CommandType]] = field(default_factory=list)
    _seen: set[UUID] = field(default_factory=set)

    def record_if_new(self, operation_id: UUID, command_type: CommandType) -> bool:
        self.calls.append((operation_id, command_type))
        if operation_id in self._seen:
            return False
        self._seen.add(operation_id)
        return True
