import type { ReactElement } from 'react';
import { RuleMode, RuleType } from '@/config/rules';
import { API_FAILURE_TEXTS, RULE_MODE_LABELS, RULE_TYPE_LABELS } from '@/config/ui';
import { getHealth, getRules, type Rule } from '@/server/firewallApi';

const CELL = 'border-b border-slate-200 px-2 py-1';

function RuleCounts({ rules }: { readonly rules: readonly Rule[] }): ReactElement {
  return (
    <table className="self-start text-left">
      <caption className="sr-only">Number of rules by type and mode</caption>
      <thead>
        <tr>
          {['Type', 'Mode', 'Active', 'Inactive'].map(column => (
            <th key={column} scope="col" className={CELL}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Object.values(RuleType).flatMap(type =>
          Object.values(RuleMode).map(mode => {
            const matching = rules.filter(rule => rule.type === type && rule.mode === mode);
            const active = matching.filter(rule => rule.active).length;
            return (
              <tr key={`${type}-${mode}`}>
                <th scope="row" className={CELL}>
                  {RULE_TYPE_LABELS[type]}
                </th>
                <td className={CELL}>{RULE_MODE_LABELS[mode]}</td>
                <td className={CELL}>{active}</td>
                <td className={CELL}>{matching.length - active}</td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );
}

/** One request for the rules and one for the API's health. */
export async function RuleSummary(): Promise<ReactElement> {
  const [rules, health] = await Promise.all([getRules(), getHealth()]);
  return (
    <>
      {health.ok ? (
        <p>
          The API answers its health check. That does not show whether the message broker behind it
          can be reached.
        </p>
      ) : (
        <p>The API&apos;s health check failed. {API_FAILURE_TEXTS[health.failure.kind]}</p>
      )}
      {rules.ok ? (
        <RuleCounts rules={rules.data} />
      ) : (
        <p role="alert">{API_FAILURE_TEXTS[rules.failure.kind]}</p>
      )}
    </>
  );
}
