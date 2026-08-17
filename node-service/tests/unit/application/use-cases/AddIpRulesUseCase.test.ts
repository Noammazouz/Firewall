import { AddIpRulesUseCase } from '../../../../src/application/use-cases/AddIpRulesUseCase';
import { InMemoryRuleRepository } from '../../../../src/adapters/out/persistence/InMemoryRuleRepository';
import { RuleMode } from '../../../../src/domain/enums/RuleMode';
import { RuleType } from '../../../../src/domain/enums/RuleType';
import { ValidationError } from '../../../../src/domain/errors/ValidationError';

const TEST_USER_ID = 1;

describe('AddIpRulesUseCase', () => {
  let repository: InMemoryRuleRepository;
  let useCase: AddIpRulesUseCase;

  beforeEach(() => {
    repository = new InMemoryRuleRepository();
    useCase = new AddIpRulesUseCase(repository);
  });

  it('should add valid IP addresses to blacklist', async () => {
    const values = ['1.1.1.1', '8.8.8.8'];
    const result = await useCase.execute(values, RuleMode.BLACKLIST, TEST_USER_ID);

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      type: RuleType.IP,
      mode: RuleMode.BLACKLIST,
      value: '1.1.1.1',
      active: true,
      userId: TEST_USER_ID,
    });
    expect(result[0].id).toBeDefined();
  });

  it('should add valid IP addresses to whitelist', async () => {
    const values = ['192.168.1.1'];
    const result = await useCase.execute(values, RuleMode.WHITELIST, TEST_USER_ID);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      type: RuleType.IP,
      mode: RuleMode.WHITELIST,
      value: '192.168.1.1',
      active: true,
      userId: TEST_USER_ID,
    });
  });

  it('should generate unique IDs for each rule', async () => {
    const result = await useCase.execute(['1.1.1.1', '8.8.8.8'], RuleMode.BLACKLIST, TEST_USER_ID);

    expect(result[0].id).not.toBe(result[1].id);
    expect(result[0].id).toBe(1);
    expect(result[1].id).toBe(2);
  });

  it('should reject invalid IP address', async () => {
    await expect(useCase.execute(['999.999.999.999'], RuleMode.BLACKLIST, TEST_USER_ID)).rejects.toThrow(
      ValidationError
    );
  });

  it('should reject empty IP string', async () => {
    await expect(useCase.execute([''], RuleMode.BLACKLIST, TEST_USER_ID)).rejects.toThrow(ValidationError);
  });

  it('should store rules in repository', async () => {
    await useCase.execute(['1.1.1.1'], RuleMode.BLACKLIST, TEST_USER_ID);

    const allRules = await repository.findAll(TEST_USER_ID);
    expect(allRules).toHaveLength(1);
    expect(allRules[0].value).toBe('1.1.1.1');
  });

  describe('Duplicate prevention', () => {
    it('should not add duplicate IPs with same mode', async () => {
      await useCase.execute(['1.1.1.1'], RuleMode.BLACKLIST, TEST_USER_ID);
      const result = await useCase.execute(['1.1.1.1'], RuleMode.BLACKLIST, TEST_USER_ID);

      expect(result).toHaveLength(0);
      const allRules = await repository.findAll(TEST_USER_ID);
      expect(allRules).toHaveLength(1);
    });

    it('should not allow same IP in different modes', async () => {
      await useCase.execute(['1.1.1.1'], RuleMode.BLACKLIST, TEST_USER_ID);
      const result = await useCase.execute(['1.1.1.1'], RuleMode.WHITELIST, TEST_USER_ID);

      expect(result).toHaveLength(0);
      const allRules = await repository.findAll(TEST_USER_ID);
      expect(allRules).toHaveLength(1);
      expect(allRules[0].mode).toBe(RuleMode.BLACKLIST);
    });

    it('should skip duplicates in batch', async () => {
      await useCase.execute(['1.1.1.1', '8.8.8.8'], RuleMode.BLACKLIST, TEST_USER_ID);
      const result = await useCase.execute(['1.1.1.1', '9.9.9.9'], RuleMode.BLACKLIST, TEST_USER_ID);

      expect(result).toHaveLength(1);
      expect(result[0].value).toBe('9.9.9.9');
      const allRules = await repository.findAll(TEST_USER_ID);
      expect(allRules).toHaveLength(3);
    });

    it('should deduplicate within same request array', async () => {
      // CRITICAL: This test catches the bug where ["1.1.1.1", "1.1.1.1"] would create 2 rules
      const result = await useCase.execute(['1.1.1.1', '1.1.1.1', '8.8.8.8'], RuleMode.BLACKLIST, TEST_USER_ID);

      expect(result).toHaveLength(2); // Only 2 rules, not 3
      expect(result[0].value).toBe('1.1.1.1');
      expect(result[1].value).toBe('8.8.8.8');
      
      const allRules = await repository.findAll(TEST_USER_ID);
      expect(allRules).toHaveLength(2);
    });

    it('should deduplicate multiple duplicates in same request', async () => {
      const result = await useCase.execute(
        ['1.1.1.1', '1.1.1.1', '8.8.8.8', '1.1.1.1', '8.8.8.8', '9.9.9.9'],
        RuleMode.BLACKLIST,
        TEST_USER_ID
      );

      expect(result).toHaveLength(3); // Only 3 unique IPs
      const allRules = await repository.findAll(TEST_USER_ID);
      expect(allRules).toHaveLength(3);
    });
  });
});
