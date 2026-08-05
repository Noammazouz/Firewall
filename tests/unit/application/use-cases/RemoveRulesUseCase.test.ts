import { RemoveRulesUseCase } from '../../../../src/application/use-cases/RemoveRulesUseCase';
import { InMemoryRuleRepository } from '../../../../src/adapters/out/persistence/InMemoryRuleRepository';
import { RuleType } from '../../../../src/domain/enums/RuleType';
import { RuleMode } from '../../../../src/domain/enums/RuleMode';
import { FirewallRule } from '../../../../src/domain/entities/FirewallRule';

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
    };
    await repository.save(rule);

    const removed = await useCase.execute([1]);

    expect(removed).toHaveLength(1);
    expect(removed[0].id).toBe(1);

    const allRules = await repository.findAll();
    expect(allRules).toHaveLength(0);
  });

  it('should remove multiple rules', async () => {
    await repository.saveMany([
      { id: 1, type: RuleType.IP, mode: RuleMode.BLACKLIST, value: '1.1.1.1', active: true },
      { id: 2, type: RuleType.IP, mode: RuleMode.BLACKLIST, value: '8.8.8.8', active: true },
      {
        id: 3,
        type: RuleType.DOMAIN,
        mode: RuleMode.BLACKLIST,
        value: 'malware.com',
        active: true,
      },
    ]);

    const removed = await useCase.execute([1, 3]);

    expect(removed).toHaveLength(2);
    expect(removed.map(r => r.id)).toContain(1);
    expect(removed.map(r => r.id)).toContain(3);

    const allRules = await repository.findAll();
    expect(allRules).toHaveLength(1);
    expect(allRules[0].id).toBe(2);
  });

  it('should return empty array when removing non-existent IDs', async () => {
    const removed = await useCase.execute([999, 1000]);
    expect(removed).toHaveLength(0);
  });

  it('should only remove existing IDs from mixed list', async () => {
    await repository.save({
      id: 1,
      type: RuleType.IP,
      mode: RuleMode.BLACKLIST,
      value: '1.1.1.1',
      active: true,
    });

    const removed = await useCase.execute([1, 999]);
    expect(removed).toHaveLength(1);
    expect(removed[0].id).toBe(1);
  });
});
