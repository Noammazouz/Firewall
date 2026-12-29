import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { PageMain } from '@/components/layout/PageMain';
import { pageTitle, SETTINGS_ITEM } from '@/config/navigation';

export const metadata: Metadata = {
  title: pageTitle(SETTINGS_ITEM.label),
  description: 'The settings page of the firewall.',
};

export default function SettingsPage(): ReactElement {
  return <PageMain heading={SETTINGS_ITEM.label} />;
}
