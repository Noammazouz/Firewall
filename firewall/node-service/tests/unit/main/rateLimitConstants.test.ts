import { CONSTANTS } from '../../../src/main/env';

/** Requests per 15 minutes made by the kernel agent polling GET /rules every 5 seconds. */
const AGENT_POLLS_PER_WINDOW_AT_5S = (15 * 60) / 5;

describe('CONSTANTS.RATE_LIMIT (spec 30)', () => {
  it('keeps the write limit at 100 requests per 15 minutes', () => {
    expect(CONSTANTS.RATE_LIMIT.WRITE.MAX_REQUESTS).toBe(100);
    expect(CONSTANTS.RATE_LIMIT.WRITE.WINDOW_MS).toBe(15 * 60 * 1000);
  });

  it('sets the read limit at 1000 requests per 15 minutes', () => {
    expect(CONSTANTS.RATE_LIMIT.READ.MAX_REQUESTS).toBe(1000);
    expect(CONSTANTS.RATE_LIMIT.READ.WINDOW_MS).toBe(15 * 60 * 1000);
  });

  it('leaves the read limit more than 5x the agent poll rate at a 5 second interval', () => {
    expect(AGENT_POLLS_PER_WINDOW_AT_5S).toBe(180);
    expect(CONSTANTS.RATE_LIMIT.READ.MAX_REQUESTS).toBeGreaterThan(5 * AGENT_POLLS_PER_WINDOW_AT_5S);
  });
});
