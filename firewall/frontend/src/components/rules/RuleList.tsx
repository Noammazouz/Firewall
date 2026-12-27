import type { ReactElement, ReactNode } from 'react';
import { RuleControls } from '@/components/rules/RuleControls';
import { tabHref } from '@/config/navigation';
import { RuleType } from '@/config/rules';
import {
  API_FAILURE_TEXTS,
  PORT_DIRECTION_LABEL,
  RULE_DIRECTION_LABELS,
  RULE_MODE_LABELS,
  RULE_TYPE_LABELS,
} from '@/config/ui';
import { getRules, type Rule } from '@/server/firewallApi';

const COLUMNS = ['ID', 'Value', 'Type', 'Mode', 'Direction', 'State', 'Expires'] as const;
const NONE = '—';

function directionText(rule: Rule): string {
  if (rule.type === RuleType.Ip) return RULE_DIRECTION_LABELS[rule.direction];
  return rule.type === RuleType.Port ? PORT_DIRECTION_LABEL : NONE;
}

/** `2027-01-01T00:00:00.000Z` as `2027-01-01 00:00 UTC`: the same on every server, whatever its time zone. */
function expiryText(expiresAt: string | null): string {
  return expiresAt === null ? NONE : `${expiresAt.slice(0, 16).replace('T', ' ')} UTC`;
}

/** The State cell holds the rule's controls: the switch says the state, and a delete button stands next to it. */
function cellsOf(rule: Rule): readonly ReactNode[] {
  return [
    rule.id,
    rule.value,
    RULE_TYPE_LABELS[rule.type],
    RULE_MODE_LABELS[rule.mode],
    directionText(rule),
    <RuleControls key="controls" id={rule.id} value={rule.value} active={rule.active} />,
    expiryText(rule.expiresAt),
  ];
}

/** The stored rules, newest first. */
export async function RuleList(): Promise<ReactElement> {
  const result = await getRules();
  if (!result.ok) {
    return (
      <div role="alert">
        <p>{API_FAILURE_TEXTS[result.failure.kind]}</p>
        {/* A full page load, not `Link`: it has to read the API again. */}
        <a href={tabHref('rules')} className="underline">
          Try again
        </a>
      </div>
    );
  }
  if (result.data.length === 0) return <p>No rules are stored yet.</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="sr-only">Stored rules, newest first</caption>
        <thead>
          <tr>
            {COLUMNS.map(column => (
              <th key={column} scope="col" className="border-b border-slate-300 px-2 py-1">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...result.data]
            .sort((a, b) => b.id - a.id)
            .map(rule => (
              <tr key={rule.id}>
                {cellsOf(rule).map((cell, index) => (
                  <td key={COLUMNS[index]} className="border-b border-slate-200 px-2 py-1">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
