import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { PublishIpRulesUseCase } from '../../../../src/application/use-cases/PublishIpRulesUseCase';
import { PublishDomainRulesUseCase } from '../../../../src/application/use-cases/PublishDomainRulesUseCase';
import { PublishPortRulesUseCase } from '../../../../src/application/use-cases/PublishPortRulesUseCase';
import { PublishDeleteRulesUseCase } from '../../../../src/application/use-cases/PublishDeleteRulesUseCase';
import { PublishSetRuleStatusUseCase } from '../../../../src/application/use-cases/PublishSetRuleStatusUseCase';
import {
  CommandPublisherPort,
  RuleCommand,
} from '../../../../src/application/ports/out/CommandPublisherPort';
import { RuleMode } from '../../../../src/domain/enums/RuleMode';
import { ValidationError } from '../../../../src/domain/errors/ValidationError';
import { FakeCommandPublisher } from '../../../fixtures/FakeCommandPublisher';

/**
 * Spec 22 §4 and §7: the four Publish…UseCases that replace AddDomainRules / AddPortRules /
 * RemoveRules / UpdateRuleStatus. Each validates every value BEFORE generating an id, builds the
 * command and publishes it; none touches a repository.
 */
const USER_ID = 4;
const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('Publish…UseCases (spec 22)', () => {
  let publisher: FakeCommandPublisher;

  beforeEach(() => {
    publisher = new FakeCommandPublisher();
  });

  describe('PublishDomainRulesUseCase', () => {
    it('publishes one create_rules/domain command and resolves to its operation_id', async () => {
      const operationId = await new PublishDomainRulesUseCase(publisher).execute(
        ['malware.com', 'spam.net'],
        RuleMode.BLACKLIST,
        USER_ID
      );

      expect(operationId).toMatch(UUID_V4_PATTERN);
      expect(publisher.calls).toStrictEqual([
        {
          operation_id: operationId,
          command_type: 'create_rules',
          payload: {
            type: 'domain',
            mode: RuleMode.BLACKLIST,
            values: ['malware.com', 'spam.net'],
            user_id: USER_ID,
          },
        },
      ]);
    });

    it('publishes the normalized form: trimmed and lower-cased', async () => {
      await new PublishDomainRulesUseCase(publisher).execute(
        ['  Example.COM ', 'Sub.Domain.ORG\n'],
        RuleMode.WHITELIST,
        USER_ID
      );

      expect(publisher.calls[0].payload).toMatchObject({
        values: ['example.com', 'sub.domain.org'],
      });
    });

    it.each([
      ['a scheme', ['good.com', 'https://bad.com']],
      ['a path', ['a.com/path', 'good.com']],
      ['no dot', ['good.com', 'localhost', 'other.com']],
      ['an empty string', ['']],
    ])(
      'rejects a batch containing %s with INVALID_DOMAIN and publishes nothing',
      async (_l, values) => {
        await expect(
          new PublishDomainRulesUseCase(publisher).execute(values, RuleMode.BLACKLIST, USER_ID)
        ).rejects.toMatchObject({ code: 'INVALID_DOMAIN' });
        expect(publisher.calls).toHaveLength(0);
      }
    );

    it('rejects an empty list without publishing', async () => {
      await expect(
        new PublishDomainRulesUseCase(publisher).execute([], RuleMode.BLACKLIST, USER_ID)
      ).rejects.toThrow(ValidationError);
      expect(publisher.calls).toHaveLength(0);
    });
  });

  describe('PublishPortRulesUseCase', () => {
    it('publishes one create_rules/port command with integer values', async () => {
      const operationId = await new PublishPortRulesUseCase(publisher).execute(
        [22, 443],
        RuleMode.WHITELIST,
        USER_ID
      );

      expect(publisher.calls).toStrictEqual([
        {
          operation_id: operationId,
          command_type: 'create_rules',
          payload: { type: 'port', mode: RuleMode.WHITELIST, values: [22, 443], user_id: USER_ID },
        },
      ]);
    });

    it.each([[[22, 0]], [[65536]], [[1.5]], [[-1, 80]]])(
      'rejects %j with INVALID_PORT and publishes nothing',
      async values => {
        await expect(
          new PublishPortRulesUseCase(publisher).execute(values, RuleMode.BLACKLIST, USER_ID)
        ).rejects.toMatchObject({ code: 'INVALID_PORT' });
        expect(publisher.calls).toHaveLength(0);
      }
    );

    it('rejects an empty list without publishing', async () => {
      await expect(
        new PublishPortRulesUseCase(publisher).execute([], RuleMode.BLACKLIST, USER_ID)
      ).rejects.toThrow(ValidationError);
      expect(publisher.calls).toHaveLength(0);
    });
  });

  describe('PublishDeleteRulesUseCase', () => {
    it('publishes one delete_rules command with the ids as given', async () => {
      const operationId = await new PublishDeleteRulesUseCase(publisher).execute(
        [5, 6, 5],
        USER_ID
      );

      expect(publisher.calls).toStrictEqual([
        {
          operation_id: operationId,
          command_type: 'delete_rules',
          payload: { ids: [5, 6, 5], user_id: USER_ID },
        },
      ]);
    });

    it('rejects an empty list without publishing', async () => {
      await expect(new PublishDeleteRulesUseCase(publisher).execute([], USER_ID)).rejects.toThrow(
        ValidationError
      );
      expect(publisher.calls).toHaveLength(0);
    });
  });

  describe('PublishSetRuleStatusUseCase', () => {
    it.each([true, false])('publishes one set_rule_status command with active=%s', async active => {
      const operationId = await new PublishSetRuleStatusUseCase(publisher).execute(
        [7],
        active,
        USER_ID
      );

      expect(publisher.calls).toStrictEqual([
        {
          operation_id: operationId,
          command_type: 'set_rule_status',
          payload: { ids: [7], active, user_id: USER_ID },
        },
      ]);
    });

    it('rejects an empty list without publishing', async () => {
      await expect(
        new PublishSetRuleStatusUseCase(publisher).execute([], true, USER_ID)
      ).rejects.toThrow(ValidationError);
      expect(publisher.calls).toHaveLength(0);
    });
  });

  it('each use case gives every command its own operation_id', async () => {
    const first = await new PublishDeleteRulesUseCase(publisher).execute([1], USER_ID);
    const second = await new PublishDeleteRulesUseCase(publisher).execute([1], USER_ID);

    expect(first).not.toBe(second);
  });

  it('propagates a publisher failure unchanged (the error handler turns it into a 503)', async () => {
    const failing: CommandPublisherPort = {
      publish: jest.fn().mockRejectedValue(new Error('broker unreachable')),
    };

    await expect(
      new PublishPortRulesUseCase(failing).execute([80], RuleMode.BLACKLIST, USER_ID)
    ).rejects.toThrow('broker unreachable');
    await expect(
      new PublishSetRuleStatusUseCase(failing).execute([1], true, USER_ID)
    ).rejects.toThrow('broker unreachable');
  });
});

