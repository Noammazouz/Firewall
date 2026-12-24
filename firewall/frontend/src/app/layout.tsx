import type { Metadata } from 'next';
import type { ReactElement, ReactNode } from 'react';
import { PRODUCT_DESCRIPTION, PRODUCT_NAME } from '@/config/ui';
import './globals.css';

export const metadata: Metadata = {
  title: PRODUCT_NAME,
  description: PRODUCT_DESCRIPTION,
};

/** Props written out: the generated `LayoutProps` does not exist in a fresh clone, before the first build. */
export default function RootLayout({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
