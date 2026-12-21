export interface PublishDeleteRulesPort {
  /** Publishes a delete_rules command. Resolves to the generated operation_id. */
  execute(ids: number[], userId: number): Promise<string>;
}
