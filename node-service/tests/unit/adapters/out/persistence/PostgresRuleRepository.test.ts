import { PostgresRuleRepository } from '../../../../../src/adapters/out/persistence/PostgresRuleRepository';
import { Database } from '../../../../../src/adapters/database/db';
import { rulesTable } from '../../../../../src/adapters/database/schema';
import { RuleType } from '../../../../../src/domain/enums/RuleType';
import { RuleDirection } from '../../../../../src/domain/enums/RuleDirection';

jest.mock('../../../../../src/adapters/database/db', () => ({
  Database: { getInstance: jest.fn() },
}));

type RuleRow = typeof rulesTable.$inferSelect;

const ROW: RuleRow = {
  id: 7,
  userId: 1,
  type: 'ip',
  mode: 'blacklist',
  direction: RuleDirection.SRC,
  value: '203.0.113.90',
  active: true,
  createdAt: new Date('2026-12-09T00:00:00Z'),
  updatedAt: new Date('2026-12-09T00:00:00Z'),
  expiresAt: null,
};

/** A Drizzle select chain whose `where` resolves to the given rows. */
function stubSelect(rows: RuleRow[]): void {
  const where = jest.fn().mockResolvedValue(rows);
  const from = jest.fn().mockReturnValue({ where });
  const select = jest.fn().mockReturnValue({ from });
  (Database.getInstance as jest.Mock).mockReturnValue({ select });
}

describe('PostgresRuleRepository.toDomain - direction mapping (spec 32)', () => {
  const repository = new PostgresRuleRepository();

  it.each([RuleDirection.SRC, RuleDirection.DST, RuleDirection.ANY])(
    'findAll returns the stored direction "%s"',
    async direction => {
      stubSelect([{ ...ROW, direction }]);

      const [rule] = await repository.findAll(1);

      expect(rule.direction).toBe(direction);
    }
  );

  it('findByType returns the stored direction too', async () => {
    stubSelect([{ ...ROW, direction: RuleDirection.DST }]);

    const [rule] = await repository.findByType(RuleType.IP, 1);

    expect(rule.direction).toBe('dst');
  });

  it('a port row is mapped with its value as a number and direction any', async () => {
    stubSelect([{ ...ROW, type: 'port', value: '59100', direction: RuleDirection.ANY }]);

    const [rule] = await repository.findAll(1);

    expect(rule).toMatchObject({ value: 59100, direction: 'any' });
  });
});
