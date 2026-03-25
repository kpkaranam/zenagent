/**
 * Tests for `zen dev` command.
 *
 * Starts a real HTTP server on a dynamic port and exercises endpoints.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { runDev } from '../commands/dev.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function httpGet(url: string): Promise<{ status: number; body: string; headers: http.IncomingMessage['headers'] }> {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (chunk: Buffer) => { body += chunk.toString(); });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body, headers: res.headers }));
    }).on('error', reject);
  });
}

function httpPost(url: string, payload: unknown): Promise<{ status: number; body: string; headers: http.IncomingMessage['headers'] }> {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(payload);
    const urlObj = new URL(url);
    const options: http.RequestOptions = {
      hostname: urlObj.hostname,
      port: Number(urlObj.port),
      path: urlObj.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    };
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk: Buffer) => { body += chunk.toString(); });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body, headers: res.headers }));
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function httpPostStream(url: string, payload: unknown, timeoutMs = 3000): Promise<{ status: number; body: string; headers: http.IncomingMessage['headers'] }> {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(payload);
    const urlObj = new URL(url);
    const options: http.RequestOptions = {
      hostname: urlObj.hostname,
      port: Number(urlObj.port),
      path: urlObj.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    };
    let body = '';
    let resHeaders: http.IncomingMessage['headers'] = {};
    let resStatus = 0;

    const req = http.request(options, (res) => {
      resStatus = res.statusCode ?? 0;
      resHeaders = res.headers;
      res.on('data', (chunk: Buffer) => { body += chunk.toString(); });
      res.on('end', () => resolve({ status: resStatus, body, headers: resHeaders }));
    });
    req.on('error', reject);
    req.write(data);
    req.end();

    setTimeout(() => {
      req.destroy();
      resolve({ status: resStatus, body, headers: resHeaders });
    }, timeoutMs);
  });
}

// ---------------------------------------------------------------------------
// Mock agent entry file
// ---------------------------------------------------------------------------

let tmpDir: string;
let agentEntryPath: string;
let shutdown: (() => void) | undefined;
const TEST_PORT = 13737;

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zen-dev-test-'));
  agentEntryPath = path.join(tmpDir, 'agent.ts');

  // Write a minimal mock agent file; dev server uses mock mode so no real LLM needed
  fs.writeFileSync(agentEntryPath, `
export default {
  name: 'test-agent',
  systemPrompt: 'You are a test agent.',
  llm: { provider: 'openai', model: 'gpt-4o' },
};
`);

  shutdown = await runDev({
    port: TEST_PORT,
    entry: agentEntryPath,
    mock: true,
  });

  // Give the server a moment to bind
  await new Promise((r) => setTimeout(r, 100));
});

afterAll(() => {
  shutdown?.();
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('zen dev server', () => {
  it('starts on the specified port and GET / returns HTML', async () => {
    const { status, body, headers } = await httpGet(`http://localhost:${TEST_PORT}/`);
    expect(status).toBe(200);
    expect(headers['content-type']).toMatch(/html/);
    expect(body).toContain('<html');
    expect(body).toContain('ZenAgent');
  });

  it('POST /chat returns a JSON response with a reply field', async () => {
    const { status, body } = await httpPost(
      `http://localhost:${TEST_PORT}/chat`,
      { message: 'Hello' },
    );
    expect(status).toBe(200);
    const json = JSON.parse(body);
    expect(json).toHaveProperty('reply');
    expect(typeof json.reply).toBe('string');
  });

  it('POST /stream returns SSE content-type', async () => {
    const { headers } = await httpPostStream(
      `http://localhost:${TEST_PORT}/stream`,
      { message: 'Hello stream' },
    );
    expect(headers['content-type']).toMatch(/text\/event-stream/);
  });

  it('POST /stream response body contains SSE data lines', async () => {
    const { body } = await httpPostStream(
      `http://localhost:${TEST_PORT}/stream`,
      { message: 'Hi' },
    );
    // SSE format: "data: ..." lines
    expect(body).toMatch(/data:/);
  });

  it('POST /chat with missing message returns 400', async () => {
    const { status } = await httpPost(
      `http://localhost:${TEST_PORT}/chat`,
      { /* no message */ },
    );
    expect(status).toBe(400);
  });

  it('unknown route returns 404', async () => {
    const { status } = await httpGet(`http://localhost:${TEST_PORT}/does-not-exist`);
    expect(status).toBe(404);
  });

  it('server shuts down cleanly when shutdown function is called', async () => {
    // Verify that calling shutdown does not throw and the server stops
    // We use a separate short-lived server to test isolation
    let shutdownFn: (() => void) | undefined;
    const port2 = TEST_PORT + 1;
    shutdownFn = await runDev({ port: port2, entry: agentEntryPath, mock: true });
    await new Promise((r) => setTimeout(r, 80));

    const before = await httpGet(`http://localhost:${port2}/`);
    expect(before.status).toBe(200);

    shutdownFn();

    // After shutdown the connection should be refused
    await new Promise((r) => setTimeout(r, 80));
    await expect(httpGet(`http://localhost:${port2}/`)).rejects.toThrow();
  });
});
