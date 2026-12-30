import { performance } from 'perf_hooks';
import { createContext, Script } from 'vm';
import { Domain } from '../../../../src/domain/value-objects/Domain';

/**
 * Spec 47 D (row S8): a domain check that backtracks catastrophically must turn this red.
 *
 * Every input is refused at the very end, which is where backtracking starts, and is built from a repeated
 * part and a fixed ending, so that doubling `k` makes only the repeated part longer. A ratio, not a limit
 * in milliseconds, so the machine's speed and load do not matter: linear work takes about 2 times as long
 * for an input twice as long, quadratic work about 4. The same method as `_growth` in
 * `python-rule-service/tests/unit/test_value_objects.py`.
 *
 * A pattern can also keep the limit of 63 characters per label and still backtrack catastrophically inside
 * it. The long shapes are then refused for their length at once, so one more case checks a refused label
 * that fits in the limit. It cannot be doubled, so it has no ratio, only the hard end of `HANG_LIMIT_MS`.
 *
 * What this covers is these inputs. A pattern that is slow only on another shape passes.
 */
const HOSTILE: readonly (readonly [string, (k: number) => string])[] = [
  ['one long label', (k): string => 'a'.repeat(50_000 * k) + '!.com'],
  ['many short labels', (k): string => 'a.'.repeat(50_000 * k) + '-'],
  ['many full labels', (k): string => ('a'.repeat(63) + '.').repeat(1_500 * k) + '-'],
  ['hyphens, the optional middle of the pattern', (k): string => 'a-'.repeat(50_000 * k) + '.com'],
  ['spaces, for trim()', (k): string => 'a' + ' '.repeat(50_000 * k) + '!.com'],
];

/** The longest a label may be, less one for the `!` that gets it refused. */
const REFUSED_LABEL_WITHIN_LIMIT = 'a'.repeat(62) + '!.com';

const MOST_GROWTH = 3;
const FEWEST_RUNS = 9;
const MOST_RUNS = 60;

/**
 * Jest cannot interrupt a regular expression: a really bad one would not turn the test red, it would hang
 * the run. `node:vm` with a `timeout` can. This limit does not measure speed, today's calls take a few
 * milliseconds; it only turns "hangs" into "red".
 */
const HANG_LIMIT_MS = 2_000;
const CALL = new Script('call()');

function interruptible<T>(call: () => T): T {
  return CALL.runInContext(createContext({ call }), { timeout: HANG_LIMIT_MS }) as T;
}

function millisecondsToCheck(...inputs: string[]): number {
  return interruptible(() => {
    const started = performance.now();
    for (const input of inputs) {
      Domain.isValid(input);
    }
    return performance.now() - started;
  });
}

/**
 * The two are timed alternately and the fastest run of each counts: catastrophic backtracking is slow on
 * *every* run, a scheduler or GC pause is not. The short input is checked twice in one run, so both runs
 * last about as long: a shorter one more often fits into a moment on a fast, idle core, which made linear
 * work look quadratic on a busy machine. For the same reason it goes on until the ratio is within the limit
 * or the runs are used up. Quadratic work stays near 4 however often it is timed.
 */
function growth(short: string, long: string): number {
  let bestShortTwice = Infinity;
  let bestLong = Infinity;
  let ratio = Infinity;
  for (let run = 1; run <= MOST_RUNS; run += 1) {
    bestShortTwice = Math.min(bestShortTwice, millisecondsToCheck(short, short));
    bestLong = Math.min(bestLong, millisecondsToCheck(long));
    ratio = bestLong / (bestShortTwice / 2);
    if (run >= FEWEST_RUNS && ratio <= MOST_GROWTH) {
      break;
    }
  }
  return ratio;
}

describe('Domain - ReDoS', () => {
  const ratios: number[] = [];

  afterAll(() => {
    process.stdout.write(`highest ratio: ${Math.max(...ratios).toFixed(2)}\n`);
  });

  it('a long label within the 63 characters: refused before the hard end', () => {
    expect(interruptible(() => Domain.isValid(REFUSED_LABEL_WITHIN_LIMIT))).toBe(false);
  });

  it.each(HOSTILE)(
    '%s: refused, and twice as long takes at most 3 times as long',
    (_name, shape) => {
      const short = shape(1);
      const long = shape(2);
      expect(interruptible(() => Domain.isValid(short))).toBe(false);
      expect(interruptible(() => Domain.isValid(long))).toBe(false);

      const ratio = growth(short, long);
      ratios.push(ratio);

      expect(ratio).toBeLessThanOrEqual(MOST_GROWTH);
    }
  );
});
