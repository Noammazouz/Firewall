'use client';

import { createContext, useCallback, useContext, useState, type ReactElement } from 'react';
import { tabHref } from '@/config/navigation';
import { RULE_DIRECTION_LABELS, RULE_MODE_LABELS, PAGE_SERVER_TEXT } from '@/config/ui';
import { WriteStatus, type ExistingRule, type WriteResult } from '@/config/writes';

/** Runs one write and announces how it ended. Resolves to `false` when it failed, so the form keeps its input. */
type RunWrite = (write: () => Promise<WriteResult>, notes?: readonly string[]) => Promise<boolean>;

const WriteContext = createContext<RunWrite | undefined>(undefined);

export function useRunWrite(): RunWrite | undefined {
  return useContext(WriteContext);
}

interface Announcement {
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
  result: Exclude<WriteResult, { status: WriteStatus.Failed }>
): Announcement {
  const existing = result.existing.map(existingText);
  if (result.status === WriteStatus.Unchanged) return { lines: existing, showsRefresh: false };
  const isPending = result.status === WriteStatus.Pending;
  const outcome = isPending
    ? `Accepted, but not applied yet. Operation ID: ${result.operationId}`
    : 'Applied.';
  return { lines: [outcome, ...existing], showsRefresh: isPending };
}

/**
 * Holds the one place where results are announced. It is outside the list, so that the message of a deleted rule stays
 * when its row is gone. Both regions are always there: a screen reader reads what appears inside them.
 */
export function RuleWrites({ children }: { readonly children: React.ReactNode }): ReactElement {
  const [announcement, setAnnouncement] = useState<Announcement>();
  const [failure, setFailure] = useState<string>();

  const run = useCallback<RunWrite>(async (write, notes = []) => {
    setAnnouncement(undefined);
    setFailure(undefined);
    let result: WriteResult;
    try {
      result = await write();
    } catch {
      // Not hidden: the user gets the text. The action did not answer (no network, or the request was refused), and
      // the browser has no logger of its own.
      setFailure(PAGE_SERVER_TEXT);
      return false;
    }
    if (result.status === WriteStatus.Failed) {
      setFailure(result.text);
      return false;
    }
    const { lines, showsRefresh } = announcementOf(result);
    setAnnouncement({ lines: [...lines, ...notes], showsRefresh });
    return true;
  }, []);

  return (
    <WriteContext value={run}>
      <div role="status">
        {announcement?.lines.map(line => (
          <p key={line}>{line}</p>
        ))}
        {announcement?.showsRefresh && (
          // A full page load, not `Link`: it has to read the API again.
          <a href={tabHref('rules')} className="underline">
            Refresh
          </a>
        )}
      </div>
      <div role="alert" className="text-red-700">
        {failure}
      </div>
      {children}
    </WriteContext>
  );
}
