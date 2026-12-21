from uuid import UUID

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from adapters.outbound.persistence.models import ProcessedOperationRow
from domain.enums import CommandType


class PostgresProcessedOperationRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def record_if_new(self, operation_id: UUID, command_type: CommandType) -> bool:
        # The caller's transaction owns commit and rollback. ON CONFLICT DO NOTHING makes a
        # concurrent insert of the same id block until the first transaction settles, then
        # return no row - which is exactly "already recorded".
        stmt = (
            insert(ProcessedOperationRow)
            .values(operation_id=operation_id, command_type=command_type.value)
            .on_conflict_do_nothing(index_elements=["operation_id"])
            .returning(ProcessedOperationRow.operation_id)
        )
        return self._session.execute(stmt).scalar_one_or_none() is not None
