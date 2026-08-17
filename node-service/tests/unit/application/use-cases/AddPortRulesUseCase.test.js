"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const AddPortRulesUseCase_1 = require("../../../src/application/use-cases/AddPortRulesUseCase");
const InMemoryRuleRepository_1 = require("../../../src/adapters/out/persistence/InMemoryRuleRepository");
const RuleMode_1 = require("../../../src/domain/enums/RuleMode");
const RuleType_1 = require("../../../src/domain/enums/RuleType");
const ValidationError_1 = require("../../../src/domain/errors/ValidationError");
describe('AddPortRulesUseCase', () => {
    let useCase;
    let repository;
    beforeEach(() => {
        repository = new InMemoryRuleRepository_1.InMemoryRuleRepository();
        useCase = new AddPortRulesUseCase_1.AddPortRulesUseCase(repository);
    });
    describe('Valid port rules', () => {
        it('should add single port to blacklist', async () => {
            const result = await useCase.execute([8080], RuleMode_1.RuleMode.BLACKLIST);
            expect(result).toHaveLength(1);
            expect(result[0].type).toBe(RuleType_1.RuleType.PORT);
            expect(result[0].mode).toBe(RuleMode_1.RuleMode.BLACKLIST);
            expect(result[0].value).toBe(8080);
            expect(result[0].active).toBe(true);
        });
        it('should add multiple ports to whitelist', async () => {
            const ports = [80, 443, 8080];
            const result = await useCase.execute(ports, RuleMode_1.RuleMode.WHITELIST);
            expect(result).toHaveLength(3);
            result.forEach(rule => {
                expect(rule.type).toBe(RuleType_1.RuleType.PORT);
                expect(rule.mode).toBe(RuleMode_1.RuleMode.WHITELIST);
            });
        });
        it('should accept minimum port number (1)', async () => {
            const result = await useCase.execute([1], RuleMode_1.RuleMode.BLACKLIST);
            expect(result).toHaveLength(1);
            expect(result[0].value).toBe(1);
        });
        it('should accept maximum port number (65535)', async () => {
            const result = await useCase.execute([65535], RuleMode_1.RuleMode.BLACKLIST);
            expect(result).toHaveLength(1);
            expect(result[0].value).toBe(65535);
        });
        it('should accept common ports', async () => {
            const commonPorts = [20, 21, 22, 23, 25, 80, 443, 3306, 5432];
            const result = await useCase.execute(commonPorts, RuleMode_1.RuleMode.WHITELIST);
            expect(result).toHaveLength(commonPorts.length);
        });
    });
    describe('Invalid port rules', () => {
        it('should reject port 0', async () => {
            await expect(useCase.execute([0], RuleMode_1.RuleMode.BLACKLIST)).rejects.toThrow(ValidationError_1.ValidationError);
        });
        it('should reject negative port', async () => {
            await expect(useCase.execute([-1], RuleMode_1.RuleMode.BLACKLIST)).rejects.toThrow(ValidationError_1.ValidationError);
        });
        it('should reject port above 65535', async () => {
            await expect(useCase.execute([65536], RuleMode_1.RuleMode.BLACKLIST)).rejects.toThrow(ValidationError_1.ValidationError);
        });
        it('should reject port far above valid range', async () => {
            await expect(useCase.execute([100000], RuleMode_1.RuleMode.BLACKLIST)).rejects.toThrow(ValidationError_1.ValidationError);
        });
    });
    describe('Repository interaction', () => {
        it('should persist rules in repository', async () => {
            const result = await useCase.execute([8080], RuleMode_1.RuleMode.BLACKLIST);
            const savedRule = await repository.findById(result[0].id);
            expect(savedRule).toBeDefined();
            expect(savedRule?.value).toBe(8080);
        });
        it('should generate unique IDs for multiple rules', async () => {
            const result = await useCase.execute([80, 443], RuleMode_1.RuleMode.BLACKLIST);
            expect(result[0].id).not.toBe(result[1].id);
        });
    });
    describe('Duplicate prevention', () => {
        it('should not add duplicate ports with same mode', async () => {
            await useCase.execute([8080], RuleMode_1.RuleMode.BLACKLIST);
            const result = await useCase.execute([8080], RuleMode_1.RuleMode.BLACKLIST);
            expect(result).toHaveLength(0);
            const allRules = await repository.findAll();
            expect(allRules).toHaveLength(1);
        });
        it('should allow same port in different modes', async () => {
            await useCase.execute([8080], RuleMode_1.RuleMode.BLACKLIST);
            const result = await useCase.execute([8080], RuleMode_1.RuleMode.WHITELIST);
            expect(result).toHaveLength(1);
            expect(result[0].mode).toBe(RuleMode_1.RuleMode.WHITELIST);
            const allRules = await repository.findAll();
            expect(allRules).toHaveLength(2);
        });
        it('should skip duplicates in batch', async () => {
            await useCase.execute([80, 443], RuleMode_1.RuleMode.BLACKLIST);
            const result = await useCase.execute([80, 3000], RuleMode_1.RuleMode.BLACKLIST);
            expect(result).toHaveLength(1);
            expect(result[0].value).toBe(3000);
            const allRules = await repository.findAll();
            expect(allRules).toHaveLength(3);
        });
    });
});
//# sourceMappingURL=AddPortRulesUseCase.test.js.map