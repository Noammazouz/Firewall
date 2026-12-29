import { Suspense, type ReactElement } from 'react';
import { Loading } from '@/components/Loading';
import { RuleSummary } from '@/components/overview/RuleSummary';

export function OverviewTab(): ReactElement {
  return (
    <>
      <p>A summary of the firewall rules.</p>
      <Suspense fallback={<Loading />}>
        <RuleSummary />
      </Suspense>
    </>
  );
}
