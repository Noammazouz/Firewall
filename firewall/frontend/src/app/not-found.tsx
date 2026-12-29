import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { PageMain } from '@/components/layout/PageMain';
import { pageTitle } from '@/config/navigation';

const HEADING = 'Page not found';

export const metadata: Metadata = {
  title: pageTitle(HEADING),
  description: 'This address does not exist.',
};

export default function NotFound(): ReactElement {
  return (
    <PageMain heading={HEADING}>
      <p>This address does not exist. The links above and below lead to every page.</p>
    </PageMain>
  );
}
