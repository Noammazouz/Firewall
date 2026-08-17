import { UpdateRuleStatusUseCase } from '../../../../src/application/use-cases/UpdateRuleStatusUseCase';
import { InMemoryRuleRepository } from '../../../../src/adapters/out/persistence/InMemoryRuleRepository';
import { FirewallRule } from '../../../../src/domain/entities/FirewallRule';
import { RuleMode } from '../../../../src/domain/enums/RuleMode';
import { RuleType } from '../../../../src/domain/enums/RuleType';

const TEST_USER_ID = 1;

describe('UpdateRuleStatusUseCase', () => {
  let useCase: UpdateRuleStatusUseCase;
  let repository: InMemoryRuleRepository;

  beforeEach(() => {
    repository = new InMemoryRuleRepository();
    useCase = new UpdateRuleStatusUseCase(repository);
  });

  describe('Update single rule', () => {
    it('should activate an inactive rule', async () => {
      const rule: FirewallRule = {
        id: 1,
        type: RuleType.IP,
        mode: RuleMode.BLACKLIST,
        value: '1.1.1.1',
        active: false,
        userId: TEST_USER_ID,
        expiresAt: null,
      };
      await repository.save(rule);

      const result = await useCase.execute([1], true, TEST_USER_ID);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(1);
      expect(result[0].active).toBe(true);

      const savedRule = await repository.findById(1, TEST_USER_ID);
      expect(savedRule?.active).toBe(true);
    });

    it('should deactivate an active rule', async () => {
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

      const result = await useCase.execute([1], false, TEST_USER_ID);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(1);
      expect(result[0].active).toBe(false);

      const savedRule = await repository.findById(1, TEST_USER_ID);
      expect(savedRule?.active).toBe(false);
    });
  });

  describe('Update multiple rules', () => {
    it('should update multiple rules at once', async () => {
      await repository.save({
        id: 1,
        type: RuleType.IP,
        mode: RuleMode.BLACKLIST,
        value: '1.1.1.1',
        active: true,
        userId: TEST_USER_ID,
        expiresAt: null,
      });
      await repository.save({
        id: 2,
        type: RuleType.IP,
        mode: RuleMode.BLACKLIST,
        value: '2.2.2.2',
        active: true,
        userId: TEST_USER_ID,
        expiresAt: null,
      });
      await repository.save({
        id: 3,
        type: RuleType.IP,
        mode: RuleMode.BLACKLIST,
        value: '3.3.3.3',
        active: true,
        userId: TEST_USER_ID,
        expiresAt: null,
      });

      const result = await useCase.execute([1, 2, 3], false, TEST_USER_ID);

      expect(result).toHaveLength(3);
      result.forEach(rule => {
        expect(rule.active).toBe(false);
      });
    });

    it('should update only existing rules', async () => {
      await repository.save({
        id: 1,
        type: RuleType.IP,
        mode: RuleMode.BLACKLIST,
        value: '1.1.1.1',
        active: true,
        userId: TEST_USER_ID,
        expiresAt: null,
      });
      await repository.save({
        id: 2,
        type: RuleType.IP,
        mode: RuleMode.BLACKLIST,
        value: '2.2.2.2',
        active: true,
        userId: TEST_USER_ID,
        expiresAt: null,
      });

      const result = await useCase.execute([1, 2, 999], false, TEST_USER_ID);

      expect(result).toHaveLength(2);
      expect(result.find(r => r.id === 1)).toBeDefined();
      expect(result.find(r => r.id === 2)).toBeDefined();
      expect(result.find(r => r.id === 999)).toBeUndefined();
    });
  });

  describe('Non-existent rules', () => {
    it('should return empty array when updating non-existent IDs', async () => {
      const result = await useCase.execute([999, 1000], false, TEST_USER_ID);

      expect(result).toHaveLength(0);
    });

    it('should not throw error for non-existent IDs', async () => {
      await expect(useCase.execute([999], true, TEST_USER_ID)).resolves.toEqual([]);
    });
  });

  describe('Preserve rule properties', () => {
    it('should not modify other rule properties', async () => {
      const originalRule: FirewallRule = {
        id: 1,
        type: RuleType.DOMAIN,
        mode: RuleMode.WHITELIST,
        value: 'example.com',
        active: true,
        userId: TEST_USER_ID,
        expiresAt: null,
      };
      await repository.save(originalRule);

      const result = await useCase.execute([1], false, TEST_USER_ID);

      expect(result[0].type).toBe(RuleType.DOMAIN);
      expect(result[0].mode).toBe(RuleMode.WHITELIST);
      expect(result[0].value).toBe('example.com');
      expect(result[0].active).toBe(false);
    });
  });
});
