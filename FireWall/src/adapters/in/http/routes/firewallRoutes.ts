import { Router } from 'express';
import { IpController } from '../controllers/IpController';
import { DomainController } from '../controllers/DomainController';
import { PortController } from '../controllers/PortController';
import { RulesController } from '../controllers/RulesController';

export function createFirewallRoutes(
  ipController: IpController,
  domainController: DomainController,
  portController: PortController,
  rulesController: RulesController
): Router {
  const router = Router();

  router.post('/ips', (req, res, next) => ipController.addIps(req, res, next));
  router.post('/domains', (req, res, next) => domainController.addDomains(req, res, next));
  router.post('/ports', (req, res, next) => portController.addPorts(req, res, next));
  
  router.delete('/rules', (req, res, next) => rulesController.deleteRules(req, res, next));
  router.get('/rules', (req, res, next) => rulesController.getRules(req, res, next));
  router.patch('/rules/status', (req, res, next) => rulesController.updateStatus(req, res, next));

  return router;
}
