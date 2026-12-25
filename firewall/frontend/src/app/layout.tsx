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
        {/* On focus: a bright box on top of the dark Navbar, 8 px from the window's edges, so its outline fits around it. */}
        <a
          href={`#${CONTENT_ID}`}
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:bg-amber-300 focus:px-3 focus:py-1 focus:font-semibold focus:text-slate-900 focus:outline-amber-300"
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
