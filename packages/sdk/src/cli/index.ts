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
      const entryFlag = flags['entry'] ?? flags['path'];
      const entry = entryFlag !== undefined && entryFlag !== true
        ? String(entryFlag)
        : undefined;
      const messageFlag = flags['message'];
      const message = messageFlag !== undefined && messageFlag !== true
        ? String(messageFlag)
        : undefined;
      const envFlag = flags['env'];
      const env = envFlag !== undefined && envFlag !== true
        ? String(envFlag)
        : undefined;
      await runDeploy({ entry, message, env });
      break;
    }

    case 'logs': {
      const agentIdFlag = flags['agent-id'];
      const agentId = agentIdFlag !== undefined && agentIdFlag !== true
        ? String(agentIdFlag)
        : undefined;
      const levelFlag = flags['level'];
      const level = levelFlag !== undefined && levelFlag !== true
        ? String(levelFlag) as import('./commands/logs.js').LogLevel
        : undefined;
      const linesFlag = flags['lines'];
      const lines = linesFlag !== undefined && linesFlag !== true
        ? parseInt(String(linesFlag), 10)
        : undefined;
      const follow = Boolean(flags['follow']);
      const sinceFlag = flags['since'];
      const since = sinceFlag !== undefined && sinceFlag !== true
        ? String(sinceFlag)
        : undefined;
      await runLogs({ agentId, level, lines, follow, since });
      break;
    }

    case 'rollback': {
      const versionFlag = flags['version'];
      const version = versionFlag !== undefined && versionFlag !== true
        ? parseInt(String(versionFlag), 10)
        : 0;
      const agentIdFlag = flags['agent-id'];
      const agentId = agentIdFlag !== undefined && agentIdFlag !== true
        ? String(agentIdFlag)
        : undefined;
      const yes = Boolean(flags['yes']);
      await runRollback({ version, agentId, yes });
      break;
    }

    case 'marketplace': {
      const sub = args[0];
      if (sub === 'publish') {
        const pathFlag = flags['path'];
        const publishPath = pathFlag !== undefined && pathFlag !== true
          ? String(pathFlag)
          : undefined;
        const categoryFlag = flags['category'];
        const category = categoryFlag !== undefined && categoryFlag !== true
          ? String(categoryFlag) as import('@zenagent/shared').TemplateCategory
          : undefined;
        const tagsFlag = flags['tags'];
        const tags = tagsFlag !== undefined && tagsFlag !== true
          ? String(tagsFlag)
          : undefined;
        await runMarketplacePublish({ path: publishPath, category, tags });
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
