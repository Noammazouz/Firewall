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
        {/* A row above the Navbar, in its colour. It has no height until the link in it has the focus; then it pushes the
            page down, so it covers nothing. Its 8 px of padding leave room for the link's white outline. */}
        <div className="flex bg-slate-900 px-4 focus-within:py-2">
          <a
            href={`#${CONTENT_ID}`}
            className="sr-only focus:not-sr-only focus:rounded-md focus:bg-white focus:px-3 focus:py-1 focus:font-semibold focus:text-slate-900 focus:outline-white"
          >
            Skip to content
          </a>
        </div>
        <Navbar />
        {children}
        <Footer />
      </body>
    </html>
  );
}
