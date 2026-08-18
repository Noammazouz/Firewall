import { config, CONSTANTS, ENV_WAS_DEFAULTED } from './env';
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
import { Database } from '../adapters/database/db';

// Get logger singleton instance
const logger = Logger.getInstance();

async function main(): Promise<void> {
  if (ENV_WAS_DEFAULTED) {
    // ENV picks the database, so an unset ENV means this process is about to use the
    // dev database. Harmless on a laptop, and exactly what you want to hear about on
    // a server that was meant to be production.
    logger.warn(
      'ENV is not set - defaulting to "dev". This process will use the dev database. ' +
        'Set ENV=production explicitly for a production deployment.'
    );
  }

  await Database.init(config.DATABASE_URI, config.DB_USE_EXPONENTIAL_BACKOFF);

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
      // Redacted form - the assembled URI carries the database password.
      database: config.DATABASE_URI_REDACTED,
    });
  });
}

main().catch(error => {
  const message = error instanceof Error ? error.message : String(error);

  // Written straight to stderr rather than through the logger. Winston's transports
  // can flush asynchronously, and process.exit() does not wait for them - so the one
  // message explaining why the service refused to start is precisely the one at risk
  // of being cut off. A startup failure needs to be seen more than it needs to be
  // structured; once the server is up, normal errors go through the logger as usual.
  process.stderr.write(`Failed to start application: ${message}\n`);
  process.exit(1);
});
