'use client';

import { useRef, useState, type FormEvent, type ReactElement } from 'react';
import { isSecondClick, useWrite } from '@/components/rules/RuleWrites';
import { normalizeEntry, parseValues, splitValues } from '@/config/ruleValues';
import { MAX_VALUES_PER_REQUEST, RuleDirection, RuleMode, RuleType } from '@/config/rules';
import {
  NOT_ENFORCED_NOTE,
  RULE_DIRECTION_LABELS,
  RULE_MODE_LABELS,
  RULE_TYPE_LABELS,
  VALUE_HINTS,
} from '@/config/ui';
import { addRules } from '@/server/actions/rules';

const FIELD = 'rounded-md border border-slate-300 bg-white px-2 py-1';

interface ChoiceProps<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly labels: Readonly<Record<T, string>>;
  readonly onChange: (value: T) => void;
}

function Choice<T extends string>({
  label,
  value,
  labels,
  onChange,
}: ChoiceProps<T>): ReactElement {
  return (
    <label className="flex flex-col">
      {label}
      <select value={value} onChange={event => onChange(event.target.value as T)} className={FIELD}>
        {(Object.keys(labels) as T[]).map(key => (
          <option key={key} value={key}>
            {labels[key]}
          </option>
        ))}
      </select>
    </label>
  );
}

function duplicatesText(count: number): string {
  return count === 1 ? '1 duplicate is counted once.' : `${count} duplicates are counted once.`;
}

/** Why nothing can be sent, or `undefined` when everything is right. */
function problemOf(type: RuleType, text: string): string | undefined {
  const { values, invalid } = parseValues(type, text);
  if (invalid.length > 0) return `Wrong values: ${invalid.join(', ')}. ${VALUE_HINTS[type]}`;
  if (values.length === 0) return 'Enter at least one value.';
  return values.length > MAX_VALUES_PER_REQUEST
    ? `At most ${MAX_VALUES_PER_REQUEST} values can be added at once. You entered ${values.length}.`
    : undefined;
}

/** Offers only what the API takes: a direction for IPs only, and values that fit the type. */
export function AddRuleForm(): ReactElement {
  const { isPending, start } = useWrite();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [type, setType] = useState(RuleType.Ip);
  const [mode, setMode] = useState(RuleMode.Blacklist);
  const [direction, setDirection] = useState(RuleDirection.Any);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string>();
  const { duplicates } = parseValues(type, text);

  const changeType = (next: RuleType): void => {
    setType(next);
    setProblem(undefined);
    const entries = splitValues(text);
    const fitting = entries.filter(entry => normalizeEntry(next, entry) !== undefined);
    if (fitting.length < entries.length) setText(fitting.join('\n'));
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const found = problemOf(type, text);
    setProblem(found);
    if (found !== undefined) return;

    const { values } = parseValues(type, text);
    const input = type === RuleType.Ip ? { type, mode, direction, values } : { type, mode, values };
    const notes = duplicates > 0 ? [duplicatesText(duplicates)] : [];
    start(
      { values, send: () => addRules(input) },
      {
        notes,
        onAccepted: () => setText(''),
        returnFocus: () => textRef.current,
      }
    );
  };

  return (
    <form onSubmit={submit} aria-labelledby="add-rules" noValidate>
      <h2 id="add-rules" className="mb-2 text-lg font-semibold">
        Add rules
      </h2>
      <fieldset disabled={isPending} className="flex flex-col items-start gap-3">
        <div className="flex flex-wrap gap-3">
          <Choice label="Type" value={type} labels={RULE_TYPE_LABELS} onChange={changeType} />
          <Choice label="Mode" value={mode} labels={RULE_MODE_LABELS} onChange={setMode} />
          {type === RuleType.Ip && (
            <Choice
              label="Direction"
              value={direction}
              labels={RULE_DIRECTION_LABELS}
              onChange={setDirection}
            />
          )}
        </div>
        <label className="flex w-full max-w-xl flex-col">
          Values, separated by commas, spaces or new lines
          <textarea
            ref={textRef}
            rows={3}
            value={text}
            onChange={event => {
              setText(event.target.value);
              setProblem(undefined);
            }}
            aria-invalid={problem !== undefined}
            className={FIELD}
          />
        </label>
        {duplicates > 0 && <p>{duplicatesText(duplicates)}</p>}
        {(type === RuleType.Domain || mode === RuleMode.Whitelist) && <p>{NOT_ENFORCED_NOTE}</p>}
        {problem !== undefined && (
          <p role="alert" className="text-red-700">
            {problem}
          </p>
        )}
        <button
          type="submit"
          // Cancels the sending of the form.
          onClick={event => {
            if (isSecondClick(event)) event.preventDefault();
          }}
          className="rounded-md bg-slate-900 px-3 py-1 text-white disabled:opacity-50"
        >
          {isPending ? 'Sending…' : 'Add'}
        </button>
      </fieldset>
    </form>
  );
}
