import { Express } from 'express';
import { createServer } from '../../src/adapters/in/http/server';
import { createFirewallRoutes } from '../../src/adapters/in/http/routes/firewallRoutes';
import { IpController } from '../../src/adapters/in/http/controllers/IpController';
import { DomainController } from '../../src/adapters/in/http/controllers/DomainController';
import { PortController } from '../../src/adapters/in/http/controllers/PortController';
import { RulesController } from '../../src/adapters/in/http/controllers/RulesController';
import { InMemoryRuleRepository } from '../../src/adapters/out/persistence/InMemoryRuleRepository';
import { PublishIpRulesUseCase } from '../../src/application/use-cases/PublishIpRulesUseCase';
import { PublishDomainRulesUseCase } from '../../src/application/use-cases/PublishDomainRulesUseCase';
import { PublishPortRulesUseCase } from '../../src/application/use-cases/PublishPortRulesUseCase';
import { PublishDeleteRulesUseCase } from '../../src/application/use-cases/PublishDeleteRulesUseCase';
import { PublishSetRuleStatusUseCase } from '../../src/application/use-cases/PublishSetRuleStatusUseCase';
import { GetRulesUseCase } from '../../src/application/use-cases/GetRulesUseCase';
import { CommandPublisherPort } from '../../src/application/ports/out/CommandPublisherPort';
import { RuleRepositoryPort } from '../../src/application/ports/out/RuleRepositoryPort';

/**
 * The real Express app wired exactly as src/main/index.ts wires it - every write route through
 * its Publish…UseCase on the given publisher, GET /rules through GetRulesUseCase on the given
 * repository - with only the two outbound ports supplied by the test. One copy, so a wiring
 * change in index.ts is mirrored once rather than in every HTTP test file.
 */
export function buildTestApp(
  publisher: CommandPublisherPort,
  repository: RuleRepositoryPort = new InMemoryRuleRepository()
): Express {
  return createServer(
    createFirewallRoutes(
      new IpController(new PublishIpRulesUseCase(publisher)),
      new DomainController(new PublishDomainRulesUseCase(publisher)),
      new PortController(new PublishPortRulesUseCase(publisher)),
      new RulesController(
        new PublishDeleteRulesUseCase(publisher),
        new GetRulesUseCase(repository),
        new PublishSetRuleStatusUseCase(publisher)
      )
    )
  );
}
