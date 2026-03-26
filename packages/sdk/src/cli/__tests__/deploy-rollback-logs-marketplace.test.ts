/**
 * Tests for zen deploy, zen rollback, zen logs, and zen marketplace publish.
 *
 * All tests use injected mock API clients and in-memory stdout to avoid
 * real network calls and side effects.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import { runDeploy, loadAgentConfig, validateAgentConfig } from '../commands/deploy.js';
import { runRollback } from '../commands/rollback.js';
import { runLogs, formatLogEntry } from '../commands/logs.js';
import { runMarketplacePublish, validateMarketplaceManifest } from '../commands/marketplace.js';
import type { ZenAgentClient, DeployResult, RollbackResult, LogEntry, TemplateResult } from '../../client/api-client.js';
import { ZenAgentApiError } from '../../client/api-client.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zen-cli-test-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
  delete process.env['ZEN_API_KEY'];
  delete process.env['ZEN_AGENT_ID'];
  delete process.env['ZEN_API_URL'];
});

/** Collect output from a command into a string. */
function captureOutput(): { stdout: { write(s: string): void }; get(): string } {
  let buf = '';
  return {
    stdout: { write(s: string) { buf += s; } },
    get() { return buf; },
  };
}

/** Write a valid zen.config.json into tmpDir and return its path. */
function writeAgentConfig(dir: string, overrides: Record<string, unknown> = {}): string {
  const config = {
    name: 'test-agent',
    systemPrompt: 'You are a helpful assistant.',
    llm: { provider: 'openai', model: 'gpt-4o' },
    tools: [{ name: 'search', description: 'Search the web', parameters: {} }],
    ...overrides,
  };
  const configPath = path.join(dir, 'zen.config.json');
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  // Also write a dummy agent.ts to satisfy the file-exists check
  const agentPath = path.join(dir, 'agent.ts');
  fs.writeFileSync(agentPath, '// placeholder');
  return agentPath;
}

