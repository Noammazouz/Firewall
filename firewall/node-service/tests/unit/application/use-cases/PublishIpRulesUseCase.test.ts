import { PublishIpRulesUseCase } from '../../../../src/application/use-cases/PublishIpRulesUseCase';
import {
  CommandPublisherPort,
  CreateRulesCommand,
} from '../../../../src/application/ports/out/CommandPublisherPort';
import { RuleMode } from '../../../../src/domain/enums/RuleMode';
import { RuleDirection } from '../../../../src/domain/enums/RuleDirection';
import { ValidationError } from '../../../../src/domain/errors/ValidationError';

const TEST_USER_ID = 1;
const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class RecordingPublisher implements CommandPublisherPort {
  public readonly calls: CreateRulesCommand[] = [];

  async publish(command: CreateRulesCommand): Promise<void> {
    this.calls.push(command);
  }
}

describe('PublishIpRulesUseCase', () => {
  let publisher: RecordingPublisher;
  let useCase: PublishIpRulesUseCase;

  beforeEach(() => {
    publisher = new RecordingPublisher();
    useCase = new PublishIpRulesUseCase(publisher);
  });

  it('publishes a command with a generated UUID operation_id', async () => {
    const operationId = await useCase.execute(
      ['1.1.1.1'],
      RuleMode.BLACKLIST,
      TEST_USER_ID,
      RuleDirection.ANY
    );

    expect(operationId).toMatch(UUID_V4_PATTERN);
    expect(publisher.calls).toHaveLength(1);
    expect(publisher.calls[0].operation_id).toBe(operationId);
  });

  it('builds the exact message contract, with user_id inside payload', async () => {
    await useCase.execute(['1.1.1.1', '8.8.8.8'], RuleMode.WHITELIST, TEST_USER_ID, RuleDirection.ANY);

    expect(publisher.calls[0]).toMatchObject({
      command_type: 'create_rules',
      payload: {
        type: 'ip',
        mode: RuleMode.WHITELIST,
        direction: 'any',
        values: ['1.1.1.1', '8.8.8.8'],
        user_id: TEST_USER_ID,
      },
    });
  });

  it('rejects an invalid IP address without publishing', async () => {
    await expect(
      useCase.execute(['999.999.999.999'], RuleMode.BLACKLIST, TEST_USER_ID, RuleDirection.ANY)
    ).rejects.toThrow(ValidationError);
    expect(publisher.calls).toHaveLength(0);
  });

  it('validates every value before publishing anything - a malformed third element leaves the publisher untouched', async () => {
    const values = ['1.1.1.1', '2.2.2.2', 'not-an-ip', '4.4.4.4', '5.5.5.5'];

    await expect(useCase.execute(values, RuleMode.BLACKLIST, TEST_USER_ID, RuleDirection.ANY)).rejects.toThrow(
      ValidationError
    );
    expect(publisher.calls).toHaveLength(0);
  });

  it('propagates a publisher failure without catching it', async () => {
    const failingPublisher: CommandPublisherPort = {
      publish: jest.fn().mockRejectedValue(new Error('broker unreachable')),
    };
    const failingUseCase = new PublishIpRulesUseCase(failingPublisher);

    await expect(
      failingUseCase.execute(['1.1.1.1'], RuleMode.BLACKLIST, TEST_USER_ID, RuleDirection.ANY)
    ).rejects.toThrow('broker unreachable');
  });
});
