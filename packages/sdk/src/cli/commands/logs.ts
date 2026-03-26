/**
 * `zen logs` command.
 *
 * Fetches and displays logs from a deployed agent, with optional --follow
 * polling, line-count limiting, and log-level filtering.
 */

import { ZenAgentClient } from '../../client/api-client.js';
import type { LogEntry } from '../../client/api-client.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogsCommandOptions {
  /** Filter to a specific log level. */
  level?: LogLevel;
  /** Show logs since a duration ago (e.g. "1h", "30m"). */
  since?: string;
  /** Agent ID to stream logs for. Inferred from ZEN_AGENT_ID env var if omitted. */
  agentId?: string;
  /** Poll for new logs every 2 seconds. */
  follow?: boolean;
  /** Number of lines to show (default 50). */
  lines?: number;
  /**
   * Injected API client (for testing).
   */
  client?: ZenAgentClient;
  /**
   * Override stdout for testing.
   */
  stdout?: { write(s: string): void };
  /**
   * Maximum number of follow iterations before stopping (for testing).
   * Defaults to Infinity.
   */
  maxFollowIterations?: number;
}

// ---------------------------------------------------------------------------
// ANSI color helpers
// ---------------------------------------------------------------------------

const GRAY   = '\x1b[90m';
const GREEN  = '\x1b[32m';
const YELLOW = '\x1b[33m';
const RED    = '\x1b[31m';
const RESET  = '\x1b[0m';

const LEVEL_COLORS: Record<string, string> = {
  debug: GRAY,
  info:  GREEN,
  warn:  YELLOW,
  error: RED,
};

export function formatLogEntry(entry: LogEntry): string {
  const timestamp = `${GRAY}${entry.timestamp}${RESET}`;
  const levelColor = LEVEL_COLORS[entry.level] ?? RESET;
  const level = `${levelColor}${entry.level.toUpperCase().padEnd(5)}${RESET}`;
  return `[${timestamp}] ${level} ${entry.message}`;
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

function resolveAgentId(options: LogsCommandOptions): string {
  const id = options.agentId ?? process.env['ZEN_AGENT_ID'];
  if (!id) {
    throw new Error(
      'Agent ID is required. Provide --agent-id <id> or set the ZEN_AGENT_ID environment variable.',
    );
  }
  return id;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Command implementation
// ---------------------------------------------------------------------------

export async function runLogs(options: LogsCommandOptions): Promise<void> {
  const out = options.stdout ?? process.stdout;
  const lines = options.lines ?? 50;
  const agentId = resolveAgentId(options);

  const client =
    options.client ??
    new ZenAgentClient({
      apiKey: resolveApiKey(),
      baseUrl: process.env['ZEN_API_URL'],
    });

  const fetchAndPrint = async (): Promise<LogEntry[]> => {
    let entries: LogEntry[];
    try {
      entries = await client.getLogs(agentId, { lines, level: options.level });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Failed to fetch logs: ${message}`);
    }

    // Apply level filter client-side as well (defensive)
    if (options.level) {
      entries = entries.filter((e) => e.level === options.level);
    }

    for (const entry of entries) {
      out.write(formatLogEntry(entry) + '\n');
    }

    return entries;
  };

  if (!options.follow) {
    await fetchAndPrint();
    return;
  }

  // --follow: poll every 2 seconds
  const maxIter = options.maxFollowIterations ?? Infinity;
  let iter = 0;

  while (iter < maxIter) {
    await fetchAndPrint();
    iter++;
    if (iter < maxIter) {
      await sleep(2000);
    }
  }
}
