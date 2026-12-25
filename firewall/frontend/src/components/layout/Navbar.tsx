import Link from 'next/link';
import type { ReactElement } from 'react';
import { HOME_ITEM, NAVBAR_ITEMS } from '@/config/navigation';
import { PRODUCT_NAME } from '@/config/ui';
import { NavLinks } from './NavLinks';

export function Navbar(): ReactElement {
  return (
    <header className="bg-slate-900 text-white">
      <nav aria-label="Main" className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link href={HOME_ITEM.href} className="text-lg font-bold">
          {PRODUCT_NAME}
        </Link>
        <NavLinks items={NAVBAR_ITEMS} className="flex flex-wrap gap-x-4" />
        <Link href={HOME_ITEM.href} className="p-1">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          >
            <path d="M3 11 12 3l9 8v10h-6v-6H9v6H3z" />
          </svg>
          <span className="sr-only">{HOME_ITEM.label}</span>
        </Link>
      </nav>
    </header>
  );
}
