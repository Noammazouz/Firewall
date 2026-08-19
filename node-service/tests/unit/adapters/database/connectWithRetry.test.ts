import { describeConnectionError } from '../../../../src/adapters/database/connectWithRetry';

/**
 * Regression tests for the "failed: " log line with nothing after it.
 *
 * The original code was `error instanceof Error ? error.message : String(error)`, which
 * looks exhaustive and is not: postgres.js throws an AggregateError for a refused
 * connection, and an AggregateError's own `message` is the empty string. Every retry
 * logged an empty reason, making a stopped database indistinguishable from a real bug.
 *
 * The shapes below were captured from a real postgres.js failure against a port with
 * nothing listening, not invented.
 */
describe('describeConnectionError', () => {
    it('surfaces the code when the message is empty, as postgres.js leaves it', () => {
        // Exactly what postgres.js produced: instanceof Error true, message "", code set.
        const error = new AggregateError([], '');
        (error as NodeJS.ErrnoException).code = 'ECONNREFUSED';

        const result = describeConnectionError(error);

        expect(result).toContain('ECONNREFUSED');
        expect(result.trim()).not.toBe('');
    });

    it('never returns an empty string, even with nothing useful to report', () => {
        // The specific failure being guarded against - an empty reason tells a reader
        // nothing and looks like the logger itself is broken.
        const error = new AggregateError([], '');

        expect(describeConnectionError(error)).toBe('AggregateError');
    });

    it('reports the underlying causes an AggregateError wraps', () => {
        const error = new AggregateError(
            [new Error('connect ECONNREFUSED 127.0.0.1:5433'), new Error('connect ECONNREFUSED ::1:5433')],
            ''
        );

        const result = describeConnectionError(error);

        expect(result).toContain('127.0.0.1:5433');
        expect(result).toContain('::1:5433');
    });

    it('deduplicates identical causes from the IPv4 and IPv6 attempts', () => {
        // localhost resolves to both; both fail the same way. Saying it twice adds nothing.
        const error = new AggregateError(
            [new Error('ECONNREFUSED'), new Error('ECONNREFUSED')],
            ''
        );

        expect(describeConnectionError(error)).toBe('(ECONNREFUSED)');
    });

    it('keeps a normal error message intact', () => {
        const result = describeConnectionError(new Error('password authentication failed'));

        expect(result).toBe('password authentication failed');
    });

    it('combines message and code when both are present', () => {
        const error = new Error('connect ETIMEDOUT');
        (error as NodeJS.ErrnoException).code = 'ETIMEDOUT';

        const result = describeConnectionError(error);

        expect(result).toContain('connect ETIMEDOUT');
        expect(result).toContain('ETIMEDOUT');
    });

    it('handles a non-Error throw', () => {
        expect(describeConnectionError('database exploded')).toBe('database exploded');
    });
});
