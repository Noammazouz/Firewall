import Link from 'next/link';
import type { ReactElement } from 'react';
import type { NavItem } from '@/config/navigation';

export interface LinkListProps {
  readonly items: readonly NavItem[];
  /** The `href` of the current page. Left out while it is not known yet, and on a page without an entry. */
  readonly current?: string;
  readonly className: string;
}

export function LinkList({ items, current, className }: LinkListProps): ReactElement {
  return (
    <ul className={className}>
      {items.map(({ href, label }) => (
        <li key={href}>
          <Link
            href={href}
            aria-current={href === current ? 'page' : undefined}
            className="inline-block py-1 underline-offset-4 hover:underline aria-[current=page]:font-semibold aria-[current=page]:underline"
          >
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
