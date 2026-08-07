import { AddDomainRulesUseCase } from '../../../../src/application/use-cases/AddDomainRulesUseCase';
import { InMemoryRuleRepository } from '../../../../src/adapters/out/persistence/InMemoryRuleRepository';
import { RuleMode } from '../../../../src/domain/enums/RuleMode';
import { RuleType } from '../../../../src/domain/enums/RuleType';
import { ValidationError } from '../../../../src/domain/errors/ValidationError';

describe('AddDomainRulesUseCase', () => {
  let useCase: AddDomainRulesUseCase;
  let repository: InMemoryRuleRepository;

  beforeEach(() => {
    repository = new InMemoryRuleRepository();
    useCase = new AddDomainRulesUseCase(repository);
  });

  describe('Valid domain rules', () => {
    it('should add single domain to blacklist', async () => {
      const result = await useCase.execute(['example.com'], RuleMode.BLACKLIST);

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe(RuleType.DOMAIN);
      expect(result[0].mode).toBe(RuleMode.BLACKLIST);
      expect(result[0].value).toBe('example.com');
      expect(result[0].active).toBe(true);
    });

    it('should add multiple domains to whitelist', async () => {
      const domains = ['trusted.com', 'safe.org', 'verified.net'];
      const result = await useCase.execute(domains, RuleMode.WHITELIST);

      expect(result).toHaveLength(3);
      result.forEach(rule => {
        expect(rule.type).toBe(RuleType.DOMAIN);
        expect(rule.mode).toBe(RuleMode.WHITELIST);
        expect(domains).toContain(rule.value);
      });
    });

    it('should accept domains with subdomains', async () => {
      const result = await useCase.execute(['api.example.com'], RuleMode.BLACKLIST);

      expect(result).toHaveLength(1);
      expect(result[0].value).toBe('api.example.com');
    });

    it('should accept domains with multiple levels', async () => {
      const result = await useCase.execute(['deep.nested.sub.domain.com'], RuleMode.BLACKLIST);

      expect(result).toHaveLength(1);
      expect(result[0].value).toBe('deep.nested.sub.domain.com');
    });
  });

  describe('Invalid domain rules', () => {
    it('should reject empty domain', async () => {
      await expect(useCase.execute([''], RuleMode.BLACKLIST)).rejects.toThrow(ValidationError);
    });

    it('should reject domain without extension', async () => {
      await expect(useCase.execute(['justname'], RuleMode.BLACKLIST)).rejects.toThrow(
        ValidationError
      );
    });

    it('should reject domain with spaces', async () => {
      await expect(useCase.execute(['bad domain.com'], RuleMode.BLACKLIST)).rejects.toThrow(
        ValidationError
      );
    });

    it('should reject domain with invalid characters', async () => {
      await expect(useCase.execute(['bad@domain.com'], RuleMode.BLACKLIST)).rejects.toThrow(
        ValidationError
      );
    });

    it('should reject domain starting with dot', async () => {
      await expect(useCase.execute(['.example.com'], RuleMode.BLACKLIST)).rejects.toThrow(
        ValidationError
      );
    });

    it('should reject domain ending with dot', async () => {
      await expect(useCase.execute(['example.com.'], RuleMode.BLACKLIST)).rejects.toThrow(
        ValidationError
      );
    });
  });

  describe('Repository interaction', () => {
    it('should persist rules in repository', async () => {
      const result = await useCase.execute(['example.com'], RuleMode.BLACKLIST);
      const savedRule = await repository.findById(result[0].id);

      expect(savedRule).toBeDefined();
      expect(savedRule?.value).toBe('example.com');
    });

    it('should generate unique IDs for multiple rules', async () => {
      const result = await useCase.execute(['first.com', 'second.com'], RuleMode.BLACKLIST);

      expect(result[0].id).not.toBe(result[1].id);
    });
  });

  describe('Duplicate prevention', () => {
    it('should not add duplicate domains with same mode', async () => {
      await useCase.execute(['example.com'], RuleMode.BLACKLIST);
      const result = await useCase.execute(['example.com'], RuleMode.BLACKLIST);

      expect(result).toHaveLength(0);
      const allRules = await repository.findAll();
      expect(allRules).toHaveLength(1);
    });

    it('should handle case-insensitive duplicates', async () => {
      await useCase.execute(['Example.COM'], RuleMode.BLACKLIST);
      const result = await useCase.execute(['example.com'], RuleMode.BLACKLIST);

      expect(result).toHaveLength(0);
      const allRules = await repository.findAll();
      expect(allRules).toHaveLength(1);
    });

    it('should allow same domain in different modes', async () => {
      await useCase.execute(['example.com'], RuleMode.BLACKLIST);
      const result = await useCase.execute(['example.com'], RuleMode.WHITELIST);

      expect(result).toHaveLength(1);
      expect(result[0].mode).toBe(RuleMode.WHITELIST);
      const allRules = await repository.findAll();
      expect(allRules).toHaveLength(2);
    });

    it('should deduplicate within same request array', async () => {
      const result = await useCase.execute(
        ['example.com', 'example.com', 'test.org'],
        RuleMode.BLACKLIST
      );

      expect(result).toHaveLength(2); // Only 2 rules, not 3
      expect(result[0].value).toBe('example.com');
      expect(result[1].value).toBe('test.org');
      
      const allRules = await repository.findAll();
      expect(allRules).toHaveLength(2);
    });

    it('should deduplicate case-insensitive duplicates in same request', async () => {
      const result = await useCase.execute(
        ['example.com', 'Example.COM', 'EXAMPLE.com', 'test.org'],
        RuleMode.BLACKLIST
      );

      expect(result).toHaveLength(2); // Only 2 unique domains
      const allRules = await repository.findAll();
      expect(allRules).toHaveLength(2);
    });
  });
});
