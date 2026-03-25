/**
 * `zen init <project-name>` command.
 *
 * Scaffolds a new agent project directory with:
 *   - package.json
 *   - tsconfig.json
 *   - src/agent.ts
 *   - src/tools.ts
 *   - .env
 *   - .gitignore
 *   - README.md
 *
 * Uses only Node built-ins (fs, path) — no heavy dependencies.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface InitCommandOptions {
  /** Target directory name / project name. */
  name: string;
  /** Override working directory (used in tests). Defaults to process.cwd(). */
  cwd?: string;
  /** Template to use from the marketplace. Defaults to "default". */
  template?: string;
}

// ---------------------------------------------------------------------------
// File templates
// ---------------------------------------------------------------------------

function packageJson(name: string): string {
  const pkg = {
    name,
    version: '0.1.0',
    private: true,
    type: 'module',
    scripts: {
      dev: 'zen dev',
      deploy: 'zen deploy',
      build: 'tsc -b',
      typecheck: 'tsc --noEmit',
    },
    dependencies: {
      '@zenagent/sdk': 'latest',
      zod: '^3.23.0',
    },
    devDependencies: {
      '@types/node': '^22.0.0',
      typescript: '^5.5.0',
    },
  };
  return JSON.stringify(pkg, null, 2) + '\n';
}

function tsconfigJson(): string {
  const tsconfig = {
    extends: '@zenagent/sdk/tsconfig.recommended',
    compilerOptions: {
      outDir: 'dist',
      rootDir: 'src',
    },
    include: ['src'],
  };
  return JSON.stringify(tsconfig, null, 2) + '\n';
}

const agentTs = `import { defineAgent } from '@zenagent/sdk';

export default defineAgent({
  name: 'my-agent',
  systemPrompt: 'You are a helpful assistant.',
  llm: { provider: 'openai', model: 'gpt-4o' },
  memory: { strategy: 'sliding-window', maxMessages: 20 },
});
`;

const toolsTs = `import { defineTool } from '@zenagent/sdk';
import { z } from 'zod';

export const greetTool = defineTool({
  name: 'greet',
  description: 'Greet a user by name',
  parameters: z.object({ name: z.string() }),
  handler: async ({ name }) => \`Hello, \${name}!\`,
});
`;

const dotenv = `# ZenAgent environment variables
# Copy this file to .env and fill in your API keys.

OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_AI_API_KEY=...
`;

const dotgitignore = `node_modules/
dist/
.env
*.js.map
`;

function readme(name: string): string {
  return `# ${name}

An AI agent built with [ZenAgent](https://zenagent.dev).

## Quickstart

\`\`\`bash
# 1. Install dependencies
npm install

# 2. Configure your API keys
cp .env.example .env
# Edit .env and add your OPENAI_API_KEY (or other provider key)

# 3. Start the local dev server
npm run dev
# Open http://localhost:3737 in your browser
\`\`\`

## Project structure

\`\`\`
src/
  agent.ts   # Agent definition
  tools.ts   # Custom tools
\`\`\`

## Deploy

\`\`\`bash
npm run deploy
\`\`\`
`;
}

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

/**
 * Execute the `zen init` command.
 *
 * Scaffolds a new project directory at `<cwd>/<name>`.
 *
 * @throws {Error} If the target directory already exists.
 */
export async function runInit(options: InitCommandOptions): Promise<void> {
  const { name, cwd = process.cwd() } = options;

  const projectDir = path.join(cwd, name);

  if (fs.existsSync(projectDir)) {
    throw new Error(
      `Directory "${name}" already exists. Choose a different project name or remove the existing directory.`,
    );
  }

  // Create directory structure
  fs.mkdirSync(projectDir, { recursive: true });
  fs.mkdirSync(path.join(projectDir, 'src'), { recursive: true });

  // Write all scaffold files
  const files: Array<[string, string]> = [
    ['package.json', packageJson(name)],
    ['tsconfig.json', tsconfigJson()],
    ['src/agent.ts', agentTs],
    ['src/tools.ts', toolsTs],
    ['.env', dotenv],
    ['.gitignore', dotgitignore],
    ['README.md', readme(name)],
  ];

  for (const [relativePath, content] of files) {
    const fullPath = path.join(projectDir, relativePath);
    fs.writeFileSync(fullPath, content, 'utf-8');
  }

  // Print success
  console.log(`\nCreated project "${name}" at ${projectDir}`);
  console.log('\nNext steps:');
  console.log(`  cd ${name}`);
  console.log('  npm install');
  console.log('  # Add your API key to .env');
  console.log('  npm run dev\n');
}
