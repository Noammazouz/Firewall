import type { ReactElement } from 'react';
import { WEBSITE_MAP_ITEMS } from '@/config/navigation';
import { PRODUCT_NAME, REPOSITORY_URL } from '@/config/ui';
import { NavLinks } from './NavLinks';

export function Footer(): ReactElement {
  return (
    <footer className="flex flex-col gap-3 border-t border-slate-300 bg-slate-100 px-4 py-4 text-sm">
      <nav aria-label="Website map">
        <NavLinks items={WEBSITE_MAP_ITEMS} className="flex flex-wrap gap-x-4" />
      </nav>
      <p>
        {PRODUCT_NAME}, source code{' '}
        <a href={REPOSITORY_URL} className="underline underline-offset-4">
          on GitHub
        </a>
      </p>
    </footer>
  );
}
