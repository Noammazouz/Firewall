import { CommandType } from '../../../domain/enums/CommandType';
import { RuleMode } from '../../../domain/enums/RuleMode';
import { RuleDirection } from '../../../domain/enums/RuleDirection';

/** A list that is statically guaranteed to hold at least one element. */
export type NonEmptyList<T> = [T, ...T[]];

/**
 * The most `values` (a create) or `ids` (a delete / status change) one command may carry,
 * counted as sent - before any de-duplication or trimming. Mirrors `MAX_ITEMS_PER_COMMAND` in
 * python-rule-service/src/adapters/inbound/rabbitmq/messages.py (spec 21 review ruling,
 * 2026-12-01): Python rejects a longer list as INVALID_MESSAGE, so Node must answer 400 before
 * publishing rather than 202 a command Python will drop. The shared source of truth is the
 * five `contracts/commands/invalid/*_too_many*.json` files (101 items each); a test in each
 * service ties its constant to them.
 */
export const MAX_ITEMS_PER_COMMAND = 100;

/*
 * The commands Node publishes and Python consumes (plan ruling 6). Mirrors the Pydantic models
 * in python-rule-service/src/adapters/inbound/rabbitmq/messages.py - change one and the other
 * must change with it; contracts/commands/valid/*.json are examples both services accept.
 *
 * `user_id` inside `payload` is a deliberate deviation from the brief's printed contract (plan
 * ruling 2): `rules.user_id` is a NOT NULL foreign key, and Node already holds the value from
 * the `X-User-Id` header.
 */

/**
 * `create_rules` for IP rules - mirrors `CreateIpRulesPayload` in messages.py (and that class
 * points back here). `direction` is required: Node always sends it, the Zod default fills `any`
 * (plan ruling 4). Domain and port payloads have no such field - Python rejects it there.
 */
export interface CreateIpRulesPayload {
  readonly type: 'ip';
  readonly mode: RuleMode;
  readonly direction: RuleDirection;
  readonly values: Readonly<NonEmptyList<string>>;
  readonly user_id: number;
}

/** `create_rules` for domain rules - mirrors `CreateDomainRulesPayload`. Values are normalized. */
export interface CreateDomainRulesPayload {
  readonly type: 'domain';
  readonly mode: RuleMode;
  readonly values: Readonly<NonEmptyList<string>>;
  readonly user_id: number;
}

/** `create_rules` for port rules - mirrors `CreatePortRulesPayload`: integers, not strings. */
export interface CreatePortRulesPayload {
  readonly type: 'port';
  readonly mode: RuleMode;
  readonly values: Readonly<NonEmptyList<number>>;
  readonly user_id: number;
}

/** Discriminated on `type`, as Python's `CreateRulesPayload` is. */
export type CreateRulesPayload =
  CreateIpRulesPayload | CreateDomainRulesPayload | CreatePortRulesPayload;

/** Mirrors `CreateRulesMessage`. */
export interface CreateRulesCommand {
  readonly operation_id: string;
  readonly command_type: typeof CommandType.CREATE_RULES;
  readonly payload: CreateRulesPayload;
}

/** Mirrors `DeleteRulesMessage`. */
export interface DeleteRulesCommand {
  readonly operation_id: string;
  readonly command_type: typeof CommandType.DELETE_RULES;
  readonly payload: {
    readonly ids: Readonly<NonEmptyList<number>>;
    readonly user_id: number;
  };
}

/** Mirrors `SetRuleStatusMessage`. */
export interface SetRuleStatusCommand {
  readonly operation_id: string;
  readonly command_type: typeof CommandType.SET_RULE_STATUS;
  readonly payload: {
    readonly ids: Readonly<NonEmptyList<number>>;
    readonly active: boolean;
    readonly user_id: number;
  };
}

/** Discriminated on `command_type`, as Python's `RuleCommandMessage` is. */
export type RuleCommand = CreateRulesCommand | DeleteRulesCommand | SetRuleStatusCommand;

export interface CommandPublisherPort {
  /**
   * Publishes the command and resolves only once the broker has confirmed it AND routed it to a
   * queue (plan ruling 8). Rejects with ServiceUnavailableError otherwise.
   */
  publish(command: RuleCommand): Promise<void>;
}
