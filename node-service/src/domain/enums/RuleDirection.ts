/**
 * Which side of a connection an IP rule matches (plan ruling 4). Applies to IP rules only: Python
 * rejects a `direction` on domain and port commands, so Node never sends one there (ruling 5).
 * Mirrors `RuleDirection` in python-rule-service/src/domain/. `ANY` is the default.
 */
export enum RuleDirection {
  SRC = 'src',
  DST = 'dst',
  ANY = 'any',
}
