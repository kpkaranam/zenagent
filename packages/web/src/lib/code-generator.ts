/**
 * Code generation engine for the Visual Builder.
 *
 * Converts an AgentConfig (and optional tool definitions / knowledge-base
 * reference) into a set of TypeScript source files that can be deployed with
 * the ZenAgent SDK.  This is a one-way (read-only) export — the generated
 * code reflects the current visual configuration; it cannot be imported back.
 */

import type { AgentConfig, ToolDefinition } from "@zenagent/shared";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface KnowledgeBaseRef {
  name: string;
  id: string;
}

export interface CodeGeneratorInput {
  agentConfig: AgentConfig;
  tools?: ToolDefinition[];
  knowledgeBase?: KnowledgeBaseRef;
}

export interface GeneratedFile {
  /** Relative path inside the project, e.g. "src/agent.ts" */
  path: string;
  /** Full file contents as a string */
  content: string;
  /** Language identifier for syntax highlighting */
  language: string;
}

export interface GeneratedCode {
  files: GeneratedFile[];
  /** Contents of the generated package.json */
  packageJson: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Convert an agent name to a URL/npm-safe slug.
 * e.g. "My Support Bot!" -> "my-support-bot"
 */
export function toAgentSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "agent";
}

/**
 * Convert a tool name (which may contain hyphens) to a valid camelCase
 * JavaScript identifier.
 * e.g. "lookup-order" -> "lookupOrder"
 */
export function toToolIdentifier(name: string): string {
  return name
    .replace(/[-_\s]+(.)/g, (_, c: string) => c.toUpperCase())
    .replace(/^[^a-zA-Z_$]/, "_")
    .replace(/[^a-zA-Z0-9_$]/g, "_");
}

/**
 * Escape a string for use inside a JavaScript template literal.
 * Escapes backticks and ${} interpolation sequences.
 */
