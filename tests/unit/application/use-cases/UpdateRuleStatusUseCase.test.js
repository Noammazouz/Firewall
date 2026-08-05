"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const UpdateRuleStatusUseCase_1 = require("../../../src/application/use-cases/UpdateRuleStatusUseCase");
const InMemoryRuleRepository_1 = require("../../../src/adapters/out/persistence/InMemoryRuleRepository");
const RuleMode_1 = require("../../../src/domain/enums/RuleMode");
const RuleType_1 = require("../../../src/domain/enums/RuleType");
describe('UpdateRuleStatusUseCase', () => {
    let useCase;
    let repository;
    beforeEach(() => {
        repository = new InMemoryRuleRepository_1.InMemoryRuleRepository();
        useCase = new UpdateRuleStatusUseCase_1.UpdateRuleStatusUseCase(repository);
    });
    describe('Update single rule', () => {
        it('should activate an inactive rule', async () => {
            const rule = {
                id: 1,
                type: RuleType_1.RuleType.IP,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: '1.1.1.1',
                active: false,
            };
            await repository.save(rule);
            const result = await useCase.execute([1], true);
            expect(result).toHaveLength(1);
            expect(result[0].id).toBe(1);
            expect(result[0].active).toBe(true);
            const savedRule = await repository.findById(1);
            expect(savedRule?.active).toBe(true);
        });
        it('should deactivate an active rule', async () => {
            const rule = {
                id: 1,
                type: RuleType_1.RuleType.IP,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: '1.1.1.1',
                active: true,
            };
            await repository.save(rule);
            const result = await useCase.execute([1], false);
            expect(result).toHaveLength(1);
            expect(result[0].id).toBe(1);
            expect(result[0].active).toBe(false);
            const savedRule = await repository.findById(1);
            expect(savedRule?.active).toBe(false);
        });
    });
    describe('Update multiple rules', () => {
        it('should update multiple rules at once', async () => {
            await repository.save({
                id: 1,
                type: RuleType_1.RuleType.IP,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: '1.1.1.1',
                active: true,
            });
            await repository.save({
                id: 2,
                type: RuleType_1.RuleType.IP,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: '2.2.2.2',
                active: true,
            });
            await repository.save({
                id: 3,
                type: RuleType_1.RuleType.IP,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: '3.3.3.3',
                active: true,
            });
            const result = await useCase.execute([1, 2, 3], false);
            expect(result).toHaveLength(3);
            result.forEach(rule => {
                expect(rule.active).toBe(false);
            });
        });
        it('should update only existing rules', async () => {
            await repository.save({
                id: 1,
                type: RuleType_1.RuleType.IP,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: '1.1.1.1',
                active: true,
            });
            await repository.save({
                id: 2,
                type: RuleType_1.RuleType.IP,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: '2.2.2.2',
                active: true,
            });
            const result = await useCase.execute([1, 2, 999], false);
            expect(result).toHaveLength(2);
            expect(result.find(r => r.id === 1)).toBeDefined();
            expect(result.find(r => r.id === 2)).toBeDefined();
            expect(result.find(r => r.id === 999)).toBeUndefined();
        });
    });
    describe('Non-existent rules', () => {
        it('should return empty array when updating non-existent IDs', async () => {
            const result = await useCase.execute([999, 1000], false);
            expect(result).toHaveLength(0);
        });
        it('should not throw error for non-existent IDs', async () => {
            await expect(useCase.execute([999], true)).resolves.toEqual([]);
        });
    });
    describe('Preserve rule properties', () => {
        it('should not modify other rule properties', async () => {
            const originalRule = {
                id: 1,
                type: RuleType_1.RuleType.DOMAIN,
                mode: RuleMode_1.RuleMode.WHITELIST,
                value: 'example.com',
                active: true,
            };
            await repository.save(originalRule);
            const result = await useCase.execute([1], false);
            expect(result[0].type).toBe(RuleType_1.RuleType.DOMAIN);
            expect(result[0].mode).toBe(RuleMode_1.RuleMode.WHITELIST);
            expect(result[0].value).toBe('example.com');
            expect(result[0].active).toBe(false);
        });
    });
});
//# sourceMappingURL=UpdateRuleStatusUseCase.test.js.map