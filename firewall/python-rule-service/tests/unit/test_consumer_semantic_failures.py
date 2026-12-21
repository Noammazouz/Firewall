"""
Spec 24, brief Task 5 bullet 4: "Expected semantic failures are structured and do not terminate the
consumer." Driven through the consumer's own callback (`RabbitMqConsumer._on_message`) with the real
handler, the real use cases and in-memory fakes - no broker, no database.

The sequence RULES_NOT_FOUND -> INVALID_MESSAGE -> INVALID_DOMAIN -> a valid create runs on ONE consumer
instance: each failure must be nacked without requeue with a structured log line, the last message must
still be applied, and the consumer must not have paused, cancelled its tag or stopped in between.
"""

import asyncio
import json
from contextlib import nullcontext
from typing import Any, cast
from uuid import UUID, uuid4

from structlog.testing import capture_logs

from adapters.inbound.rabbitmq.consumer import RabbitMqConsumer
from adapters.inbound.rabbitmq.dispatch import CommandUseCases
from application.use_cases.add_rules_use_case import AddRulesUseCase
from application.use_cases.apply_create_rules_command_use_case import ApplyCreateRulesCommandUseCase
from application.use_cases.apply_delete_rules_command_use_case import ApplyDeleteRulesCommandUseCase
from application.use_cases.apply_set_rule_status_command_use_case import ApplySetRuleStatusCommandUseCase
from fixtures.fake_processed_operation_repository import FakeProcessedOperationRepository
from fixtures.fake_rule_repository import FakeRuleRepository
from fixtures.fake_session import FakeSession, as_session


class _Message:
    """Records how the message was settled; satisfies the handler's IncomingMessage."""

    def __init__(self, body: bytes, command_type: str) -> None:
        self.body = body
        self.routing_key: str | None = f"test.{command_type}"
        self.redelivered = False
        self.ack_calls = 0
        self.nack_calls: list[bool] = []

    async def ack(self) -> None:
        self.ack_calls += 1

    async def nack(self, multiple: bool = False, requeue: bool = True) -> None:
        self.nack_calls.append(requeue)


class _Queue:
    """Fails the test if the consumer cancels its tag (the pause path) - semantic failures must not."""

    def __init__(self) -> None:
        self.cancelled: list[str] = []

    async def cancel(self, consumer_tag: str) -> None:
        self.cancelled.append(consumer_tag)


def _body(operation_id: UUID, command_type: str, payload: dict[str, Any]) -> bytes:
    return json.dumps({"operation_id": str(operation_id), "command_type": command_type, "payload": payload}).encode()


def test_semantic_failures_are_nacked_with_structured_logs_and_the_consumer_keeps_consuming() -> None:
    repository = FakeRuleRepository()
    ledger = FakeProcessedOperationRepository()
    use_cases = CommandUseCases(
        create_rules=lambda session: ApplyCreateRulesCommandUseCase(ledger, AddRulesUseCase(repository)),
        delete_rules=lambda session: ApplyDeleteRulesCommandUseCase(ledger, repository),
        set_rule_status=lambda session: ApplySetRuleStatusCommandUseCase(ledger, repository),
    )
    consumer = RabbitMqConsumer(
        url="amqp://u:p@127.0.0.1:1/v",
        url_redacted="amqp://u:****@127.0.0.1:1/v",
        queue_name="test.queue",
        session_factory=lambda: nullcontext(as_session(FakeSession())),
        use_cases=use_cases,
        expected_routing_key=lambda command_type: f"test.{command_type.value}",
        database_probe=lambda: True,
    )
    queue = _Queue()
    consumer._queue = cast(Any, queue)
    consumer._consumer_tag = "tag-1"

    not_found_op, invalid_op, domain_op, good_op = uuid4(), uuid4(), uuid4(), uuid4()
    messages = [
        # RULES_NOT_FOUND: a delete of an id that does not exist.
        (_Message(_body(not_found_op, "delete_rules", {"ids": [999], "user_id": 1}), "delete_rules"), not_found_op),
        # INVALID_MESSAGE: an empty ids list fails the Pydantic model; the operation_id is still readable.
        (_Message(_body(invalid_op, "delete_rules", {"ids": [], "user_id": 1}), "delete_rules"), invalid_op),
        # INVALID_DOMAIN: a well-formed message whose value fails the domain value object.
        (
            _Message(
                _body(domain_op, "create_rules", {"type": "domain", "mode": "blacklist", "values": ["localhost"], "user_id": 1}),
                "create_rules",
            ),
            domain_op,
        ),
        # A valid create: still applied after three failures.
        (
            _Message(
                _body(good_op, "create_rules", {"type": "ip", "mode": "blacklist", "values": ["203.0.113.90"], "user_id": 1}),
                "create_rules",
            ),
            good_op,
        ),
    ]

    logs_per_message: list[list[dict[str, Any]]] = []
    for message, _ in messages:
        with capture_logs() as logs:
            asyncio.run(consumer._on_message(cast(Any, message)))
        logs_per_message.append(logs)

    # The three semantic failures: nacked without requeue, never acked, one structured line with a code.
    for (message, operation_id), expected_code, logs in zip(
        messages[:3], ("RULES_NOT_FOUND", "INVALID_MESSAGE", "INVALID_DOMAIN"), logs_per_message[:3], strict=True
    ):
        assert (message.ack_calls, message.nack_calls) == (0, [False]), expected_code
        coded = [entry for entry in logs if entry.get("code") == expected_code]
        assert len(coded) == 1, (expected_code, logs)
        assert coded[0]["event"] == "message.rejected"
        # operation_id only where it was read before the failure: all three messages carried a valid one.
        assert coded[0].get("operation_id") == str(operation_id), expected_code

    # command_type is logged where known (it is a closed enum member, never a client string).
    assert [entry.get("command_type") for entry in (next(e for e in logs if "code" in e) for logs in logs_per_message[:3])] == [
        "delete_rules",
        "delete_rules",
        "create_rules",
    ]

    # The last one is applied: acked once, one rule stored, and the ledger has exactly that operation.
    good_message, _ = messages[3]
    assert (good_message.ack_calls, good_message.nack_calls) == (1, [])
    assert [rule.value for rule in repository.stored] == ["203.0.113.90"]
    assert not [entry for entry in logs_per_message[3] if "code" in entry]

    # The consumer is still consuming: no pause scheduled, tag intact, no cancel, not stopping.
    assert consumer._pause_task is None
    assert consumer._consumer_tag == "tag-1"
    assert queue.cancelled == []
    assert consumer._stopping is False
