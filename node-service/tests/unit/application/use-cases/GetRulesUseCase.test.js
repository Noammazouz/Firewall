"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const GetRulesUseCase_1 = require("../../../src/application/use-cases/GetRulesUseCase");
const InMemoryRuleRepository_1 = require("../../../src/adapters/out/persistence/InMemoryRuleRepository");
const RuleMode_1 = require("../../../src/domain/enums/RuleMode");
const RuleType_1 = require("../../../src/domain/enums/RuleType");
describe('GetRulesUseCase', () => {
    let useCase;
    let repository;
    beforeEach(() => {
        repository = new InMemoryRuleRepository_1.InMemoryRuleRepository();
        useCase = new GetRulesUseCase_1.GetRulesUseCase(repository);
    });
    describe('Get all rules', () => {
        it('should return empty structure when no rules exist', async () => {
            const result = await useCase.execute();
            expect(result).toEqual({
                ips: { blacklist: [], whitelist: [] },
                domains: { blacklist: [], whitelist: [] },
                ports: { blacklist: [], whitelist: [] },
            });
        });
        it('should organize IP rules by mode', async () => {
            const ipBlacklist = {
                id: 1,
                type: RuleType_1.RuleType.IP,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: '1.1.1.1',
                active: true,
            };
            const ipWhitelist = {
                id: 2,
                type: RuleType_1.RuleType.IP,
                mode: RuleMode_1.RuleMode.WHITELIST,
                value: '8.8.8.8',
                active: true,
            };
            await repository.save(ipBlacklist);
            await repository.save(ipWhitelist);
            const result = await useCase.execute();
            expect(result.ips.blacklist).toHaveLength(1);
            expect(result.ips.whitelist).toHaveLength(1);
            expect(result.ips.blacklist[0].value).toBe('1.1.1.1');
            expect(result.ips.whitelist[0].value).toBe('8.8.8.8');
        });
        it('should return all rule types when no filter applied', async () => {
            await repository.save({
                id: 1,
                type: RuleType_1.RuleType.IP,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: '1.1.1.1',
                active: true,
            });
            await repository.save({
                id: 2,
                type: RuleType_1.RuleType.DOMAIN,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: 'malware.com',
                active: true,
            });
            await repository.save({
                id: 3,
                type: RuleType_1.RuleType.PORT,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: '8080',
                active: true,
            });
            const result = await useCase.execute();
            expect(result.ips.blacklist).toHaveLength(1);
            expect(result.domains.blacklist).toHaveLength(1);
            expect(result.ports.blacklist).toHaveLength(1);
        });
    });
    describe('Get rules by type', () => {
        beforeEach(async () => {
            await repository.save({
                id: 1,
                type: RuleType_1.RuleType.IP,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: '1.1.1.1',
                active: true,
            });
            await repository.save({
                id: 2,
                type: RuleType_1.RuleType.DOMAIN,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: 'malware.com',
                active: true,
            });
            await repository.save({
                id: 3,
                type: RuleType_1.RuleType.PORT,
                mode: RuleMode_1.RuleMode.BLACKLIST,
                value: '8080',
                active: true,
            });
        });
        it('should return only IP rules when type is ip', async () => {
            const result = await useCase.execute(RuleType_1.RuleType.IP);
            expect(result).toEqual({
                ip: {
                    blacklist: expect.arrayContaining([expect.objectContaining({ value: '1.1.1.1' })]),
                    whitelist: [],
                },
            });
        });
        it('should return only domain rules when type is domain', async () => {
            const result = await useCase.execute(RuleType_1.RuleType.DOMAIN);
            expect(result).toEqual({
                domain: {
                    blacklist: expect.arrayContaining([expect.objectContaining({ value: 'malware.com' })]),
                    whitelist: [],
                },
            });
        });
        it('should return only port rules when type is port', async () => {
            const result = await useCase.execute(RuleType_1.RuleType.PORT);
            expect(result).toEqual({
                port: {
                    blacklist: expect.arrayContaining([expect.objectContaining({ value: '8080' })]),
                    whitelist: [],
                },
            });
        });
    });
    describe('Active/inactive rules', () => {
        it('should include inactive rules', async () => {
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
                active: false,
            });
            const result = await useCase.execute();
            expect(result.ips.blacklist).toHaveLength(2);
        });
    });
    describe('Mixed modes and types', () => {
        it('should organize complex rule sets correctly', async () => {
            const rules = [
                { id: 1, type: RuleType_1.RuleType.IP, mode: RuleMode_1.RuleMode.BLACKLIST, value: '1.1.1.1', active: true },
                { id: 2, type: RuleType_1.RuleType.IP, mode: RuleMode_1.RuleMode.WHITELIST, value: '8.8.8.8', active: true },
                { id: 3, type: RuleType_1.RuleType.DOMAIN, mode: RuleMode_1.RuleMode.BLACKLIST, value: 'bad.com', active: true },
                { id: 4, type: RuleType_1.RuleType.DOMAIN, mode: RuleMode_1.RuleMode.WHITELIST, value: 'good.com', active: true },
                { id: 5, type: RuleType_1.RuleType.PORT, mode: RuleMode_1.RuleMode.BLACKLIST, value: '23', active: true },
                { id: 6, type: RuleType_1.RuleType.PORT, mode: RuleMode_1.RuleMode.WHITELIST, value: '443', active: true },
            ];
            for (const rule of rules) {
                await repository.save(rule);
            }
            const result = await useCase.execute();
            expect(result.ips.blacklist).toHaveLength(1);
            expect(result.ips.whitelist).toHaveLength(1);
            expect(result.domains.blacklist).toHaveLength(1);
            expect(result.domains.whitelist).toHaveLength(1);
            expect(result.ports.blacklist).toHaveLength(1);
            expect(result.ports.whitelist).toHaveLength(1);
        });
    });
});
//# sourceMappingURL=GetRulesUseCase.test.js.map