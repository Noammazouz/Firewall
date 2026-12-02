import { config, CONSTANTS, ENV_WAS_DEFAULTED } from './env';
import { Logger } from './Logger';
import { createServer } from '../adapters/in/http/server';
import { createFirewallRoutes } from '../adapters/in/http/routes/firewallRoutes';
//import { InMemoryRuleRepository } from '../adapters/out/persistence/InMemoryRuleRepository';
import { PostgresRuleRepository } from '../adapters/out/persistence/PostgresRuleRepository';
import { createCommandPublisher, connectOrStartDegraded } from './brokerStartup';
import { PublishIpRulesUseCase } from '../application/use-cases/PublishIpRulesUseCase';
import { PublishDomainRulesUseCase } from '../application/use-cases/PublishDomainRulesUseCase';
import { PublishPortRulesUseCase } from '../application/use-cases/PublishPortRulesUseCase';
import { PublishDeleteRulesUseCase } from '../application/use-cases/PublishDeleteRulesUseCase';
import { GetRulesUseCase } from '../application/use-cases/GetRulesUseCase';
import { PublishSetRuleStatusUseCase } from '../application/use-cases/PublishSetRuleStatusUseCase';
import { IpController } from '../adapters/in/http/controllers/IpController';
import { DomainController } from '../adapters/in/http/controllers/DomainController';
import { PortController } from '../adapters/in/http/controllers/PortController';
import { RulesController } from '../adapters/in/http/controllers/RulesController';
import { Database } from '../adapters/database/db';
import type { Server } from 'http';

// Get logger singleton instance
const logger = Logger.getInstance();

/**
 * Last-resort reporter for a failure that escaped every handler.
 *
 * Written straight to stderr rather than through the logger, for the same reason the
 * startup catch at the bottom of this file does: Winston's transports can flush
 * asynchronously and `process.exit()` does not wait for them, so routing the one message
 * explaining a crash through the logger is what puts it at risk of being lost. A crash
 * report needs to be *seen* more than it needs to be structured.
 *
 * The full stack is included, not just the message - for an uncaught error the stack is
 * the entire value of the report.
 */
function reportFatal(label: string, error: unknown): never {
  const detail = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.stderr.write(`${label}: ${detail}\n`);
  process.exit(1);
}

// Installed before main() runs, so a failure during wiring is covered too.
//
// Without these, an error thrown outside a request handler - a timer callback, a promise
// nobody awaited - gets Node's own default report and none of this service's: no
// timestamp in our format, not JSON in production, and invisible to any log pipeline
// expecting our shape. The one log most worth having is the crash.
//
// Node terminates on an unhandled rejection by default since v15, so this does not change
// whether the process dies - only whether it says something useful on the way out.
process.on('uncaughtException', (error: Error) => reportFatal('Uncaught exception', error));
process.on('unhandledRejection', (reason: unknown) => reportFatal('Unhandled rejection', reason));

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

  // Outside any try: missing or malformed broker settings must still fail fast.
  const commandPublisher = createCommandPublisher(config);
  await connectOrStartDegraded(commandPublisher, config.CLOUDAMQP_URL_REDACTED);

  // Every write publishes a command (Project 9, plan ruling 12); the repository serves the
  // one read route, GET /rules (ruling 18).
  const publishIpRules = new PublishIpRulesUseCase(commandPublisher);
  const publishDomainRules = new PublishDomainRulesUseCase(commandPublisher);
  const publishPortRules = new PublishPortRulesUseCase(commandPublisher);
  const publishDeleteRules = new PublishDeleteRulesUseCase(commandPublisher);
  const getRules = new GetRulesUseCase(repository);
  const publishSetRuleStatus = new PublishSetRuleStatusUseCase(commandPublisher);

  const ipController = new IpController(publishIpRules);
  const domainController = new DomainController(publishDomainRules);
  const portController = new PortController(publishPortRules);
  const rulesController = new RulesController(publishDeleteRules, getRules, publishSetRuleStatus);

  const firewallRoutes = createFirewallRoutes(
    ipController,
    domainController,
    portController,
    rulesController
  );

  const app = createServer(firewallRoutes);

  const server: Server = app.listen(config.PORT, () => {
    logger.info(`${CONSTANTS.APP_NAME} listening on port ${config.PORT}`, {
      port: config.PORT,
      environment: config.ENV,
      // Redacted form - the assembled URI carries the database password.
      database: config.DATABASE_URI_REDACTED,
      broker: config.CLOUDAMQP_URL_REDACTED,
    });
  });

  let shuttingDown = false;
  let finishing = false;

  /**
   * Closes the broker connection and exits. Runs at most once, whichever of the two
   * paths in `shutdown` reaches it first.
   *
   * The `finishing` guard is not redundant with the `shuttingDown` one below. This
   * function awaits, and during that await the other path can still fire - so without
   * it, a slow close() would be entered twice.
   */
  const finishShutdown = async (): Promise<void> => {
    if (finishing) {
      return;
    }
    finishing = true;

    try {
      await commandPublisher.close();
    } catch (error) {
      // The adapter converts amqplib's own error - which can embed the connection URL,
      // credentials included - into a ServiceUnavailableError carrying a fixed message.
      // Even so, only that message and the pre-redacted URL are logged here; the error
      // object itself is never spread into the log line.
      const message = error instanceof Error ? error.message : String(error);
      logger.error('Failed to close the message broker connection during shutdown', {
        reason: message,
        broker: config.CLOUDAMQP_URL_REDACTED,
      });
    }
    process.exit(0);
  };

  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) {
      // A second signal means the operator is no longer willing to wait.
      logger.warn(`${signal} received again, exiting immediately`);
      process.exit(1);
    }
    shuttingDown = true;
    logger.info(`${signal} received, shutting down gracefully`);

    // Two paths race, and whichever arrives first wins.
    //
    // server.close() only fires once every open connection has ended - it waits for
    // in-flight requests rather than cutting them off, which is the point of a graceful
    // shutdown. But it has no upper bound: one slow request or a busy keep-alive socket
    // and the callback simply never comes. Everything below it, including closing the
    // broker, would then never run, and Docker's SIGKILL would arrive after its grace
    // period and sever the AMQP connection without a close handshake - the exact
    // opposite of what Task 2 asks for.
    //
    // So the timer bounds the wait. Five seconds sits inside Docker's default ten, so
    // the process exits on its own terms rather than being killed.
    server.close(() => {
      void finishShutdown();
    });

    // unref() so the timer itself never holds the event loop open - without it, this
    // guard against a hang would become a five-second delay on every clean exit.
    setTimeout(() => {
      logger.warn('Connections did not close within the shutdown timeout, exiting anyway', {
        timeoutMs: CONSTANTS.SHUTDOWN_TIMEOUT_MS,
      });
      void finishShutdown();
    }, CONSTANTS.SHUTDOWN_TIMEOUT_MS).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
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
