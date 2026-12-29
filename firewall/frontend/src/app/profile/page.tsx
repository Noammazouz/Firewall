import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { PageMain } from '@/components/layout/PageMain';
import { pageTitle, PROFILE_ITEM } from '@/config/navigation';

export const metadata: Metadata = {
  title: pageTitle(PROFILE_ITEM.label),
  description: 'The profile page of the firewall.',
};

export default function ProfilePage(): ReactElement {
  return <PageMain heading={PROFILE_ITEM.label} />;
}
