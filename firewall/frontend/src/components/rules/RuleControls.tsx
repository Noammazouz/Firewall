'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
} from 'react';
import { focusIfLost, useWrite } from '@/components/rules/RuleWrites';
import type { RuleValue } from '@/config/rules';
import { deleteRule, setRuleActive } from '@/server/actions/rules';

interface RuleControlsProps {
  readonly id: number;
  readonly value: RuleValue;
  /** As the API says. The switch never shows a change that the API has not confirmed. */
  readonly active: boolean;
}

const BUTTON = 'rounded-md border border-slate-300 px-2 py-0.5 disabled:opacity-50';

/**
 * The second click of a double click, to be ignored. The first click on these controls can change the row, so the second
 * one lands on whatever is there now: Delete, Cancel, or the switch of another rule. A key press gives 0 clicks.
 */
function isSecondClick({ detail }: MouseEvent): boolean {
  return detail > 1;
}

/** The switch and the delete button of one rule. Both are disabled while a request of this rule runs. */
export function RuleControls({ id, value, active }: RuleControlsProps): ReactElement {
  const { isPending, start, focusResult } = useWrite();
  const [isConfirming, setConfirming] = useState(false);
  const switchRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const isCancelled = useRef(false);
  const isDeleting = useRef(false);

  useEffect(() => {
    if (isConfirming || !isCancelled.current) return;
    isCancelled.current = false;
    focusIfLost(deleteRef.current);
  }, [isConfirming]);

  // The row of a deleted rule goes away, before or after the request ends. In a microtask: the row is gone by then.
  useLayoutEffect(
    () => (): void => {
      if (isDeleting.current && focusResult) queueMicrotask(focusResult);
    },
    [focusResult]
  );

  return (
    <span className="flex flex-wrap items-center gap-2">
      <button
        ref={switchRef}
        type="button"
        role="switch"
        aria-checked={active}
        aria-label={`Rule ${value} active`}
        disabled={isPending}
        onClick={event => {
          if (isSecondClick(event)) return;
          isDeleting.current = false;
          start(
            { values: [value], send: () => setRuleActive({ id, active: !active }) },
            { returnFocus: () => switchRef.current }
          );
        }}
        className={`h-6 w-11 rounded-full p-0.5 disabled:opacity-50 ${active ? 'bg-slate-900' : 'bg-slate-500'}`}
      >
        {/* The knob. The State column says the same in words. */}
        <span
          aria-hidden="true"
          className={`block h-5 w-5 rounded-full bg-white ${active ? 'translate-x-5' : ''}`}
        />
      </button>
      {isConfirming ? (
        <span role="group" aria-label={`Delete rule ${value}?`} className="flex gap-2">
          <span>Delete rule {value}?</span>
          <button
            type="button"
            aria-label={`Yes, delete rule ${value}`}
            disabled={isPending}
            onClick={event => {
              if (isSecondClick(event)) return;
              setConfirming(false);
              isDeleting.current = true;
              start(
                { values: [value], send: () => deleteRule({ id }) },
                { returnFocus: () => deleteRef.current }
              );
            }}
            className={`${BUTTON} text-red-700`}
          >
            Delete
          </button>
          <button
            type="button"
            autoFocus
            onClick={event => {
              if (isSecondClick(event)) return;
              isCancelled.current = true;
              setConfirming(false);
            }}
            className={BUTTON}
          >
            Cancel
          </button>
        </span>
      ) : (
        <button
          ref={deleteRef}
          type="button"
          aria-label={`Delete rule ${value}`}
          title="Delete"
          disabled={isPending}
          onClick={event => {
            if (!isSecondClick(event)) setConfirming(true);
          }}
          className={BUTTON}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current">
            <path strokeWidth="2" d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13" />
          </svg>
        </button>
      )}
    </span>
  );
}
