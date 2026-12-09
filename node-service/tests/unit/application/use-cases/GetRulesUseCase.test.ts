import { GetRulesUseCase } from '../../../../src/application/use-cases/GetRulesUseCase';
import { SeedableRuleRepository } from '../../../fixtures/SeedableRuleRepository';
import { FirewallRule } from '../../../../src/domain/entities/FirewallRule';
import { RuleMode } from '../../../../src/domain/enums/RuleMode';
import { RuleType } from '../../../../src/domain/enums/RuleType';
import { RuleDirection } from '../../../../src/domain/enums/RuleDirection';

const TEST_USER_ID = 1;

describe('GetRulesUseCase', () => {
  let useCase: GetRulesUseCase;
  let repository: SeedableRuleRepository;

  beforeEach(() => {
    repository = new SeedableRuleRepository();
    useCase = new GetRulesUseCase(repository);
  });

  describe('Get all rules', () => {
    it('should return empty structure when no rules exist', async () => {
      const result = await useCase.execute(TEST_USER_ID);

      expect(result).toEqual({
        ips: { blacklist: [], whitelist: [] },
        domains: { blacklist: [], whitelist: [] },
        ports: { blacklist: [], whitelist: [] },
      });
    });

    it('should organize IP rules by mode', async () => {
      const ipBlacklist: FirewallRule = {
        id: 1,
        userId: TEST_USER_ID,
        type: RuleType.IP,
        mode: RuleMode.BLACKLIST,
        direction: RuleDirection.ANY,
        value: '1.1.1.1',
        active: true,
        expiresAt: null,
      };
      const ipWhitelist: FirewallRule = {
        id: 2,
        userId: TEST_USER_ID,
        type: RuleType.IP,
        mode: RuleMode.WHITELIST,
        direction: RuleDirection.ANY,
        value: '8.8.8.8',
        active: true,
        expiresAt: null,
      };

      repository.seed([ipBlacklist]);
      repository.seed([ipWhitelist]);

      const result = await useCase.execute(TEST_USER_ID);

      expect(result.ips.blacklist).toHaveLength(1);
      expect(result.ips.whitelist).toHaveLength(1);
      expect(result.ips.blacklist[0].value).toBe('1.1.1.1');
      expect(result.ips.whitelist[0].value).toBe('8.8.8.8');
    });

    it('should return all rule types when no filter applied', async () => {
      repository.seed([
        {
          id: 1,
          userId: TEST_USER_ID,
          type: RuleType.IP,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: '1.1.1.1',
          active: true,
          expiresAt: null,
        },
      ]);
      repository.seed([
        {
          id: 2,
          userId: TEST_USER_ID,
          type: RuleType.DOMAIN,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: 'malware.com',
          active: true,
          expiresAt: null,
        },
      ]);
      repository.seed([
        {
          id: 3,
          userId: TEST_USER_ID,
          type: RuleType.PORT,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: '8080',
          active: true,
          expiresAt: null,
        },
      ]);

      const result = await useCase.execute(TEST_USER_ID);

      expect(result.ips.blacklist).toHaveLength(1);
      expect(result.domains.blacklist).toHaveLength(1);
      expect(result.ports.blacklist).toHaveLength(1);
    });
  });

  describe('Get rules by type', () => {
    beforeEach(async () => {
      repository.seed([
        {
          id: 1,
          userId: TEST_USER_ID,
          type: RuleType.IP,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: '1.1.1.1',
          active: true,
          expiresAt: null,
        },
      ]);
      repository.seed([
        {
          id: 2,
          userId: TEST_USER_ID,
          type: RuleType.DOMAIN,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: 'malware.com',
          active: true,
          expiresAt: null,
        },
      ]);
      repository.seed([
        {
          id: 3,
          userId: TEST_USER_ID,
          type: RuleType.PORT,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: '8080',
          active: true,
          expiresAt: null,
        },
      ]);
    });

    it('should return only IP rules when type is ip', async () => {
      const result = await useCase.execute(TEST_USER_ID, RuleType.IP);

      expect(result).toEqual({
        ip: {
          blacklist: expect.arrayContaining([expect.objectContaining({ value: '1.1.1.1' })]),
          whitelist: [],
        },
      });
    });

    it('should return only domain rules when type is domain', async () => {
      const result = await useCase.execute(TEST_USER_ID, RuleType.DOMAIN);

      expect(result).toEqual({
        domain: {
          blacklist: expect.arrayContaining([expect.objectContaining({ value: 'malware.com' })]),
          whitelist: [],
        },
      });
    });

    it('should return only port rules when type is port', async () => {
      const result = await useCase.execute(TEST_USER_ID, RuleType.PORT);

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
      repository.seed([
        {
          id: 1,
          userId: TEST_USER_ID,
          type: RuleType.IP,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: '1.1.1.1',
          active: true,
          expiresAt: null,
        },
      ]);
      repository.seed([
        {
          id: 2,
          userId: TEST_USER_ID,
          type: RuleType.IP,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: '2.2.2.2',
          active: false,
          expiresAt: null,
        },
      ]);

      const result = await useCase.execute(TEST_USER_ID);

      expect(result.ips.blacklist).toHaveLength(2);
    });
  });

  describe('Mixed modes and types', () => {
    it('should organize complex rule sets correctly', async () => {
      const rules: FirewallRule[] = [
        {
          id: 1,
          userId: TEST_USER_ID,
          type: RuleType.IP,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: '1.1.1.1',
          active: true,
          expiresAt: null,
        },
        {
          id: 2,
          userId: TEST_USER_ID,
          type: RuleType.IP,
          mode: RuleMode.WHITELIST,
          direction: RuleDirection.ANY,
          value: '8.8.8.8',
          active: true,
          expiresAt: null,
        },
        {
          id: 3,
          userId: TEST_USER_ID,
          type: RuleType.DOMAIN,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: 'bad.com',
          active: true,
          expiresAt: null,
        },
        {
          id: 4,
          userId: TEST_USER_ID,
          type: RuleType.DOMAIN,
          mode: RuleMode.WHITELIST,
          direction: RuleDirection.ANY,
          value: 'good.com',
          active: true,
          expiresAt: null,
        },
        {
          id: 5,
          userId: TEST_USER_ID,
          type: RuleType.PORT,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: '23',
          active: true,
          expiresAt: null,
        },
        {
          id: 6,
          userId: TEST_USER_ID,
          type: RuleType.PORT,
          mode: RuleMode.WHITELIST,
          direction: RuleDirection.ANY,
          value: '443',
          active: true,
          expiresAt: null,
        },
      ];

      for (const rule of rules) {
        repository.seed([rule]);
      }

      const result = await useCase.execute(TEST_USER_ID);

      expect(result.ips.blacklist).toHaveLength(1);
      expect(result.ips.whitelist).toHaveLength(1);
      expect(result.domains.blacklist).toHaveLength(1);
      expect(result.domains.whitelist).toHaveLength(1);
      expect(result.ports.blacklist).toHaveLength(1);
      expect(result.ports.whitelist).toHaveLength(1);
    });
  });
});
