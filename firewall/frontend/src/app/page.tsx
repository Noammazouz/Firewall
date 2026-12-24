import type { ReactElement } from 'react';
import { PRODUCT_NAME } from '@/config/ui';

/** Placeholder until the layout of spec 42. */
export default function Home(): ReactElement {
  return (
    <main className="flex flex-1 items-center justify-center">
      <h1 className="text-3xl font-semibold">{PRODUCT_NAME}</h1>
    </main>
  );
}