/** Write a valid marketplace.json and return its path. */
function writeMarketplaceManifest(dir: string, overrides: Record<string, unknown> = {}): string {
  const manifest = {
    name: 'Customer Support Bot',
    description: 'A comprehensive AI customer support bot that handles inquiries and returns policy questions.',
    category: 'customer-support',
    tags: ['support', 'customer-service'],
    systemPrompt: 'You are a customer support agent.',
    llm: { provider: 'openai', model: 'gpt-4o' },
    tools: [{ name: 'kb_search', description: 'Search knowledge base', parameters: {} }],
    ...overrides,
  };
  const manifestPath = path.join(dir, 'marketplace.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return manifestPath;
}

/** Create a minimal mock ZenAgentClient. */
function makeMockClient(overrides: Partial<ZenAgentClient> = {}): ZenAgentClient {
  return {
    deployAgent: vi.fn().mockResolvedValue({
      agentId: 'agent-123',
      version: 3,
      status: 'active',
      chatUrl: 'https://api.zenagent.dev/agents/agent-123/chat',
      dashboardUrl: 'https://app.zenagent.dev/agents/agent-123',
    } satisfies DeployResult),
    rollbackAgent: vi.fn().mockResolvedValue({
      agentId: 'agent-123',
      fromVersion: 3,
      toVersion: 2,
      status: 'active',
      chatUrl: 'https://api.zenagent.dev/agents/agent-123/chat',
    } satisfies RollbackResult),
    getLogs: vi.fn().mockResolvedValue([
      {
        timestamp: '2024-03-25 10:30:15',
        level: 'info',
        message: 'Conversation started (conv_abc123)',
      },
      {
        timestamp: '2024-03-25 10:30:25',
        level: 'error',
        message: 'Tool failed: timeout after 30s',
      },
    ] satisfies LogEntry[]),
    submitTemplate: vi.fn().mockResolvedValue({
      id: 'tpl-456',
      name: 'Customer Support Bot',
      category: 'customer-support',
      status: 'pending_review',
      trackUrl: 'https://app.zenagent.dev/marketplace/my-templates',
    } satisfies TemplateResult),
    agents: {} as ZenAgentClient['agents'],
    deployments: {} as ZenAgentClient['deployments'],
    logs: {} as ZenAgentClient['logs'],
    marketplace: {} as ZenAgentClient['marketplace'],
    ...overrides,
  } as unknown as ZenAgentClient;
}

// ===========================================================================
// TASK-083: zen deploy
// ===========================================================================

describe('zen deploy', () => {
  it('validates config before deploying — rejects missing name', async () => {
    expect(() =>
      validateAgentConfig({ systemPrompt: 'hello', llm: { provider: 'openai', model: 'gpt-4o' } }),
    ).toThrow(/name/i);
  });

  it('validates config before deploying — rejects missing systemPrompt', async () => {
    expect(() =>
      validateAgentConfig({ name: 'bot', llm: { provider: 'openai', model: 'gpt-4o' } }),
    ).toThrow(/systemPrompt/i);
  });

  it('validates config before deploying — rejects missing llm', async () => {
    expect(() =>
      validateAgentConfig({ name: 'bot', systemPrompt: 'hello' }),
    ).toThrow(/llm/i);
  });

  it('calls API with correct payload', async () => {
    const entry = writeAgentConfig(tmpDir);
    const client = makeMockClient();
    const cap = captureOutput();

    await runDeploy({ entry, client, stdout: cap.stdout });

    expect(client.deployAgent).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        name: 'test-agent',
        systemPrompt: 'You are a helpful assistant.',
      }),
      expect.objectContaining({}),
    );
  });

  it('passes commit message to API', async () => {
    const entry = writeAgentConfig(tmpDir);
    const client = makeMockClient();
    const cap = captureOutput();

    await runDeploy({ entry, message: 'fix: update prompt', client, stdout: cap.stdout });

    expect(client.deployAgent).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      expect.objectContaining({ message: 'fix: update prompt' }),
    );
  });

  it('shows success message with chat URL', async () => {
    const entry = writeAgentConfig(tmpDir);
    const client = makeMockClient();
    const cap = captureOutput();

    await runDeploy({ entry, client, stdout: cap.stdout });

    expect(cap.get()).toContain('https://api.zenagent.dev/agents/agent-123/chat');
  });

  it('shows dashboard URL in output', async () => {
    const entry = writeAgentConfig(tmpDir);
    const client = makeMockClient();
    const cap = captureOutput();

    await runDeploy({ entry, client, stdout: cap.stdout });

    expect(cap.get()).toContain('https://app.zenagent.dev/agents/agent-123');
  });

  it('shows version number in output', async () => {
    const entry = writeAgentConfig(tmpDir);
    const client = makeMockClient();
    const cap = captureOutput();

    await runDeploy({ entry, client, stdout: cap.stdout });

    expect(cap.get()).toContain('Version 3');
  });

  it('handles API error gracefully', async () => {
    const entry = writeAgentConfig(tmpDir);
    const client = makeMockClient({
      deployAgent: vi.fn().mockRejectedValue(
        new ZenAgentApiError('Unauthorized', 401, { message: 'Unauthorized' }),
      ),
    } as Partial<ZenAgentClient>);
    const cap = captureOutput();

    await expect(runDeploy({ entry, client, stdout: cap.stdout })).rejects.toThrow(
      /Deployment failed/,
    );
  });

  it('throws when agent entry file does not exist', async () => {
    const client = makeMockClient();
    await expect(
      runDeploy({ entry: '/nonexistent/agent.ts', client }),
    ).rejects.toThrow(/not found/i);
  });
});

// ===========================================================================
// TASK-083: zen rollback
// ===========================================================================

