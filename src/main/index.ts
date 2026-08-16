import { config, CONSTANTS } from './env';
import { Logger } from './Logger';
import { createServer } from '../adapters/in/http/server';
import { createFirewallRoutes } from '../adapters/in/http/routes/firewallRoutes';
//import { InMemoryRuleRepository } from '../adapters/out/persistence/InMemoryRuleRepository';
import { PostgresRuleRepository } from '../adapters/out/persistence/PostgresRuleRepository';
import { AddIpRulesUseCase } from '../application/use-cases/AddIpRulesUseCase';
import { AddDomainRulesUseCase } from '../application/use-cases/AddDomainRulesUseCase';
import { AddPortRulesUseCase } from '../application/use-cases/AddPortRulesUseCase';
import { RemoveRulesUseCase } from '../application/use-cases/RemoveRulesUseCase';
import { GetRulesUseCase } from '../application/use-cases/GetRulesUseCase';
import { UpdateRuleStatusUseCase } from '../application/use-cases/UpdateRuleStatusUseCase';
import { IpController } from '../adapters/in/http/controllers/IpController';
import { DomainController } from '../adapters/in/http/controllers/DomainController';
import { PortController } from '../adapters/in/http/controllers/PortController';
import { RulesController } from '../adapters/in/http/controllers/RulesController';
import { initDb } from '../adapters/database/db';
import "dotenv/config";

// Get logger singleton instance
const logger = Logger.getInstance();

async function main(): Promise<void> {
  await initDb(process.env.DATABASE_URL as string, config.DB_USE_EXPONENTIAL_BACKOFF);

  //const repository = new InMemoryRuleRepository();
  const repository = new PostgresRuleRepository();

  const addIpRules = new AddIpRulesUseCase(repository);
  const addDomainRules = new AddDomainRulesUseCase(repository);
  const addPortRules = new AddPortRulesUseCase(repository);
  const removeRules = new RemoveRulesUseCase(repository);
  const getRules = new GetRulesUseCase(repository);
  const updateRuleStatus = new UpdateRuleStatusUseCase(repository);

  const ipController = new IpController(addIpRules);
  const domainController = new DomainController(addDomainRules);
  const portController = new PortController(addPortRules);
  const rulesController = new RulesController(removeRules, getRules, updateRuleStatus);

  const firewallRoutes = createFirewallRoutes(
    ipController,
    domainController,
    portController,
    rulesController
  );

  const app = createServer(firewallRoutes);

  app.listen(config.PORT, () => {
    logger.info(`${CONSTANTS.APP_NAME} listening on port ${config.PORT}`, {
      port: config.PORT,
      environment: config.ENV,
      database: config.DATABASE_URI,
    });
  });
}

main().catch(error => {
  logger.error('Failed to start application', {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});
