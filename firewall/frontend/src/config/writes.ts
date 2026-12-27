/** What the server actions take and return. Safe to import from client components. */
import type { RuleDirection, RuleMode, RuleType, RuleValue } from './rules';

export type AddRulesInput =
  | {
      readonly type: RuleType.Ip;
      readonly mode: RuleMode;
      readonly direction: RuleDirection;
      readonly values: readonly RuleValue[];
    }
  | {
      readonly type: RuleType.Domain | RuleType.Port;
      readonly mode: RuleMode;
      readonly values: readonly RuleValue[];
    };

export enum WriteStatus {
  /** The change is visible in the list. */
  Applied = 'applied',
  /** The API accepted it, but the list does not show it yet. */
  Pending = 'pending',
  /** Every value existed already, so nothing was sent. */
  Unchanged = 'unchanged',
  Failed = 'failed',
}

/** A value that was not sent because a rule with it exists. */
export interface ExistingRule {
  readonly value: RuleValue;
  readonly mode: RuleMode;
  readonly active: boolean;
  /** IP rules only. */
  readonly direction?: RuleDirection;
}

export type WriteResult =
  | {
      readonly status: WriteStatus.Applied | WriteStatus.Pending;
      readonly operationId: string;
      readonly existing: readonly ExistingRule[];
    }
  | { readonly status: WriteStatus.Unchanged; readonly existing: readonly ExistingRule[] }
  | { readonly status: WriteStatus.Failed; readonly text: string };
