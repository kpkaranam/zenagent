/**
 * `zen rollback <version>` command.
 *
 * Re-activates a previously deployed agent version.
 */

import { ZenAgentClient } from '../../client/api-client.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RollbackCommandOptions {
  /** Version number to roll back to. */
  version: number;
  /** Agent ID. Inferred from ZEN_AGENT_ID env var if omitted. */
  agentId?: string;
  /** Skip confirmation prompt. */
  yes?: boolean;
  /**
   * Injected API client (for testing).
   */
  client?: ZenAgentClient;
  /**
   * Override stdout for testing.
   */
  stdout?: { write(s: string): void };
}

// ---------------------------------------------------------------------------
// ANSI helpers
// ---------------------------------------------------------------------------

const GREEN = '\x1b[32m';
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

function check(msg: string): string {
  return `${GREEN}✓${RESET} ${msg}`;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function resolveApiKey(): string {
  const key = process.env['ZEN_API_KEY'];
  if (!key) {
    throw new Error(
      'ZEN_API_KEY environment variable is not set.\n' +
      'Run: export ZEN_API_KEY=<your-api-key>',
    );
  }
  return key;
}

function resolveAgentId(options: RollbackCommandOptions): string {
  const id = options.agentId ?? process.env['ZEN_AGENT_ID'];
  if (!id) {
    throw new Error(
      'Agent ID is required. Provide --agent-id <id> or set the ZEN_AGENT_ID environment variable.',
    );
  }
  return id;
}

// ---------------------------------------------------------------------------
// Command implementation
// ---------------------------------------------------------------------------

export async function runRollback(options: RollbackCommandOptions): Promise<void> {
  const out = options.stdout ?? process.stdout;

  if (!options.version || options.version < 1) {
    throw new Error(
      'A valid version number is required.\n' +
      'Usage: zen rollback --version <number>',
    );
  }

  const agentId = resolveAgentId(options);

  const client =
    options.client ??
    new ZenAgentClient({
      apiKey: resolveApiKey(),
      baseUrl: process.env['ZEN_API_URL'],
    });

  let result: { fromVersion: number; toVersion: number; chatUrl: string };
  try {
    result = await client.rollbackAgent(agentId, options.version);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Rollback failed: ${message}`);
  }

  out.write(
    check(`Rolled back from version ${result.fromVersion} to version ${result.toVersion}`) + '\n',
  );
  out.write(`${BOLD}Agent live at:${RESET} ${result.chatUrl}\n`);
}
