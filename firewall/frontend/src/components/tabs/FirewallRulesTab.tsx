import { Suspense, type ReactElement } from 'react';
import { Loading } from '@/components/Loading';
import { AddRuleForm } from '@/components/rules/AddRuleForm';
import { RuleList } from '@/components/rules/RuleList';
import { RuleWrites } from '@/components/rules/RuleWrites';
import { ENFORCEMENT_NOTE } from '@/config/ui';

export function FirewallRulesTab(): ReactElement {
  return (
    <>
      <p>The IP, domain and port rules stored in the firewall.</p>
      <p>{ENFORCEMENT_NOTE}</p>
      <RuleWrites>
        <AddRuleForm />
        <Suspense fallback={<Loading />}>
          <RuleList />
        </Suspense>
      </RuleWrites>
    </>
  );
}
