import type { ComponentType, ReactElement } from 'react';
import { ApiInterfaceTab } from '@/components/tabs/ApiInterfaceTab';
import { FirewallRulesTab } from '@/components/tabs/FirewallRulesTab';
import { KernelModulesTab } from '@/components/tabs/KernelModulesTab';
import { LogsTestingTab } from '@/components/tabs/LogsTestingTab';
import { OverviewTab } from '@/components/tabs/OverviewTab';
import type { Tab, TabKey } from '@/config/ui';
import { PageMain } from './PageMain';

/** One entry per tab: a new key in `TABS` fails the type check until it has a component here. */
const TAB_COMPONENTS: Readonly<Record<TabKey, ComponentType>> = {
  overview: OverviewTab,
  kernel: KernelModulesTab,
  rules: FirewallRulesTab,
  api: ApiInterfaceTab,
  logs: LogsTestingTab,
};

export function MainView({ tab }: { readonly tab: Tab }): ReactElement {
  const TabContent = TAB_COMPONENTS[tab.key];
  return (
    <PageMain heading={tab.label}>
      <TabContent />
    </PageMain>
  );
}
