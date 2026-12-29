import type { ReactElement, ReactNode } from 'react';
import { CONTENT_ID } from '@/config/navigation';

interface PageMainProps {
  /** Left out only while the page does not know yet what it will show. */
  readonly heading?: string;
  readonly children?: ReactNode;
}

/** The `main` element of every page. `tabIndex` lets the "Skip to content" link move the focus here. */
export function PageMain({ heading, children }: PageMainProps): ReactElement {
  return (
    <main id={CONTENT_ID} tabIndex={-1} className="flex flex-1 flex-col gap-4 px-4 py-6">
      {heading !== undefined && <h1 className="text-2xl font-semibold">{heading}</h1>}
      {children}
    </main>
  );
}