describe('zen rollback', () => {
  it('calls API with version number', async () => {
    process.env['ZEN_AGENT_ID'] = 'agent-123';
    const client = makeMockClient();
    const cap = captureOutput();

    await runRollback({ version: 2, client, stdout: cap.stdout });

    expect(client.rollbackAgent).toHaveBeenCalledWith('agent-123', 2);
  });

  it('shows rollback confirmation with version numbers', async () => {
    process.env['ZEN_AGENT_ID'] = 'agent-123';
    const client = makeMockClient();
    const cap = captureOutput();

    await runRollback({ version: 2, client, stdout: cap.stdout });

    expect(cap.get()).toContain('Rolled back from version 3 to version 2');
  });

  it('shows chat URL after rollback', async () => {
    process.env['ZEN_AGENT_ID'] = 'agent-123';
    const client = makeMockClient();
    const cap = captureOutput();

    await runRollback({ version: 2, client, stdout: cap.stdout });

    expect(cap.get()).toContain('https://api.zenagent.dev/agents/agent-123/chat');
  });

  it('uses agentId from options when provided', async () => {
    const client = makeMockClient();
    const cap = captureOutput();

    await runRollback({ version: 2, agentId: 'custom-agent', client, stdout: cap.stdout });

    expect(client.rollbackAgent).toHaveBeenCalledWith('custom-agent', 2);
  });

  it('throws when no agent ID is resolvable', async () => {
    const client = makeMockClient();

    await expect(runRollback({ version: 2, client })).rejects.toThrow(/Agent ID is required/);
  });

  it('throws when version is 0 or invalid', async () => {
    process.env['ZEN_AGENT_ID'] = 'agent-123';
    const client = makeMockClient();

    await expect(runRollback({ version: 0, client })).rejects.toThrow(/valid version/i);
  });

  it('handles API error gracefully', async () => {
    process.env['ZEN_AGENT_ID'] = 'agent-123';
    const client = makeMockClient({
      rollbackAgent: vi.fn().mockRejectedValue(
        new ZenAgentApiError('Version not found', 404, { message: 'Version not found' }),
      ),
    } as Partial<ZenAgentClient>);
    const cap = captureOutput();

    await expect(runRollback({ version: 2, client, stdout: cap.stdout })).rejects.toThrow(
      /Rollback failed/,
    );
  });
});

// ===========================================================================
// TASK-084: zen logs
// ===========================================================================