/**
 * Spec 22 §7 "contract": the command each use case builds, with `operation_id` replaced,
 * deep-equals the matching file in contracts/commands/valid/ - the same files Python's
 * test_command_contract.py must accept. Same values in, so Node publishes exactly what Python
 * was proven to accept.
 */
describe('commands deep-equal contracts/commands/valid/*.json', () => {
  const VALID_DIR = join(__dirname, '../../../../../contracts/commands/valid');

  /** Feeds a contract file's own values into the use case that owns its command shape. */
  async function buildWithUseCase(
    file: RuleCommand,
    publisher: CommandPublisherPort
  ): Promise<void> {
    if (file.command_type === 'create_rules') {
      const { payload } = file;
      switch (payload.type) {
        case 'ip':
          await new PublishIpRulesUseCase(publisher).execute(
            [...payload.values],
            payload.mode,
            payload.user_id,
            payload.direction
          );
          return;
        case 'domain':
          await new PublishDomainRulesUseCase(publisher).execute(
            [...payload.values],
            payload.mode,
            payload.user_id
          );
          return;
        case 'port':
          await new PublishPortRulesUseCase(publisher).execute(
            [...payload.values],
            payload.mode,
            payload.user_id
          );
          return;
      }
    }
    if (file.command_type === 'delete_rules') {
      await new PublishDeleteRulesUseCase(publisher).execute(
        [...file.payload.ids],
        file.payload.user_id
      );
      return;
    }
    await new PublishSetRuleStatusUseCase(publisher).execute(
      [...file.payload.ids],
      file.payload.active,
      file.payload.user_id
    );
  }

  const files = readdirSync(VALID_DIR).filter(name => name.endsWith('.json'));

  it('covers all eight valid contract files', () => {
    expect(files.sort()).toStrictEqual([
      'create_domain.json',
      'create_domain_ipv4_looking.json',
      'create_ip.json',
      'create_ip_with_direction.json',
      'create_port.json',
      'delete_rules.json',
      'set_rule_status_activate.json',
      'set_rule_status_deactivate.json',
    ]);
  });

  it.each(files)('%s', async name => {
    const file = JSON.parse(readFileSync(join(VALID_DIR, name), 'utf-8')) as RuleCommand;
    const publisher = new FakeCommandPublisher();

    await buildWithUseCase(file, publisher);

    expect(publisher.calls).toHaveLength(1);
    expect({ ...publisher.calls[0], operation_id: file.operation_id }).toStrictEqual(file);
  });
});
