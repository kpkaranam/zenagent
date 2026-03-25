/**
 * Tests for `zen init` command.
 *
 * Uses a temp directory for each test to avoid side effects.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { runInit } from '../commands/init.js';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zen-init-test-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('zen init', () => {
  it('creates a directory with the given project name', async () => {
    await runInit({ name: 'my-project', cwd: tmpDir });
    expect(fs.existsSync(path.join(tmpDir, 'my-project'))).toBe(true);
    expect(fs.statSync(path.join(tmpDir, 'my-project')).isDirectory()).toBe(true);
  });

  it('generates all expected files', async () => {
    await runInit({ name: 'test-agent', cwd: tmpDir });
    const projectDir = path.join(tmpDir, 'test-agent');

    const expectedFiles = [
      'package.json',
      'tsconfig.json',
      'src/agent.ts',
      'src/tools.ts',
      '.env',
      '.gitignore',
      'README.md',
    ];

    for (const file of expectedFiles) {
      expect(fs.existsSync(path.join(projectDir, file)), `missing ${file}`).toBe(true);
    }
  });

  it('generates package.json with correct content', async () => {
    await runInit({ name: 'pkg-test', cwd: tmpDir });
    const pkgPath = path.join(tmpDir, 'pkg-test', 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));

    expect(pkg.name).toBe('pkg-test');
    expect(pkg.dependencies['@zenagent/sdk']).toBeDefined();
    expect(pkg.scripts.dev).toBeDefined();
    expect(pkg.scripts.deploy).toBeDefined();
  });

  it('generates tsconfig.json extending SDK recommended config', async () => {
    await runInit({ name: 'tsconfig-test', cwd: tmpDir });
    const tsPath = path.join(tmpDir, 'tsconfig-test', 'tsconfig.json');
    const tsconfig = JSON.parse(fs.readFileSync(tsPath, 'utf-8'));

    expect(tsconfig.extends).toBeDefined();
    expect(typeof tsconfig.extends).toBe('string');
  });

  it('generates a valid agent.ts starter file with defineAgent call', async () => {
    await runInit({ name: 'agent-test', cwd: tmpDir });
    const agentPath = path.join(tmpDir, 'agent-test', 'src', 'agent.ts');
    const content = fs.readFileSync(agentPath, 'utf-8');

    expect(content).toContain("from '@zenagent/sdk'");
    expect(content).toContain('defineAgent(');
    expect(content).toContain('systemPrompt');
    expect(content).toContain("provider: 'openai'");
  });

  it('generates a valid tools.ts file with defineTool call', async () => {
    await runInit({ name: 'tools-test', cwd: tmpDir });
    const toolsPath = path.join(tmpDir, 'tools-test', 'src', 'tools.ts');
    const content = fs.readFileSync(toolsPath, 'utf-8');

    expect(content).toContain("from '@zenagent/sdk'");
    expect(content).toContain('defineTool(');
    expect(content).toContain('greetTool');
  });

  it('generates .env with placeholder API keys', async () => {
    await runInit({ name: 'env-test', cwd: tmpDir });
    const envPath = path.join(tmpDir, 'env-test', '.env');
    const content = fs.readFileSync(envPath, 'utf-8');

    expect(content).toContain('OPENAI_API_KEY');
  });

  it('generates a .gitignore that excludes node_modules and .env', async () => {
    await runInit({ name: 'gitignore-test', cwd: tmpDir });
    const gitignorePath = path.join(tmpDir, 'gitignore-test', '.gitignore');
    const content = fs.readFileSync(gitignorePath, 'utf-8');

    expect(content).toContain('node_modules');
    expect(content).toContain('.env');
  });

  it('throws an error if the project directory already exists', async () => {
    const existingDir = path.join(tmpDir, 'existing-project');
    fs.mkdirSync(existingDir);

    await expect(
      runInit({ name: 'existing-project', cwd: tmpDir }),
    ).rejects.toThrow(/already exists/i);
  });

  it('generates README.md with quickstart instructions', async () => {
    await runInit({ name: 'readme-test', cwd: tmpDir });
    const readmePath = path.join(tmpDir, 'readme-test', 'README.md');
    const content = fs.readFileSync(readmePath, 'utf-8');

    expect(content).toContain('readme-test');
    expect(content.toLowerCase()).toContain('npm');
  });
});
