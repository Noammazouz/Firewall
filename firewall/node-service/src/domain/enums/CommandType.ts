/**
 * The three command families Node publishes and Python applies (Project 9, plan ruling 6).
 *
 * The values are the wire spelling of `command_type`, byte-identical to `CommandType` in
 * python-rule-service/src/domain/enums.py. The routing table in `main/env.ts` is keyed by this
 * type, so a command's routing key is always derived from its type, never from request input.
 *
 * An `as const` object plus its value union rather than a TS `enum` (spec 22 §1 allows either):
 * a string enum member is nominal, so the plain JSON literal `'create_rules'` - which is what
 * the contract files and the existing tests spell - would not be assignable to it.
 */
export const CommandType = {
  CREATE_RULES: 'create_rules',
  DELETE_RULES: 'delete_rules',
  SET_RULE_STATUS: 'set_rule_status',
} as const;

export type CommandType = (typeof CommandType)[keyof typeof CommandType];

/** Every command type, in declaration order - for exhaustive tables and tests. */
export const ALL_COMMAND_TYPES: readonly CommandType[] = Object.values(CommandType);
