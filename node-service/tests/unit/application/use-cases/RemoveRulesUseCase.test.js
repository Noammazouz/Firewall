"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const RemoveRulesUseCase_1 = require("../../../src/application/use-cases/RemoveRulesUseCase");
const InMemoryRuleRepository_1 = require("../../../src/adapters/out/persistence/InMemoryRuleRepository");
const RuleType_1 = require("../../../src/domain/enums/RuleType");
const RuleMode_1 = require("../../../src/domain/enums/RuleMode");
describe('RemoveRulesUseCase', () => {
    let repository;
    let useCase;
    beforeEach(() => {
        repository = new InMemoryRuleRepository_1.InMemoryRuleRepository();
        useCase = new RemoveRulesUseCase_1.RemoveRulesUseCase(repository);
    });
    it('should remove existing rule by ID', async () => {
        const rule = {
            id: 1,
            type: RuleType_1.RuleType.IP,
            mode: RuleMode_1.RuleMode.BLACKLIST,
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
            { id: 1, type: RuleType_1.RuleType.IP, mode: RuleMode_1.RuleMode.BLACKLIST, value: '1.1.1.1', active: true },
            { id: 2, type: RuleType_1.RuleType.IP, mode: RuleMode_1.RuleMode.BLACKLIST, value: '8.8.8.8', active: true },
            {
                id: 3,
                type: RuleType_1.RuleType.DOMAIN,
                mode: RuleMode_1.RuleMode.BLACKLIST,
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
            type: RuleType_1.RuleType.IP,
            mode: RuleMode_1.RuleMode.BLACKLIST,
            value: '1.1.1.1',
            active: true,
        });
        const removed = await useCase.execute([1, 999]);
        expect(removed).toHaveLength(1);
        expect(removed[0].id).toBe(1);
    });
});
//# sourceMappingURL=RemoveRulesUseCase.test.js.map