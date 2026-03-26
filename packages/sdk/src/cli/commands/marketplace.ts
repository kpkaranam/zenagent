/**
 * `zen marketplace` command group.
 *
 * Currently supports `zen marketplace publish` to submit an agent template
 * to the ZenAgent marketplace for review.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { ZenAgentClient } from '../../client/api-client.js';
import type { TemplateSubmission, TemplateResult } from '../../client/api-client.js';
import type { TemplateCategory } from '@zenagent/shared';
import type { AgentConfig } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MarketplacePublishOptions {
  /** Path to the agent entry file or marketplace manifest. Defaults to ./src/agent.ts. */
  path?: string;
  /** Template category. */
  category?: TemplateCategory;
  /** Comma-separated tags. */
  tags?: string;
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
// Marketplace manifest (superset of AgentConfig for publishing)
// ---------------------------------------------------------------------------

export interface MarketplaceManifest {
  name: string;
  description: string;
  category?: TemplateCategory;
  tags?: string[];
  systemPrompt: string;
  llm: AgentConfig['llm'];
  tools?: AgentConfig['tools'];
  knowledgeBases?: string[];
  sampleConversations?: Array<Array<{ role: 'user' | 'assistant'; content: string }>>;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export interface ValidationError {
  field: string;
  message: string;
}

export function validateMarketplaceManifest(
  manifest: unknown,
): { valid: boolean; errors: ValidationError[] } {
  const errors: ValidationError[] = [];

  if (typeof manifest !== 'object' || manifest === null) {
    return { valid: false, errors: [{ field: 'manifest', message: 'Must be an object.' }] };
  }

  const m = manifest as Record<string, unknown>;

  if (typeof m['name'] !== 'string' || m['name'].trim() === '') {
    errors.push({ field: 'name', message: '"name" is required and must be a non-empty string.' });
  }

  if (typeof m['description'] !== 'string' || m['description'].trim() === '') {
    errors.push({ field: 'description', message: '"description" is required.' });
  } else if (m['description'].trim().length < 50) {
    errors.push({
      field: 'description',
      message: `"description" must be at least 50 characters (currently ${m['description'].trim().length}).`,
    });
  }

  // Must have at least one tool or knowledge base configured
  const hasTools =
    Array.isArray(m['tools']) && (m['tools'] as unknown[]).length > 0;
  const hasKB =
    Array.isArray(m['knowledgeBases']) && (m['knowledgeBases'] as unknown[]).length > 0;

  if (!hasTools && !hasKB) {
    errors.push({
      field: 'tools/knowledgeBases',
      message: 'At least one tool or knowledge base must be configured.',
    });
  }

  return { valid: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Config loader
// ---------------------------------------------------------------------------

function loadManifest(filePath: string): MarketplaceManifest {
  const resolved = path.resolve(filePath);

  if (!fs.existsSync(resolved)) {
    throw new Error(`Manifest file not found: ${resolved}`);
  }

  if (!resolved.endsWith('.json')) {
    throw new Error(
      `Marketplace manifest must be a JSON file. Got: ${resolved}\n` +
      'Create a marketplace.json or agent.config.json file.',
    );
  }

  const raw = fs.readFileSync(resolved, 'utf-8');
  return JSON.parse(raw) as MarketplaceManifest;
}

// ---------------------------------------------------------------------------
// ANSI helpers
// ---------------------------------------------------------------------------

const GREEN = '\x1b[32m';
const BOLD  = '\x1b[1m';
const RESET = '\x1b[0m';

function check(msg: string): string {
  return `${GREEN}✓${RESET} ${msg}`;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VALID_CATEGORIES: TemplateCategory[] = [
  'customer-support',
  'sales',
  'hr',
  'operations',
  'marketing',
  'engineering',
  'custom',
];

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

// ---------------------------------------------------------------------------
// Command implementation
// ---------------------------------------------------------------------------

export async function runMarketplacePublish(options: MarketplacePublishOptions): Promise<void> {
  const out = options.stdout ?? process.stdout;
  const filePath = options.path ?? './marketplace.json';

  // 1. Load manifest
  const manifest = loadManifest(filePath);

  // 2. Validate marketplace requirements
  const { valid, errors } = validateMarketplaceManifest(manifest);
  if (!valid) {
    const messages = errors.map((e) => `  - ${e.field}: ${e.message}`).join('\n');
    throw new Error(`Marketplace validation failed:\n${messages}`);
  }

  // 3. Resolve category (from option > manifest > default)
  const category: TemplateCategory =
    (options.category ?? manifest.category ?? 'custom') as TemplateCategory;

  if (!VALID_CATEGORIES.includes(category)) {
    throw new Error(
      `Invalid category: "${category}". Must be one of: ${VALID_CATEGORIES.join(', ')}`,
    );
  }

  // 4. Resolve tags
  const tags: string[] = options.tags
    ? options.tags.split(',').map((t) => t.trim()).filter(Boolean)
    : manifest.tags ?? [];

  // 5. Build submission payload
  const agentConfig: AgentConfig = {
    name: manifest.name,
    description: manifest.description,
    systemPrompt: manifest.systemPrompt,
    llm: manifest.llm,
    tools: manifest.tools,
  };

  const submission: TemplateSubmission = {
    name: manifest.name,
    description: manifest.description,
    category,
    tags,
    config: agentConfig,
    sampleConversations: manifest.sampleConversations,
  };

  // 6. Build API client and submit
  const client =
    options.client ??
    new ZenAgentClient({
      apiKey: resolveApiKey(),
      baseUrl: process.env['ZEN_API_URL'],
    });

  let result: TemplateResult;
  try {
    result = await client.submitTemplate(submission);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Marketplace submission failed: ${message}`);
  }

  // 7. Display result
  out.write(check('Template submitted for review') + '\n');
  out.write(`Name: ${BOLD}${result.name}${RESET}\n`);
  out.write(`Category: ${result.category}\n`);
  out.write(`Status: ${result.status}\n`);
  out.write('\n');
  out.write("You'll be notified when your template is approved.\n");
  out.write(`Track status: ${result.trackUrl}\n`);
}
