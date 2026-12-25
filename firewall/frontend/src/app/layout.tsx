import type { Metadata } from 'next';
import type { ReactElement, ReactNode } from 'react';
import { Footer } from '@/components/layout/Footer';
import { Navbar } from '@/components/layout/Navbar';
import { CONTENT_ID } from '@/config/navigation';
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
      <body className="flex min-h-full flex-col bg-white text-slate-900">
        <a
          href={`#${CONTENT_ID}`}
          className="sr-only focus:not-sr-only focus:bg-white focus:p-2 focus:text-slate-900"
        >
          Skip to content
        </a>
        <Navbar />
        {children}
        <Footer />
      </body>
    </html>
  );
}
