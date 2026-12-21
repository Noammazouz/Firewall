import { getTableConfig } from 'drizzle-orm/pg-core';
import { rulesTable, usersTable } from '../../../../src/adapters/database/schema';

/**
 * Drizzle builds a table's foreign key and index definitions lazily, through callbacks that
 * only run when something asks for the table's config. These tests ask, and so assert what
 * the read side believes about the schema that Python's alembic migrations own: a rule
 * belongs to a user, and (user_id, type, value) is unique.
 */
describe('rulesTable', () => {
  it('references users.id through user_id', () => {
    const { foreignKeys } = getTableConfig(rulesTable);

    expect(foreignKeys).toHaveLength(1);
    const { columns, foreignColumns } = foreignKeys[0].reference();
    expect(columns.map(column => column.name)).toEqual(['user_id']);
    expect(foreignColumns).toEqual([usersTable.id]);
  });

  it('has the unique index on (user_id, type, value) and no other', () => {
    const { indexes } = getTableConfig(rulesTable);

    expect(indexes).toHaveLength(1);
    expect(indexes[0].config.name).toBe('unique_user_id_type_value');
    expect(indexes[0].config.unique).toBe(true);
    expect(
      indexes[0].config.columns.map(column => (column as unknown as { name: string }).name)
    ).toEqual(['user_id', 'type', 'value']);
  });
});
