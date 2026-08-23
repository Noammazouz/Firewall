import { RemoveRulesUseCase } from '../../../../src/application/use-cases/RemoveRulesUseCase';
import { InMemoryRuleRepository } from '../../../../src/adapters/out/persistence/InMemoryRuleRepository';
import { RuleType } from '../../../../src/domain/enums/RuleType';
import { RuleMode } from '../../../../src/domain/enums/RuleMode';
import { FirewallRule } from '../../../../src/domain/entities/FirewallRule';

const TEST_USER_ID = 1;

describe('RemoveRulesUseCase', () => {
  let repository: InMemoryRuleRepository;
  let useCase: RemoveRulesUseCase;

  beforeEach(() => {
    repository = new InMemoryRuleRepository();
    useCase = new RemoveRulesUseCase(repository);
  });

  it('should remove existing rule by ID', async () => {
    const rule: FirewallRule = {
      id: 1,
      type: RuleType.IP,
      mode: RuleMode.BLACKLIST,
      value: '1.1.1.1',
      active: true,
      userId: TEST_USER_ID,
      expiresAt: null,
    };
    await repository.save(rule);

    const removed = await useCase.execute([1], TEST_USER_ID);

    expect(removed).toHaveLength(1);
    expect(removed[0].id).toBe(1);

    const allRules = await repository.findAll(TEST_USER_ID);
    expect(allRules).toHaveLength(0);
  });

  it('should remove multiple rules', async () => {
    await repository.saveMany([
      {
        id: 1,
        type: RuleType.IP,
        mode: RuleMode.BLACKLIST,
        value: '1.1.1.1',
        active: true,
        userId: TEST_USER_ID,
        expiresAt: null,
      },
      {
        id: 2,
        type: RuleType.IP,
        mode: RuleMode.BLACKLIST,
        value: '8.8.8.8',
        active: true,
        userId: TEST_USER_ID,
        expiresAt: null,
      },
      {
        id: 3,
        type: RuleType.DOMAIN,
        mode: RuleMode.BLACKLIST,
        value: 'malware.com',
        active: true,
        userId: TEST_USER_ID,
        expiresAt: null,
      },
    ]);

    const removed = await useCase.execute([1, 3], TEST_USER_ID);

    expect(removed).toHaveLength(2);
    expect(removed.map(r => r.id)).toContain(1);
    expect(removed.map(r => r.id)).toContain(3);

    const allRules = await repository.findAll(TEST_USER_ID);
    expect(allRules).toHaveLength(1);
    expect(allRules[0].id).toBe(2);
  });

  it('should return empty array when removing non-existent IDs', async () => {
    const removed = await useCase.execute([999, 1000], TEST_USER_ID);
    expect(removed).toHaveLength(0);
  });

  it('should only remove existing IDs from mixed list', async () => {
    await repository.save({
      id: 1,
      type: RuleType.IP,
      mode: RuleMode.BLACKLIST,
      value: '1.1.1.1',
      active: true,
      userId: TEST_USER_ID,
      expiresAt: null,
    });

    const removed = await useCase.execute([1, 999], TEST_USER_ID);
    expect(removed).toHaveLength(1);
    expect(removed[0].id).toBe(1);
  });
});