export function escapeTemplateLiteral(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/`/g, "\\`")
    .replace(/\$\{/g, "\\${");
}

/**
 * Escape a string for use inside a double-quoted JavaScript string literal.
 */
export function escapeStringLiteral(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t");
}

/**
 * Infer a Zod type constructor from a JSON Schema type string.
 */
function jsonSchemaTypeToZod(type: unknown): string {
  switch (type) {
    case "string":
      return "string";
    case "number":
    case "integer":
      return "number";
    case "boolean":
      return "boolean";
    case "array":
      return "array(z.unknown())";
    case "object":
      return "object({})";
    default:
      return "unknown";
  }
}

// ---------------------------------------------------------------------------
// File generators
// ---------------------------------------------------------------------------

/**
 * Generate `src/agent.ts` from the agent config.
 */
function generateAgentFile(
  config: AgentConfig,
  hasTools: boolean,
): string {
  const { llm, memory, channels } = config;

  const lines: string[] = [];

  lines.push(`import { defineAgent } from '@zenagent/sdk';`);
  if (hasTools) {
    lines.push(`import { tools } from './tools';`);
  }
  lines.push("");
  lines.push(`export default defineAgent({`);
  lines.push(`  name: "${escapeStringLiteral(config.name)}",`);

  if (config.description && config.description.trim().length > 0) {
    lines.push(`  description: "${escapeStringLiteral(config.description)}",`);
  }

  lines.push(`  systemPrompt: \`${escapeTemplateLiteral(config.systemPrompt)}\`,`);

  // LLM block
  lines.push(`  llm: {`);
  lines.push(`    provider: "${llm.provider}",`);
  lines.push(`    model: "${escapeStringLiteral(llm.model)}",`);
  if (llm.temperature !== undefined) {
    lines.push(`    temperature: ${llm.temperature},`);
  }
  if (llm.maxTokens !== undefined) {
    lines.push(`    maxTokens: ${llm.maxTokens},`);
  }

  if (llm.fallback && llm.fallback.length > 0) {
    const fallbackItems = llm.fallback
      .map((fb) => {
        const parts = [`provider: "${fb.provider}", model: "${escapeStringLiteral(fb.model)}"`];
        if (fb.temperature !== undefined) parts.push(`temperature: ${fb.temperature}`);
        if (fb.maxTokens !== undefined) parts.push(`maxTokens: ${fb.maxTokens}`);
        return `{ ${parts.join(", ")} }`;
      })
      .join(", ");
    lines.push(`    fallback: [${fallbackItems}],`);
  }

  lines.push(`  },`);

  // Tools
  if (hasTools) {
    lines.push(`  tools,`);
  }

  // Memory block
  if (memory) {
    lines.push(`  memory: {`);
    lines.push(`    strategy: "${memory.strategy}",`);
    if (memory.maxMessages !== undefined) {
      lines.push(`    maxMessages: ${memory.maxMessages},`);
    }
    lines.push(`  },`);
  }

  // Channels block
  if (channels) {
    lines.push(`  channels: {`);

    if (channels.web) {
      lines.push(`    web: {`);
      lines.push(`      enabled: ${channels.web.enabled},`);
      if (channels.web.theme) {
        const t = channels.web.theme;
        lines.push(`      theme: {`);
        lines.push(`        primaryColor: "${escapeStringLiteral(t.primaryColor)}",`);
        lines.push(`        backgroundColor: "${escapeStringLiteral(t.backgroundColor)}",`);
        lines.push(`        textColor: "${escapeStringLiteral(t.textColor)}",`);
        lines.push(`        position: "${t.position}",`);
        lines.push(`      },`);
      }
      if (channels.web.greeting) {
        lines.push(`      greeting: "${escapeStringLiteral(channels.web.greeting)}",`);
      }
      lines.push(`    },`);
    }

    if (channels.slack) {
      lines.push(`    slack: {`);
      lines.push(`      enabled: ${channels.slack.enabled},`);
      if (channels.slack.channels && channels.slack.channels.length > 0) {
        const ch = channels.slack.channels.map((c) => `"${escapeStringLiteral(c)}"`).join(", ");
        lines.push(`      channels: [${ch}],`);
      }
      lines.push(`    },`);
    }

    lines.push(`  },`);
  }

  lines.push(`});`);
  lines.push("");

  return lines.join("\n");
}

/**
 * Generate `src/tools.ts` from a list of tool definitions.
 * Returns null when there are no tools.
 */
function generateToolsFile(tools: ToolDefinition[]): string | null {
  if (tools.length === 0) return null;

  const lines: string[] = [];

  lines.push(`import { defineTool } from '@zenagent/sdk';`);
  lines.push(`import { z } from 'zod';`);
  lines.push("");

  const identifiers: string[] = [];

  for (const tool of tools) {
    const identifier = toToolIdentifier(tool.name);
    identifiers.push(identifier);

    lines.push(`export const ${identifier} = defineTool({`);
    lines.push(`  name: "${escapeStringLiteral(tool.name)}",`);
    lines.push(`  description: "${escapeStringLiteral(tool.description)}",`);

    // Parameters: convert JSON Schema properties to Zod fields
    const params = tool.parameters as {
      properties?: Record<string, { type?: unknown; description?: string }>;
      required?: string[];
    };

    const props = params.properties ?? {};
    const propEntries = Object.entries(props);

    if (propEntries.length === 0) {
      lines.push(`  parameters: z.object({}),`);
    } else {
      lines.push(`  parameters: z.object({`);
      for (const [propName, propSchema] of propEntries) {
        const zodType = jsonSchemaTypeToZod(propSchema.type);
        const description = propSchema.description
          ? `.describe("${escapeStringLiteral(propSchema.description)}")`
          : "";
        lines.push(`    ${propName}: z.${zodType}()${description},`);
      }
      lines.push(`  }),`);
    }

    lines.push(`  handler: async (input) => {`);
    lines.push(`    // TODO: Implement ${tool.name} logic`);
    lines.push(`    throw new Error('Not implemented');`);
    lines.push(`  },`);
    lines.push(`});`);
    lines.push("");
  }

  lines.push(`export const tools = [${identifiers.join(", ")}];`);
  lines.push("");

  return lines.join("\n");
}

/**
 * Generate `package.json` for the exported agent project.
 */
function generatePackageJson(config: AgentConfig): string {
  const slug = toAgentSlug(config.name);
  const pkg = {
    name: `${slug}-agent`,
    private: true,
    scripts: {
      dev: "zen dev",
      deploy: "zen deploy",
    },
    dependencies: {
      "@zenagent/sdk": "^0.1.0",
      zod: "^3.23.0",
    },
  };
  return JSON.stringify(pkg, null, 2);
}

/**
 * Generate `tsconfig.json` for the exported agent project.
 */
function generateTsConfig(): string {
  const config = {
    compilerOptions: {
      target: "ES2022",
      module: "commonjs",
      lib: ["ES2022"],
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
      outDir: "dist",
      rootDir: "src",
    },
    include: ["src/**/*.ts"],
    exclude: ["node_modules", "dist"],
  };
  return JSON.stringify(config, null, 2);
}

/**
 * Generate `.env` template.
 */
function generateEnvFile(config: AgentConfig): string {
  const lines = [
    "# ZenAgent environment variables",
    "# Copy this file to .env.local and fill in your values.",
    "",
  ];

  const provider = config.llm.provider;
  if (provider === "openai") {
    lines.push("OPENAI_API_KEY=sk-...");
  } else if (provider === "anthropic") {
    lines.push("ANTHROPIC_API_KEY=sk-ant-...");
  } else if (provider === "google") {
    lines.push("GOOGLE_AI_API_KEY=...");
  }

  lines.push("");
  return lines.join("\n");
}

/**
 * Generate `.gitignore`.
 */
function generateGitignore(): string {
  return [
    "node_modules/",
    "dist/",
    ".env.local",
    ".env",
    "*.js.map",
    "",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

/**
 * Generate a set of TypeScript source files from a visual agent configuration.
 *
 * @example
 * ```ts
 * const result = generateAgentCode({ agentConfig: myConfig, tools: myTools });
 * // result.files[0].path === 'src/agent.ts'
 * ```
 */
export function generateAgentCode(input: CodeGeneratorInput): GeneratedCode {
  const { agentConfig, tools = [] } = input;

  // Use the tools array passed in, or fall back to what is on the config
  const effectiveTools = tools.length > 0
    ? tools
    : (agentConfig.tools ?? []);

  const hasTools = effectiveTools.length > 0;

  const files: GeneratedFile[] = [];

  // src/agent.ts
  files.push({
    path: "src/agent.ts",
    content: generateAgentFile(agentConfig, hasTools),
    language: "typescript",
  });

  // src/tools.ts (only when tools are configured)
  if (hasTools) {
    const toolsContent = generateToolsFile(effectiveTools);
    if (toolsContent !== null) {
      files.push({
        path: "src/tools.ts",
        content: toolsContent,
        language: "typescript",
      });
    }
  }

  // package.json
  const packageJsonContent = generatePackageJson(agentConfig);
  files.push({
    path: "package.json",
    content: packageJsonContent,
    language: "json",
  });

  // tsconfig.json
  files.push({
    path: "tsconfig.json",
    content: generateTsConfig(),
    language: "json",
  });

  // .env
  files.push({
    path: ".env",
    content: generateEnvFile(agentConfig),
    language: "plaintext",
  });

  // .gitignore
  files.push({
    path: ".gitignore",
    content: generateGitignore(),
    language: "plaintext",
  });

  return {
    files,
    packageJson: packageJsonContent,
  };
}
