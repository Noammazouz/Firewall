import { readFileSync } from 'fs';
import { join } from 'path';
import { ROUTING_SUFFIXES } from '../../../src/main/env';
import { ALL_COMMAND_TYPES } from '../../../src/domain/enums/CommandType';
import { VALID_BROKER_ENV, VALID_DB_ENV, withEnv } from '../../fixtures/env';

/**
 * Cross-language contract (Project 9, spec 22 §2, plan ruling 7): contracts/routing-keys.json is
 * the one mapping from command type to routing-key suffix. This test and
 * python-rule-service/tests/unit/test_routing_key_contract.py each assert their own service's
 * table equals the file, so the publisher and the consumer cannot disagree about a key - a
 * disagreement would mean a command published under a key no queue is bound to.
 */
const contract: Record<string, string> = JSON.parse(
  readFileSync(join(__dirname, '../../../../contracts/routing-keys.json'), 'utf-8')
) as Record<string, string>;

describe('routing-key contract (shared with the Python service)', () => {
  it('ROUTING_SUFFIXES equals contracts/routing-keys.json exactly', () => {
    expect(ROUTING_SUFFIXES).toStrictEqual(contract);
  });

  it('the file names every command type and nothing else', () => {
    expect(Object.keys(contract).sort()).toStrictEqual([...ALL_COMMAND_TYPES].sort());
  });

  it.each(ALL_COMMAND_TYPES)(
    'config.routingKeyFor(%s) is "<prefix>.<suffix from the file>"',
    type => {
      const { config } = withEnv({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });

      expect(config.routingKeyFor(type)).toBe(
        `${VALID_BROKER_ENV.RABBITMQ_ROUTING_PREFIX}.${contract[type]}`
      );
    }
  );

  it('gives the three command types three different keys', () => {
    const { config } = withEnv({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });

    expect(new Set(ALL_COMMAND_TYPES.map(type => config.routingKeyFor(type))).size).toBe(3);
  });
});
