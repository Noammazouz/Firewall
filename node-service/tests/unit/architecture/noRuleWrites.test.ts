import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative, sep } from 'path';
import { RuleRepositoryPort } from '../../../src/application/ports/out/RuleRepositoryPort';
import { InMemoryRuleRepository } from '../../../src/adapters/out/persistence/InMemoryRuleRepository';

/**
 * Architecture guard (Project 9, plan ruling 12, spec 22 §6): Node does not write firewall
 * configuration. Every create / delete / status change is a command on the queue and Python is
 * the only writer of `rules`. This scans the SOURCE of every .ts file under src/ and scripts/ so
 * a write cannot come back quietly - through the repository, a new adapter, a script or a raw SQL
 * string.
 *
 * The one permitted write is `scripts/seed.ts` inserting into `usersTable` (it creates the dev
 * user, not a rule; moved out of src/ by spec 33). It is matched explicitly, not by skipping the
 * file, and the scan must find it: that positive control proves the scanner actually sees drizzle
 * writes.
 */
const SERVICE_ROOT = join(__dirname, '../../..');
const SCANNED_ROOTS = [join(SERVICE_ROOT, 'src'), join(SERVICE_ROOT, 'scripts')];

/** The tables drizzle defines in schema.ts. */
const TABLE_IDENTIFIERS = ['usersTable', 'rulesTable'];

/** The only write allowed in src/ and scripts/: the dev-user seed. */
const ALLOWED_WRITES = ['scripts/seed.ts: insert(usersTable)'];

/**
 * The repository write methods spec 22 removed; none may reappear anywhere in src/. The eighth,
 * `updateStatus`, is not listed: `RulesController.updateStatus` is the PATCH /rules/status HTTP
 * handler and keeps that name. A repository `updateStatus` would still be caught - by the
 * table-write scan above (its body needs `.update(rulesTable)`) and by the type-level check.
 * `save` is not listed either (too common a word); the same two checks cover it.
 */
const REMOVED_WRITE_METHODS = [
  'saveMany',
  'deleteMany',
  'deleteById',
  'updateManyStatuses',
  'findDuplicate',
  'getNextId',
];

function listSourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap(entry => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      return listSourceFiles(path);
    }
    return path.endsWith('.ts') ? [path] : [];
  });
}

interface SourceFile {
  readonly name: string;
  readonly text: string;
}

const sources: SourceFile[] = SCANNED_ROOTS.flatMap(listSourceFiles).map(path => ({
  name: relative(SERVICE_ROOT, path).split(sep).join('/'),
  text: readFileSync(path, 'utf-8'),
}));

/** Every `.insert(<table>)`, `.update(<table>)`, `.delete(<table>)` in src/, as `file: op(table)`. */
function findTableWrites(): string[] {
  const writePattern = new RegExp(
    String.raw`\.(insert|update|delete)\(\s*(${TABLE_IDENTIFIERS.join('|')})\b`,
    'g'
  );
  return sources.flatMap(({ name, text }) =>
    [...text.matchAll(writePattern)].map(match => `${name}: ${match[1]}(${match[2]})`)
  );
}

describe('architecture: Node never writes the rules table (plan ruling 12)', () => {
  it('scans a non-trivial number of source files', () => {
    expect(sources.length).toBeGreaterThan(20);
  });

  it('finds exactly the one allowed write - seed.ts inserting the dev user - and nothing else', () => {
    expect(findTableWrites()).toStrictEqual(ALLOWED_WRITES);
  });

  it('never aliases rulesTable, which would hide a write from the scan above', () => {
    const aliasPattern = /(=\s*rulesTable\b|rulesTable\s+as\s+\w+)/;
    expect(sources.filter(({ text }) => aliasPattern.test(text)).map(({ name }) => name)).toEqual(
      []
    );
  });

  it('has no raw SQL that writes to rules', () => {
    const rawWritePattern = /\b(insert\s+into|update|delete\s+from)\s+"?rules"?\b/i;
    expect(
      sources.filter(({ text }) => rawWritePattern.test(text)).map(({ name }) => name)
    ).toEqual([]);
  });

  it.each(REMOVED_WRITE_METHODS)('no source file mentions the removed write method %s', method => {
    const pattern = new RegExp(String.raw`\b${method}\b`);
    expect(sources.filter(({ text }) => pattern.test(text)).map(({ name }) => name)).toEqual([]);
  });

  it('RuleRepositoryPort exposes no write method (type-level check)', () => {
    const port: RuleRepositoryPort = new InMemoryRuleRepository();

    // If a write method is added back to the port, this directive becomes unused and ts-jest
    // fails the suite at compile time - the port cannot quietly regain `saveMany`.
    // @ts-expect-error - RuleRepositoryPort has no saveMany (plan ruling 12).
    expect(port.saveMany).toBeUndefined();
  });
});
