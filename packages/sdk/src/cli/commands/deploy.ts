/**
 * `zen deploy` command.
 *
 * Validates the agent config, uploads it to the ZenAgent platform, and
 * activates a new version.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { ZenAgentClient } from '../../client/api-client.js';
import type { AgentConfig } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DeployCommandOptions {
  /** Path to the agent entry file. Defaults to ./src/agent.ts. */
  entry?: string;
  /** Optional human-readable commit message for this deployment. */
  message?: string;
  /** Deploy to a specific environment (e.g. "staging", "production"). */
  env?: string;
  /**
   * Injected API client (for testing). If omitted, a real client is created
   * using ZEN_API_KEY / ZEN_API_URL from the environment.
   */
  client?: ZenAgentClient;
  /**
   * Override stdout for testing.
   */
  stdout?: { write(s: string): void };
}

// ---------------------------------------------------------------------------
// Config loader
// ---------------------------------------------------------------------------

/**
 * Load agent config from a JSON or JS/TS file at the given path.
 * For .json files the file is parsed directly.
 * For .ts / .js files we read the JSON config sidecar (agent.config.json)
 * or fall back to a best-effort parse of an exported default literal.
 *
 * In production a bundler/compiler would handle this; the CLI reads a
 * pre-built JSON config to keep things dependency-free.
 */
export function loadAgentConfig(filePath: string): AgentConfig {
  const resolved = path.resolve(filePath);

  if (!fs.existsSync(resolved)) {
    throw new Error(`Agent file not found: ${resolved}`);
  }

  // Try a companion .json config file first (zen.config.json / agent.config.json)
  const dir = path.dirname(resolved);
  const jsonCandidates = [
    path.join(dir, 'zen.config.json'),
    path.join(dir, 'agent.config.json'),
    resolved.replace(/\.(ts|js)$/, '.config.json'),
  ];

  for (const candidate of jsonCandidates) {
    if (fs.existsSync(candidate)) {
      const raw = fs.readFileSync(candidate, 'utf-8');
      return JSON.parse(raw) as AgentConfig;
    }
  }

  // Try to parse the file itself as JSON
  if (resolved.endsWith('.json')) {
    const raw = fs.readFileSync(resolved, 'utf-8');
    return JSON.parse(raw) as AgentConfig;
  }

  // Attempt a naive extraction of a JSON-like object literal from the file
  const content = fs.readFileSync(resolved, 'utf-8');
  const match = content.match(/export\s+default\s+(\{[\s\S]*?\});?\s*$/);
  if (match) {
    try {
      // eslint-disable-next-line no-new-func
      const fn = new Function(`return (${match[1]})`);
      return fn() as AgentConfig;
    } catch {
      // fall through
    }
  }

  throw new Error(
    `Cannot load agent config from: ${resolved}\n` +
    'Provide a zen.config.json or agent.config.json file in the same directory.',
  );
}

// ---------------------------------------------------------------------------
// Config validation
// ---------------------------------------------------------------------------

export function validateAgentConfig(config: unknown): asserts config is AgentConfig {
  if (typeof config !== 'object' || config === null) {
    throw new Error('Agent config must be an object.');
  }
  const c = config as Record<string, unknown>;

  if (typeof c['name'] !== 'string' || c['name'].trim() === '') {
    throw new Error('Agent config validation failed: "name" is required and must be a non-empty string.');
  }
  if (typeof c['systemPrompt'] !== 'string' || c['systemPrompt'].trim() === '') {
    throw new Error('Agent config validation failed: "systemPrompt" is required and must be a non-empty string.');
  }
  if (typeof c['llm'] !== 'object' || c['llm'] === null) {
    throw new Error('Agent config validation failed: "llm" configuration is required.');
  }
  const llm = c['llm'] as Record<string, unknown>;
  if (typeof llm['provider'] !== 'string') {
    throw new Error('Agent config validation failed: "llm.provider" is required.');
  }
  if (typeof llm['model'] !== 'string') {
    throw new Error('Agent config validation failed: "llm.model" is required.');
  }
}

// ---------------------------------------------------------------------------
// API client factory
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

function resolveAgentId(config: AgentConfig): string {
  const id = process.env['ZEN_AGENT_ID'];
  if (!id) {
    // Use slugified name as a fallback (real flow would use a config file)
    return config.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  }
  return id;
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
// Command implementation
// ---------------------------------------------------------------------------

export async function runDeploy(options: DeployCommandOptions): Promise<void> {
  const out = options.stdout ?? process.stdout;
  const entry = options.entry ?? './src/agent.ts';

  // 1. Load agent config
  const rawConfig = loadAgentConfig(entry);

  // 2. Validate config
  validateAgentConfig(rawConfig);
  out.write(check('Configuration validated') + '\n');

  // 3. Build API client
  const client =
    options.client ??
    new ZenAgentClient({
      apiKey: resolveApiKey(),
      baseUrl: process.env['ZEN_API_URL'],
    });

  const agentId = resolveAgentId(rawConfig);

  // 4. Call platform API
  let result: { version: number; chatUrl: string; dashboardUrl: string };
  try {
    result = await client.deployAgent(agentId, rawConfig, {
      message: options.message,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Deployment failed: ${message}`);
  }

  out.write(check(`Version ${result.version} created`) + '\n');
  out.write(check('Agent deployed') + '\n');
  out.write('\n');
  out.write(`${BOLD}Agent live at:${RESET} ${result.chatUrl}\n`);
  out.write(`Dashboard: ${result.dashboardUrl}\n`);
}
