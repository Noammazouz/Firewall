import { createServer } from './adapters/in/http/server';
import { createFirewallRoutes } from './adapters/in/http/routes/firewallRoutes';
import { InMemoryRuleRepository } from './adapters/out/persistence/InMemoryRuleRepository';
import { AddIpRulesUseCase } from './application/use-cases/AddIpRulesUseCase';
import { AddDomainRulesUseCase } from './application/use-cases/AddDomainRulesUseCase';
import { AddPortRulesUseCase } from './application/use-cases/AddPortRulesUseCase';
import { RemoveRulesUseCase } from './application/use-cases/RemoveRulesUseCase';
import { GetRulesUseCase } from './application/use-cases/GetRulesUseCase';
import { UpdateRuleStatusUseCase } from './application/use-cases/UpdateRuleStatusUseCase';
import { IpController } from './adapters/in/http/controllers/IpController';
import { DomainController } from './adapters/in/http/controllers/DomainController';
import { PortController } from './adapters/in/http/controllers/PortController';
import { RulesController } from './adapters/in/http/controllers/RulesController';
import logger from './adapters/out/logging/logger';

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;

const repository = new InMemoryRuleRepository();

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

app.listen(PORT, () => {
  logger.info(`Firewall API listening on port ${PORT}`, { port: PORT });
});
