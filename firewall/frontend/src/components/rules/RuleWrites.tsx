'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type MouseEvent,
  type ReactElement,
} from 'react';
import { tabHref } from '@/config/navigation';
import type { RuleValue } from '@/config/rules';
import { RULE_DIRECTION_LABELS, RULE_MODE_LABELS, PAGE_SERVER_TEXT } from '@/config/ui';
import { WriteStatus, type ExistingRule, type WriteResult } from '@/config/writes';

interface Write {
  /** The values of the rules it is about. The message names them. */
  readonly values: readonly RuleValue[];
  readonly send: () => Promise<WriteResult>;
}

interface Writes {
  /** Removes the result and the failure of the write before. */
  readonly clear: () => void;
  /** Runs one write and announces how it ended. Resolves to `false` when it failed, so the form keeps its input. */
  readonly run: (write: Write, notes: readonly string[]) => Promise<boolean>;
  /** For a control that is gone with its rule: the focus goes to the result, if the browser dropped it. */
  readonly focusResult: () => void;
}

const WriteContext = createContext<Writes | undefined>(undefined);

/** A browser drops the focus when its element is disabled or removed. A user who moved on keeps theirs. */
export function focusIfLost(target: HTMLElement | null | undefined): void {
  const active = document.activeElement;
  if (active === null || active === document.body) target?.focus();
}

/**
 * The second click of a double click, or a later one, to be ignored. The first click can change what is under the pointer
 * (Delete, Cancel, the switch of another rule), and it can have been refused already, so that Add would send again.
 * A key press gives 0 clicks.
 */
export function isSecondClick({ detail }: MouseEvent): boolean {
  return detail > 1;
}

interface WriteOptions {
  readonly notes?: readonly string[];
  /** Called when the write did not fail. */
  readonly onAccepted?: () => void;
  /** Where the focus goes back to when the write has ended. */
  readonly returnFocus: () => HTMLElement | null;
}

interface OwnWrite {
  readonly isPending: boolean;
  readonly start: (write: Write, options: WriteOptions) => void;
  readonly focusResult: (() => void) | undefined;
}

/** The writes of one form or one rule: `isPending` is `true` while its own request runs. */
export function useWrite(): OwnWrite {
  const writes = useContext(WriteContext);
  const [isPending, startTransition] = useTransition();
  const returnTo = useRef<WriteOptions['returnFocus']>(undefined);

  // After the render that enables the controls again: a disabled element takes no focus.
  useEffect(() => {
    if (isPending) return;
    focusIfLost(returnTo.current?.());
    returnTo.current = undefined;
  }, [isPending]);

  const start: OwnWrite['start'] = (write, { notes = [], onAccepted, returnFocus }) => {
    // Outside the transition: inside it, React would show the cleared regions only when the write has ended.
    writes?.clear();
    returnTo.current = returnFocus;
    startTransition(async () => {
      if (await writes?.run(write, notes)) onAccepted?.();
    });
  };

  return { isPending, start, focusResult: writes?.focusResult };
}

/** What a message is about: the rule, or how many values when there are several. */
function subjectOf(values: readonly RuleValue[]): string {
  return values.length === 1 ? `Rule ${values[0]}` : `${values.length} values`;
}

interface Announcement {
  /** New for every result, so that a screen reader also reads a result equal to the one before. */
  readonly id: number;
  readonly lines: readonly string[];
  readonly showsRefresh: boolean;
}

function existingText({ value, mode, active, direction }: ExistingRule): string {
  const details = [
    RULE_MODE_LABELS[mode].toLowerCase(),
    ...(direction ? [`direction ${RULE_DIRECTION_LABELS[direction]}`] : []),
    ...(active ? [] : ['inactive']),
  ];
  return `${value} already exists as ${details.join(', ')}. It was not changed.`;
}

function announcementOf(
  result: Exclude<WriteResult, { status: WriteStatus.Failed }>,
  values: readonly RuleValue[]
): Omit<Announcement, 'id'> {
  const existing = result.existing.map(existingText);
  if (result.status === WriteStatus.Unchanged) return { lines: existing, showsRefresh: false };
  const isPending = result.status === WriteStatus.Pending;
  // Values that exist already were not sent, and have a line of their own.
  const sent = values.filter(value => !result.existing.some(rule => rule.value === value));
  const outcome = isPending
    ? `accepted, but not applied yet. Operation ID: ${result.operationId}`
    : 'applied.';
  return { lines: [`${subjectOf(sent)}: ${outcome}`, ...existing], showsRefresh: isPending };
}

/**
 * Holds the one place where results are announced. It is outside the list, so that the message of a deleted rule stays
 * when its row is gone. Both regions are always there: a screen reader reads what appears inside them.
 *
 * They share a box whose height never changes, and a longer message scrolls inside it. Otherwise the list would move when
 * a message comes or goes, and the second click of a double click would land on the switch of another rule.
 */
export function RuleWrites({ children }: { readonly children: React.ReactNode }): ReactElement {
  const [announcement, setAnnouncement] = useState<Announcement>();
  const [failure, setFailure] = useState<{ readonly id: number; readonly text: string }>();
  const resultRef = useRef<HTMLDivElement>(null);
  const lastId = useRef(0);

  const writes = useMemo<Writes>(() => {
    const fail = (text: string): false => {
      setFailure({ id: ++lastId.current, text });
      return false;
    };
    return {
      clear: (): void => {
        setAnnouncement(undefined);
        setFailure(undefined);
      },
      run: async ({ values, send }, notes): Promise<boolean> => {
        let result: WriteResult;
        try {
          result = await send();
        } catch {
          // Not hidden: the user gets the text. The action did not answer (no network, or the request was refused),
          // and the browser has no logger of its own.
          return fail(`${subjectOf(values)}: ${PAGE_SERVER_TEXT}`);
        }
        if (result.status === WriteStatus.Failed) {
          return fail(`${subjectOf(values)}: ${result.text}`);
        }
        const { lines, showsRefresh } = announcementOf(result, values);
        setAnnouncement({ id: ++lastId.current, lines: [...lines, ...notes], showsRefresh });
        return true;
      },
      focusResult: (): void => focusIfLost(resultRef.current),
    };
  }, []);

  return (
    <WriteContext value={writes}>
      {/* The padding leaves room for the focus outline, which the box would cut off. */}
      <div className="-m-1 h-32 shrink-0 overflow-y-auto p-1 wrap-anywhere sm:h-20">
        {/* First, so that a long result does not push a failure out of sight. */}
        <div role="alert" className="text-red-700">
          {failure && <p key={failure.id}>{failure.text}</p>}
        </div>
        <div role="status" ref={resultRef} tabIndex={-1}>
          {announcement?.lines.map(line => (
            <p key={`${announcement.id} ${line}`}>{line}</p>
          ))}
          {announcement?.showsRefresh && (
            // A full page load, not `Link`: it has to read the API again.
            <a href={tabHref('rules')} className="underline">
              Refresh
            </a>
          )}
        </div>
      </div>
      {children}
    </WriteContext>
  );
}
