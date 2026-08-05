"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const AddDomainRulesUseCase_1 = require("../../../src/application/use-cases/AddDomainRulesUseCase");
const InMemoryRuleRepository_1 = require("../../../src/adapters/out/persistence/InMemoryRuleRepository");
const RuleMode_1 = require("../../../src/domain/enums/RuleMode");
const RuleType_1 = require("../../../src/domain/enums/RuleType");
const ValidationError_1 = require("../../../src/domain/errors/ValidationError");
describe('AddDomainRulesUseCase', () => {
    let useCase;
    let repository;
    beforeEach(() => {
        repository = new InMemoryRuleRepository_1.InMemoryRuleRepository();
        useCase = new AddDomainRulesUseCase_1.AddDomainRulesUseCase(repository);
    });
    describe('Valid domain rules', () => {
        it('should add single domain to blacklist', async () => {
            const result = await useCase.execute(['example.com'], RuleMode_1.RuleMode.BLACKLIST);
            expect(result).toHaveLength(1);
            expect(result[0].type).toBe(RuleType_1.RuleType.DOMAIN);
            expect(result[0].mode).toBe(RuleMode_1.RuleMode.BLACKLIST);
            expect(result[0].value).toBe('example.com');
            expect(result[0].active).toBe(true);
        });
        it('should add multiple domains to whitelist', async () => {
            const domains = ['trusted.com', 'safe.org', 'verified.net'];
            const result = await useCase.execute(domains, RuleMode_1.RuleMode.WHITELIST);
            expect(result).toHaveLength(3);
            result.forEach(rule => {
                expect(rule.type).toBe(RuleType_1.RuleType.DOMAIN);
                expect(rule.mode).toBe(RuleMode_1.RuleMode.WHITELIST);
                expect(domains).toContain(rule.value);
            });
        });
        it('should accept domains with subdomains', async () => {
            const result = await useCase.execute(['api.example.com'], RuleMode_1.RuleMode.BLACKLIST);
            expect(result).toHaveLength(1);
            expect(result[0].value).toBe('api.example.com');
        });
        it('should accept domains with multiple levels', async () => {
            const result = await useCase.execute(['deep.nested.sub.domain.com'], RuleMode_1.RuleMode.BLACKLIST);
            expect(result).toHaveLength(1);
            expect(result[0].value).toBe('deep.nested.sub.domain.com');
        });
    });
    describe('Invalid domain rules', () => {
        it('should reject empty domain', async () => {
            await expect(useCase.execute([''], RuleMode_1.RuleMode.BLACKLIST)).rejects.toThrow(ValidationError_1.ValidationError);
        });
        it('should reject domain without extension', async () => {
            await expect(useCase.execute(['justname'], RuleMode_1.RuleMode.BLACKLIST)).rejects.toThrow(ValidationError_1.ValidationError);
        });
        it('should reject domain with spaces', async () => {
            await expect(useCase.execute(['bad domain.com'], RuleMode_1.RuleMode.BLACKLIST)).rejects.toThrow(ValidationError_1.ValidationError);
        });
        it('should reject domain with invalid characters', async () => {
            await expect(useCase.execute(['bad@domain.com'], RuleMode_1.RuleMode.BLACKLIST)).rejects.toThrow(ValidationError_1.ValidationError);
        });
        it('should reject domain starting with dot', async () => {
            await expect(useCase.execute(['.example.com'], RuleMode_1.RuleMode.BLACKLIST)).rejects.toThrow(ValidationError_1.ValidationError);
        });
        it('should reject domain ending with dot', async () => {
            await expect(useCase.execute(['example.com.'], RuleMode_1.RuleMode.BLACKLIST)).rejects.toThrow(ValidationError_1.ValidationError);
        });
    });
    describe('Repository interaction', () => {
        it('should persist rules in repository', async () => {
            const result = await useCase.execute(['example.com'], RuleMode_1.RuleMode.BLACKLIST);
            const savedRule = await repository.findById(result[0].id);
            expect(savedRule).toBeDefined();
            expect(savedRule?.value).toBe('example.com');
        });
        it('should generate unique IDs for multiple rules', async () => {
            const result = await useCase.execute(['first.com', 'second.com'], RuleMode_1.RuleMode.BLACKLIST);
            expect(result[0].id).not.toBe(result[1].id);
        });
    });
    describe('Duplicate prevention', () => {
        it('should not add duplicate domains with same mode', async () => {
            await useCase.execute(['example.com'], RuleMode_1.RuleMode.BLACKLIST);
            const result = await useCase.execute(['example.com'], RuleMode_1.RuleMode.BLACKLIST);
            expect(result).toHaveLength(0);
            const allRules = await repository.findAll();
            expect(allRules).toHaveLength(1);
        });
        it('should handle case-insensitive duplicates', async () => {
            await useCase.execute(['Example.COM'], RuleMode_1.RuleMode.BLACKLIST);
            const result = await useCase.execute(['example.com'], RuleMode_1.RuleMode.BLACKLIST);
            expect(result).toHaveLength(0);
            const allRules = await repository.findAll();
            expect(allRules).toHaveLength(1);
        });
        it('should allow same domain in different modes', async () => {
            await useCase.execute(['example.com'], RuleMode_1.RuleMode.BLACKLIST);
            const result = await useCase.execute(['example.com'], RuleMode_1.RuleMode.WHITELIST);
            expect(result).toHaveLength(1);
            expect(result[0].mode).toBe(RuleMode_1.RuleMode.WHITELIST);
            const allRules = await repository.findAll();
            expect(allRules).toHaveLength(2);
        });
    });
});
//# sourceMappingURL=AddDomainRulesUseCase.test.js.map