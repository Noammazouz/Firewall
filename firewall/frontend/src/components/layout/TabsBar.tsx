import type { ReactElement } from 'react';
import { TAB_ITEMS } from '@/config/navigation';
import { NavLinks } from './NavLinks';

export function TabsBar(): ReactElement {
  return (
    <nav aria-label="Tabs" className="border-b border-slate-300 bg-slate-100 px-4 py-2">
      <NavLinks items={TAB_ITEMS} className="flex flex-wrap gap-x-6" />
    </nav>
  );
}
