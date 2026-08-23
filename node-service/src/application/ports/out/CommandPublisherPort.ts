import { RuleMode } from '../../../domain/enums/RuleMode';

/** A list that is statically guaranteed to hold at least one element. */
export type NonEmptyList<T> = [T, ...T[]];

/**
 * The command Node publishes and Python consumes. `user_id` inside `payload` is a
 * deliberate deviation from the brief's printed contract (plan ruling 2): `rules.user_id`
 * is a NOT NULL foreign key, and Node already holds the value from the `X-User-Id` header.
 */
export interface CreateRulesCommand {
  readonly operation_id: string;
  readonly command_type: 'create_rules';
  readonly payload: {
    readonly type: 'ip';
    readonly mode: RuleMode;
    readonly values: NonEmptyList<string>;
    readonly user_id: number;
  };
}

export interface CommandPublisherPort {
  publish(command: CreateRulesCommand): Promise<void>;
}
