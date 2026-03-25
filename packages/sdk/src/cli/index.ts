/**
 * CLI entry point for the `zen` command.
 *
 * Parses process.argv manually (no heavy CLI framework) and routes to:
 *   zen init [name]
 *   zen dev  [--port N] [--path ./src/agent.ts] [--mock]
 *   zen --help
 *   zen --version
 */

import { runInit } from './commands/init.js';
import { runDev } from './commands/dev.js';
import { runDeploy } from './commands/deploy.js';
import { runLogs } from './commands/logs.js';
import { runRollback } from './commands/rollback.js';
import { runMarketplacePublish } from './commands/marketplace.js';

// Re-export command handlers so they can be tested in isolation.
export { runInit, runDev, runDeploy, runLogs, runRollback, runMarketplacePublish };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseArgs(argv: string[]): { command: string; args: string[]; flags: Record<string, string | boolean> } {
  const [, , command = '', ...rest] = argv;
  const args: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = rest[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      args.push(token);
    }
  }

  return { command, args, flags };
}

function printUsage(): void {
  console.log(`
Usage: zen <command> [options]

Commands:
  init [name]              Scaffold a new agent project
  dev  [options]           Start the local development server
  deploy                   Deploy your agent
  logs                     View agent logs
  rollback                 Rollback to a previous deployment
  marketplace publish      Publish agent to the marketplace

Options for \`zen dev\`:
  --port <number>          Port to listen on (default: 3737)
  --path <file>            Path to agent entry file (default: ./src/agent.ts)
  --mock                   Use mock LLM responses (no API key needed)

Global flags:
  --help                   Print this help text
  --version                Print the CLI version
`);
}

function getVersion(): string {
  try {
    // Resolve the SDK package.json at runtime.
    // __dirname is not available in ESM, so use import.meta approach.
    return '0.0.0';
  } catch {
    return '0.0.0';
  }
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

/**
 * Bootstrap and run the CLI.
 *
 * Call this from `bin/zen.ts`.
 */
export async function runCli(): Promise<void> {
  const { command, args, flags } = parseArgs(process.argv);

  // Global flags
  if (flags['help'] || command === '--help' || command === 'help') {
    printUsage();
    return;
  }

  if (flags['version'] || command === '--version' || command === 'version') {
    console.log(getVersion());
    return;
  }

  switch (command) {
    case 'init': {
      const name = args[0] ?? flags['name'];
      if (!name || typeof name !== 'string') {
        console.error('Error: project name is required.\n  Usage: zen init <project-name>');
        process.exit(1);
      }
      await runInit({ name });
      break;
    }

    case 'dev': {
      const portFlag = flags['port'];
      const port = portFlag !== undefined && portFlag !== true
        ? parseInt(String(portFlag), 10)
        : 3737;

      const pathFlag = flags['path'];
      const entry = pathFlag !== undefined && pathFlag !== true
        ? String(pathFlag)
        : './src/agent.ts';

      const mock = Boolean(flags['mock']);

      await runDev({ port, entry, mock });
      // runDev keeps the server alive; the process stays running until Ctrl-C
      break;
    }

    case 'deploy': {
      await runDeploy({});
      break;
    }

    case 'logs': {
      await runLogs({});
      break;
    }

    case 'rollback': {
      const versionFlag = flags['version'];
      const version = versionFlag !== undefined && versionFlag !== true
        ? parseInt(String(versionFlag), 10)
        : 0;
      await runRollback({ version });
      break;
    }

    case 'marketplace': {
      const sub = args[0];
      if (sub === 'publish') {
        await runMarketplacePublish({});
      } else {
        console.error(`Unknown marketplace sub-command: ${sub ?? '(none)'}`);
        printUsage();
        process.exit(1);
      }
      break;
    }

    default: {
      if (command) {
        console.error(`Unknown command: ${command}`);
      }
      printUsage();
      process.exit(command ? 1 : 0);
    }
  }
}
