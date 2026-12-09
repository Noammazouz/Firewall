import {
  CreateDomainRulesPayload,
  CreateIpRulesPayload,
  CreatePortRulesPayload,
} from '../../../../src/application/ports/out/CommandPublisherPort';
import { RuleDirection } from '../../../../src/domain/enums/RuleDirection';
import { RuleMode } from '../../../../src/domain/enums/RuleMode';

/**
 * Spec 32 (ruling 4): only the IP command has a `direction`. ts-jest type-checks this file, so
 * the `@ts-expect-error` lines ARE the assertions - each fails the run ("unused directive") if
 * the line ever starts to type-check.
 */
describe('CreateRulesPayload variants and direction', () => {
  it('requires direction on an IP payload and forbids it on domain and port payloads', () => {
    const ip: CreateIpRulesPayload = {
      type: 'ip',
      mode: RuleMode.BLACKLIST,
      direction: RuleDirection.SRC,
      values: ['203.0.113.90'],
      user_id: 1,
    };

    // @ts-expect-error - an IP payload without a direction must not type-check
    const ipWithout: CreateIpRulesPayload = {
      type: 'ip',
      mode: RuleMode.BLACKLIST,
      values: ['203.0.113.90'],
      user_id: 1,
    };

    const domain: CreateDomainRulesPayload = {
      type: 'domain',
      mode: RuleMode.BLACKLIST,
      // @ts-expect-error - a domain command with a direction must not type-check
      direction: RuleDirection.ANY,
      values: ['closeout-a.example.test'],
      user_id: 1,
    };

    const port: CreatePortRulesPayload = {
      type: 'port',
      mode: RuleMode.BLACKLIST,
      // @ts-expect-error - a port command with a direction must not type-check
      direction: RuleDirection.ANY,
      values: [59100],
      user_id: 1,
    };

    expect([ip.direction, ipWithout.type, domain.type, port.type]).toEqual([
      'src',
      'ip',
      'domain',
      'port',
    ]);
  });
});