describe('zen logs', () => {
  it('formats log entries with ANSI color codes', () => {
    const entry: LogEntry = {
      timestamp: '2024-03-25 10:30:15',
      level: 'info',
      message: 'Conversation started',
    };
    const formatted = formatLogEntry(entry);
    // Should contain ANSI escape codes
    expect(formatted).toMatch(/\x1b\[/);
    expect(formatted).toContain('Conversation started');
    expect(formatted).toContain('INFO');
  });

  it('formats ERROR level with red color code', () => {
    const entry: LogEntry = {
      timestamp: '2024-03-25 10:30:25',
      level: 'error',
      message: 'Tool failed',
    };
    const formatted = formatLogEntry(entry);
    expect(formatted).toContain('\x1b[31m'); // RED
    expect(formatted).toContain('ERROR');
  });

  it('formats WARN level with yellow color code', () => {
    const entry: LogEntry = {
      timestamp: '2024-03-25 10:30:25',
      level: 'warn',
      message: 'Slow response',
    };
    const formatted = formatLogEntry(entry);
    expect(formatted).toContain('\x1b[33m'); // YELLOW
  });

  it('respects --lines option', async () => {
    process.env['ZEN_AGENT_ID'] = 'agent-123';
    const client = makeMockClient();
    const cap = captureOutput();

    await runLogs({ lines: 10, client, stdout: cap.stdout });

    expect(client.getLogs).toHaveBeenCalledWith('agent-123', expect.objectContaining({ lines: 10 }));
  });

  it('respects --level filter', async () => {
    process.env['ZEN_AGENT_ID'] = 'agent-123';
    const client = makeMockClient({
      getLogs: vi.fn().mockResolvedValue([
        { timestamp: '2024-03-25 10:30:25', level: 'error', message: 'Tool failed' },
      ] satisfies LogEntry[]),
    } as Partial<ZenAgentClient>);
    const cap = captureOutput();

    await runLogs({ level: 'error', client, stdout: cap.stdout });

    expect(client.getLogs).toHaveBeenCalledWith(
      'agent-123',
      expect.objectContaining({ level: 'error' }),
    );
    // Only error entries should appear
    expect(cap.get()).toContain('Tool failed');
  });

  it('filters out non-matching levels client-side', async () => {
    process.env['ZEN_AGENT_ID'] = 'agent-123';
    const client = makeMockClient({
      getLogs: vi.fn().mockResolvedValue([
        { timestamp: '2024-03-25 10:30:15', level: 'info', message: 'Info message' },
        { timestamp: '2024-03-25 10:30:25', level: 'error', message: 'Error message' },
      ] satisfies LogEntry[]),
    } as Partial<ZenAgentClient>);
    const cap = captureOutput();

    await runLogs({ level: 'error', client, stdout: cap.stdout });

    expect(cap.get()).not.toContain('Info message');
    expect(cap.get()).toContain('Error message');
  });

  it('displays log entries in terminal', async () => {
    process.env['ZEN_AGENT_ID'] = 'agent-123';
    const client = makeMockClient();
    const cap = captureOutput();

    await runLogs({ client, stdout: cap.stdout });

    expect(cap.get()).toContain('Conversation started');
    expect(cap.get()).toContain('Tool failed: timeout after 30s');
  });

  it('uses agentId from options when provided', async () => {
    const client = makeMockClient();
    const cap = captureOutput();

    await runLogs({ agentId: 'custom-agent', client, stdout: cap.stdout });

    expect(client.getLogs).toHaveBeenCalledWith('custom-agent', expect.any(Object));
  });

  it('throws when no agent ID is resolvable', async () => {
    const client = makeMockClient();
    await expect(runLogs({ client })).rejects.toThrow(/Agent ID is required/);
  });

  it('handles API error gracefully', async () => {
    process.env['ZEN_AGENT_ID'] = 'agent-123';
    const client = makeMockClient({
      getLogs: vi.fn().mockRejectedValue(
        new ZenAgentApiError('Forbidden', 403, { message: 'Forbidden' }),
      ),
    } as Partial<ZenAgentClient>);
    const cap = captureOutput();

    await expect(runLogs({ client, stdout: cap.stdout })).rejects.toThrow(/Failed to fetch logs/);
  });

  it('calls API multiple times in --follow mode', async () => {
    process.env['ZEN_AGENT_ID'] = 'agent-123';
    const client = makeMockClient();
    const cap = captureOutput();

    await runLogs({ follow: true, maxFollowIterations: 3, client, stdout: cap.stdout });

    expect(client.getLogs).toHaveBeenCalledTimes(3);
  });
});

// ===========================================================================
// TASK-085: zen marketplace publish
// ===========================================================================

describe('zen marketplace publish', () => {
  it('validates marketplace requirements — rejects missing name', () => {
    const result = validateMarketplaceManifest({
      description: 'A'.repeat(60),
      tools: [{ name: 'x', description: 'y', parameters: {} }],
      systemPrompt: 'hello',
      llm: { provider: 'openai', model: 'gpt-4o' },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.field === 'name')).toBe(true);
  });

  it('validates marketplace requirements — rejects missing description', () => {
    const result = validateMarketplaceManifest({
      name: 'My Bot',
      tools: [{ name: 'x', description: 'y', parameters: {} }],
      systemPrompt: 'hello',
      llm: { provider: 'openai', model: 'gpt-4o' },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.field === 'description')).toBe(true);
  });

  it('rejects descriptions shorter than 50 characters', () => {
    const result = validateMarketplaceManifest({
      name: 'My Bot',
      description: 'Too short.',
      tools: [{ name: 'x', description: 'y', parameters: {} }],
      systemPrompt: 'hello',
      llm: { provider: 'openai', model: 'gpt-4o' },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.field === 'description' && /50/.test(e.message))).toBe(true);
  });

  it('rejects config with no tools and no knowledge bases', () => {
    const result = validateMarketplaceManifest({
      name: 'My Bot',
      description: 'A'.repeat(60),
      systemPrompt: 'hello',
      llm: { provider: 'openai', model: 'gpt-4o' },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => /tools|knowledge/i.test(e.field))).toBe(true);
  });

  it('passes valid manifest with knowledgeBases instead of tools', () => {
    const result = validateMarketplaceManifest({
      name: 'My Bot',
      description: 'A'.repeat(60),
      systemPrompt: 'hello',
      llm: { provider: 'openai', model: 'gpt-4o' },
      knowledgeBases: ['kb-001'],
    });
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('calls API with correct template data', async () => {
    const manifestPath = writeMarketplaceManifest(tmpDir);
    const client = makeMockClient();
    const cap = captureOutput();

    await runMarketplacePublish({ path: manifestPath, client, stdout: cap.stdout });

    expect(client.submitTemplate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Customer Support Bot',
        category: 'customer-support',
        config: expect.objectContaining({ name: 'Customer Support Bot' }),
      }),
    );
  });

  it('shows submission confirmation with name, category, status', async () => {
    const manifestPath = writeMarketplaceManifest(tmpDir);
    const client = makeMockClient();
    const cap = captureOutput();

    await runMarketplacePublish({ path: manifestPath, client, stdout: cap.stdout });

    const out = cap.get();
    expect(out).toContain('Customer Support Bot');
    expect(out).toContain('customer-support');
    expect(out).toContain('pending_review');
  });

  it('shows tracking URL in output', async () => {
    const manifestPath = writeMarketplaceManifest(tmpDir);
    const client = makeMockClient();
    const cap = captureOutput();

    await runMarketplacePublish({ path: manifestPath, client, stdout: cap.stdout });

    expect(cap.get()).toContain('https://app.zenagent.dev/marketplace/my-templates');
  });

  it('overrides category from CLI option', async () => {
    const manifestPath = writeMarketplaceManifest(tmpDir);
    const client = makeMockClient();
    const cap = captureOutput();

    await runMarketplacePublish({ path: manifestPath, category: 'sales', client, stdout: cap.stdout });

    expect(client.submitTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'sales' }),
    );
  });

  it('handles API error gracefully', async () => {
    const manifestPath = writeMarketplaceManifest(tmpDir);
    const client = makeMockClient({
      submitTemplate: vi.fn().mockRejectedValue(
        new ZenAgentApiError('Template already exists', 409, {}),
      ),
    } as Partial<ZenAgentClient>);
    const cap = captureOutput();

    await expect(
      runMarketplacePublish({ path: manifestPath, client, stdout: cap.stdout }),
    ).rejects.toThrow(/Marketplace submission failed/);
  });

  it('throws when manifest file does not exist', async () => {
    const client = makeMockClient();
    await expect(
      runMarketplacePublish({ path: '/nonexistent/marketplace.json', client }),
    ).rejects.toThrow(/not found/i);
  });
});

