export interface PublishSetRuleStatusPort {
  /** Publishes a set_rule_status command. Resolves to the generated operation_id. */
  execute(ids: number[], active: boolean, userId: number): Promise<string>;
}
