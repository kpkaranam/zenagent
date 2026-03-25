/**
 * CLI entry point for the `zen` command.
 *
 * Registers all sub-commands and parses process.argv.
 *
 * TODO: implement in Sprint 1 — wire up a CLI framework (e.g. commander or yargs)
 */

import { runInit } from './commands/init.js';
import { runDev } from './commands/dev.js';
import { runDeploy } from './commands/deploy.js';
import { runLogs } from './commands/logs.js';
import { runRollback } from './commands/rollback.js';
import { runMarketplacePublish } from './commands/marketplace.js';

// Re-export command handlers so they can be tested in isolation.
export { runInit, runDev, runDeploy, runLogs, runRollback, runMarketplacePublish };

/**
 * Bootstrap and run the CLI.
 *
 * Call this from `bin/zen.ts`.
 *
 * TODO: implement in Sprint 1
 */
export async function runCli(): Promise<void> {
  // TODO: implement in Sprint 1
  throw new Error('Not implemented');
}