// ===========================================================================
// API client unit tests
// ===========================================================================

describe('ZenAgentClient', () => {
  it('constructs correct URLs for deploy endpoint', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({
        id: 'v-1', agentId: 'agent-123', version: 1, config: {}, status: 'active',
        createdAt: new Date().toISOString(),
      }),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchSpy);

    const { ZenAgentClient: Client } = await import('../../client/api-client.js');
    const c = new Client({ apiKey: 'test-key', baseUrl: 'https://api.example.com/v1' });
    await c.deployments.deploy('agent-123', {
      name: 'bot', systemPrompt: 'hi', llm: { provider: 'openai', model: 'gpt-4o' },
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.example.com/v1/agents/agent-123/deploy',
      expect.any(Object),
    );
  });

  it('sends Authorization header with Bearer token', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ data: [], total: 0, page: 1, pageSize: 20 }),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchSpy);

    const { ZenAgentClient: Client } = await import('../../client/api-client.js');
    const c = new Client({ apiKey: 'my-secret-key', baseUrl: 'https://api.example.com/v1' });
    await c.agents.list();

    const [, requestInit] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect((requestInit.headers as Record<string, string>)['Authorization']).toBe(
      'Bearer my-secret-key',
    );
  });

  it('handles error responses by throwing ZenAgentApiError', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      headers: { get: () => 'application/json' },
      json: async () => ({ message: 'Agent not found' }),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchSpy);

    const { ZenAgentClient: Client, ZenAgentApiError: ApiError } = await import('../../client/api-client.js');
    const c = new Client({ apiKey: 'test-key', baseUrl: 'https://api.example.com/v1' });

    await expect(c.agents.get('nonexistent')).rejects.toBeInstanceOf(ApiError);
    await expect(c.agents.get('nonexistent')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('constructs correct rollback URL', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({
        id: 'v-2', agentId: 'agent-abc', version: 2, config: {}, status: 'active',
        createdAt: new Date().toISOString(),
      }),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchSpy);

    const { ZenAgentClient: Client } = await import('../../client/api-client.js');
    const c = new Client({ apiKey: 'test-key', baseUrl: 'https://api.example.com/v1' });
    await c.deployments.rollback('agent-abc', 2);

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.example.com/v1/agents/agent-abc/rollback',
      expect.any(Object),
    );
  });

  it('passes lines and level query params to logs endpoint', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => [],
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchSpy);

    const { ZenAgentClient: Client } = await import('../../client/api-client.js');
    const c = new Client({ apiKey: 'test-key', baseUrl: 'https://api.example.com/v1' });
    await c.logs.list('agent-xyz', { lines: 25, level: 'error' });

    const [url] = fetchSpy.mock.calls[0] as [string];
    expect(url).toContain('lines=25');
    expect(url).toContain('level=error');
  });
});
