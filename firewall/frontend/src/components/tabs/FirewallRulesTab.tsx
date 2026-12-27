import { Suspense, type ReactElement } from 'react';
import { Loading } from '@/components/Loading';
import { RuleList } from '@/components/rules/RuleList';

export function FirewallRulesTab(): ReactElement {
  return (
    <>
      <p>The IP, domain and port rules stored in the firewall.</p>
      <p>
        The kernel enforces only active blacklist rules for IP addresses and ports. Domain rules and
        whitelist rules are stored and not enforced.
      </p>
      <Suspense fallback={<Loading />}>
        <RuleList />
      </Suspense>
    </>
  );
}
