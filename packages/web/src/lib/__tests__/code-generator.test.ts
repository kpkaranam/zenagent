/**
 * Tests for the Visual Builder code generation engine.
 *
 * Covers: agent.ts generation, tools.ts generation, package.json,
 * special-character escaping, fallback chains, channel config,
 * optional fields, and basic TypeScript syntax validity.
 */

import { describe, it, expect } from "vitest";
import {
  generateAgentCode,
  toAgentSlug,
  toToolIdentifier,
  escapeTemplateLiteral,
  escapeStringLiteral,
  type CodeGeneratorInput,
} from "../code-generator";
import type { AgentConfig, ToolDefinition } from "@zenagent/shared";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const BASE_CONFIG: AgentConfig = {
  name: "Support Bot",
  systemPrompt: "You are a helpful support agent.",
  llm: { provider: "openai", model: "gpt-4o", temperature: 0.7, maxTokens: 1024 },
  memory: { strategy: "sliding-window", maxMessages: 20 },
};

const TOOL_DEF: ToolDefinition = {
  name: "lookup-order",
  description: "Look up an order by its ID",
  parameters: {
    type: "object",
    properties: {
      orderId: { type: "string", description: "The order identifier" },
    },
    required: ["orderId"],
  },
};

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

function getFile(result: ReturnType<typeof generateAgentCode>, path: string) {
  const file = result.files.find((f) => f.path === path);
  if (!file) throw new Error(`File not found: ${path} (available: ${result.files.map((f) => f.path).join(", ")})`);
  return file;
}

// ---------------------------------------------------------------------------
// 1. Generates valid agent.ts with correct config
// ---------------------------------------------------------------------------

describe("generateAgentCode — agent.ts", () => {
  it("includes agent name, provider and model", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain(`name: "Support Bot"`);
    expect(agentFile.content).toContain(`provider: "openai"`);
    expect(agentFile.content).toContain(`model: "gpt-4o"`);
  });

  it("includes temperature and maxTokens from config", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain("temperature: 0.7");
    expect(agentFile.content).toContain("maxTokens: 1024");
  });

  it("imports defineAgent from @zenagent/sdk", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain(`import { defineAgent } from '@zenagent/sdk'`);
  });

  it("uses the system prompt in a template literal", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain("systemPrompt: `You are a helpful support agent.`");
  });

  it("memory config matches input strategy and maxMessages", () => {
    const config: AgentConfig = {
      ...BASE_CONFIG,
      memory: { strategy: "summary", maxMessages: 50 },
    };
    const result = generateAgentCode({ agentConfig: config });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain(`strategy: "summary"`);
    expect(agentFile.content).toContain("maxMessages: 50");
  });
});

// ---------------------------------------------------------------------------
// 2. Generates tools.ts when tools are configured
// ---------------------------------------------------------------------------

describe("generateAgentCode — tools.ts", () => {
  it("generates tools.ts when a tool is provided", () => {
    const input: CodeGeneratorInput = { agentConfig: BASE_CONFIG, tools: [TOOL_DEF] };
    const result = generateAgentCode(input);

    expect(result.files.some((f) => f.path === "src/tools.ts")).toBe(true);
  });

  it("tools.ts imports defineTool and z from zod", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG, tools: [TOOL_DEF] });
    const toolsFile = getFile(result, "src/tools.ts");

    expect(toolsFile.content).toContain(`import { defineTool } from '@zenagent/sdk'`);
    expect(toolsFile.content).toContain(`import { z } from 'zod'`);
  });

  it("agent.ts imports tools when tools are configured", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG, tools: [TOOL_DEF] });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain(`import { tools } from './tools'`);
    expect(agentFile.content).toContain("tools,");
  });

  it("tool identifier is camelCased from hyphenated name", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG, tools: [TOOL_DEF] });
    const toolsFile = getFile(result, "src/tools.ts");

    // "lookup-order" -> "lookupOrder"
    expect(toolsFile.content).toContain("const lookupOrder = defineTool(");
  });

  it("tools array export contains all tool identifiers", () => {
    const secondTool: ToolDefinition = {
      name: "send-email",
      description: "Send an email",
      parameters: { type: "object", properties: {} },
    };
    const result = generateAgentCode({
      agentConfig: BASE_CONFIG,
      tools: [TOOL_DEF, secondTool],
    });
    const toolsFile = getFile(result, "src/tools.ts");

    expect(toolsFile.content).toContain("lookupOrder");
    expect(toolsFile.content).toContain("sendEmail");
    expect(toolsFile.content).toMatch(/export const tools = \[lookupOrder, sendEmail\]/);
  });
});

// ---------------------------------------------------------------------------
// 3. No tools.ts when no tools
// ---------------------------------------------------------------------------

describe("generateAgentCode — no tools", () => {
  it("does NOT generate tools.ts when no tools provided", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });

    expect(result.files.some((f) => f.path === "src/tools.ts")).toBe(false);
  });

  it("agent.ts does NOT import tools when no tools provided", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).not.toContain("from './tools'");
    expect(agentFile.content).not.toContain("tools,");
  });
});

// ---------------------------------------------------------------------------
// 4. System prompt with backticks is properly escaped
// ---------------------------------------------------------------------------

describe("escapeTemplateLiteral", () => {
  it("escapes backticks in the system prompt", () => {
    const config: AgentConfig = {
      ...BASE_CONFIG,
      systemPrompt: "Use `code` blocks for all examples.",
    };
    const result = generateAgentCode({ agentConfig: config });
    const agentFile = getFile(result, "src/agent.ts");

    // Backtick must be escaped inside template literal — appears as \` in source
    expect(agentFile.content).toContain("\\`code\\`");
    // The systemPrompt value should not contain a bare (unescaped) backtick
    // after the opening delimiter; check the raw string excludes bare backticks
    const systemPromptLine = agentFile.content
      .split("\n")
      .find((l) => l.trimStart().startsWith("systemPrompt:")) ?? "";
    // The line must contain an escaped backtick (\`) rather than a bare one
    expect(systemPromptLine).toContain("\\`");
  });

  it("escapes ${} interpolation sequences", () => {
    const config: AgentConfig = {
      ...BASE_CONFIG,
      systemPrompt: "Always greet with ${greeting}.",
    };
    const result = generateAgentCode({ agentConfig: config });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain("\\${greeting}");
  });

  it("escapeTemplateLiteral helper escapes both backtick and interpolation", () => {
    const input = "hello `world` and ${name}";
    const escaped = escapeTemplateLiteral(input);
    expect(escaped).toBe("hello \\`world\\` and \\${name}");
  });
});

// ---------------------------------------------------------------------------
// 5. Special characters in strings are escaped
// ---------------------------------------------------------------------------

describe("escapeStringLiteral", () => {
  it("escapes double quotes in name", () => {
    const config: AgentConfig = {
      ...BASE_CONFIG,
      name: 'My "Best" Bot',
    };
    const result = generateAgentCode({ agentConfig: config });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain(`name: "My \\"Best\\" Bot"`);
  });

  it("escapeStringLiteral helper handles newlines and tabs", () => {
    const input = "line1\nline2\ttabbed";
    const escaped = escapeStringLiteral(input);
    expect(escaped).toBe("line1\\nline2\\ttabbed");
  });
});

// ---------------------------------------------------------------------------
// 6. Package.json has correct agent name slug
// ---------------------------------------------------------------------------

describe("generateAgentCode — package.json", () => {
  it("package.json name is derived from the agent name slug", () => {
    const config: AgentConfig = { ...BASE_CONFIG, name: "My Support Bot!" };
    const result = generateAgentCode({ agentConfig: config });
    const pkgContent = result.packageJson;
    const pkg = JSON.parse(pkgContent) as { name: string };

    expect(pkg.name).toBe("my-support-bot-agent");
  });

  it("package.json includes @zenagent/sdk and zod dependencies", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });
    const pkg = JSON.parse(result.packageJson) as {
      dependencies: Record<string, string>;
    };

    expect(pkg.dependencies["@zenagent/sdk"]).toBeTruthy();
    expect(pkg.dependencies["zod"]).toBeTruthy();
  });

  it("package.json has dev and deploy scripts", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });
    const pkg = JSON.parse(result.packageJson) as {
      scripts: Record<string, string>;
    };

    expect(pkg.scripts.dev).toBe("zen dev");
    expect(pkg.scripts.deploy).toBe("zen deploy");
  });

  it("package.json file is included in files array", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });
    expect(result.files.some((f) => f.path === "package.json")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 7. Fallback chain is generated correctly
// ---------------------------------------------------------------------------

describe("generateAgentCode — fallback chain", () => {
  it("generates fallback array when llm.fallback is set", () => {
    const config: AgentConfig = {
      ...BASE_CONFIG,
      llm: {
        provider: "openai",
        model: "gpt-4o",
        fallback: [
          { provider: "anthropic", model: "claude-3-5-sonnet-20241022" },
          { provider: "google", model: "gemini-1.5-pro" },
        ],
      },
    };
    const result = generateAgentCode({ agentConfig: config });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain(`provider: "anthropic"`);
    expect(agentFile.content).toContain(`model: "claude-3-5-sonnet-20241022"`);
    expect(agentFile.content).toContain(`provider: "google"`);
    expect(agentFile.content).toContain(`model: "gemini-1.5-pro"`);
    expect(agentFile.content).toMatch(/fallback: \[/);
  });

  it("omits fallback key when llm.fallback is not set", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).not.toContain("fallback:");
  });
});

// ---------------------------------------------------------------------------
// 8. Channel config included when enabled
// ---------------------------------------------------------------------------

describe("generateAgentCode — channels", () => {
  it("includes web channel block when web is enabled", () => {
    const config: AgentConfig = {
      ...BASE_CONFIG,
      channels: { web: { enabled: true } },
    };
    const result = generateAgentCode({ agentConfig: config });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain("channels:");
    expect(agentFile.content).toContain("web:");
    expect(agentFile.content).toContain("enabled: true");
  });

  it("includes slack channel block when slack is enabled", () => {
    const config: AgentConfig = {
      ...BASE_CONFIG,
      channels: { slack: { enabled: true, channels: ["#support"] } },
    };
    const result = generateAgentCode({ agentConfig: config });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain("slack:");
    expect(agentFile.content).toContain(`"#support"`);
  });

  it("omits channels block when channels is undefined", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).not.toContain("channels:");
  });
});

// ---------------------------------------------------------------------------
// 9. Empty description omitted
// ---------------------------------------------------------------------------

describe("generateAgentCode — optional description", () => {
  it("omits description field when not set", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).not.toContain("description:");
  });

  it("includes description when set to a non-empty string", () => {
    const config: AgentConfig = {
      ...BASE_CONFIG,
      description: "Handles customer support inquiries",
    };
    const result = generateAgentCode({ agentConfig: config });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain(`description: "Handles customer support inquiries"`);
  });

  it("omits description when set to an empty string", () => {
    const config: AgentConfig = { ...BASE_CONFIG, description: "  " };
    const result = generateAgentCode({ agentConfig: config });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).not.toContain("description:");
  });
});

// ---------------------------------------------------------------------------
// 10. Memory config matches input
// ---------------------------------------------------------------------------

describe("generateAgentCode — memory", () => {
  it("uses full strategy when specified", () => {
    const config: AgentConfig = {
      ...BASE_CONFIG,
      memory: { strategy: "full" },
    };
    const result = generateAgentCode({ agentConfig: config });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).toContain(`strategy: "full"`);
    expect(agentFile.content).not.toContain("maxMessages");
  });

  it("omits memory block when memory is undefined", () => {
    const { memory: _memory, ...configWithoutMemory } = BASE_CONFIG;
    const result = generateAgentCode({ agentConfig: configWithoutMemory as AgentConfig });
    const agentFile = getFile(result, "src/agent.ts");

    expect(agentFile.content).not.toContain("memory:");
  });
});

// ---------------------------------------------------------------------------
// 11. Multiple tools generate correct exports
// ---------------------------------------------------------------------------

describe("generateAgentCode — multiple tools", () => {
  it("exports each tool individually and aggregates into tools array", () => {
    const tools: ToolDefinition[] = [
      {
        name: "search-web",
        description: "Search the web",
        parameters: { type: "object", properties: { query: { type: "string" } } },
      },
      {
        name: "get-weather",
        description: "Get current weather",
        parameters: { type: "object", properties: { city: { type: "string" } } },
      },
      {
        name: "send-slack",
        description: "Send a Slack message",
        parameters: { type: "object", properties: { channel: { type: "string" }, message: { type: "string" } } },
      },
    ];

    const result = generateAgentCode({ agentConfig: BASE_CONFIG, tools });
    const toolsFile = getFile(result, "src/tools.ts");

    expect(toolsFile.content).toContain("const searchWeb = defineTool(");
    expect(toolsFile.content).toContain("const getWeather = defineTool(");
    expect(toolsFile.content).toContain("const sendSlack = defineTool(");
    expect(toolsFile.content).toMatch(/export const tools = \[searchWeb, getWeather, sendSlack\]/);
  });
});

// ---------------------------------------------------------------------------
// 12. Generated code is syntactically valid TypeScript (basic check)
// ---------------------------------------------------------------------------

describe("generateAgentCode — basic syntax validity", () => {
  it("agent.ts has balanced braces and parentheses", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG, tools: [TOOL_DEF] });
    const agentContent = getFile(result, "src/agent.ts").content;

    const openBraces = (agentContent.match(/\{/g) ?? []).length;
    const closeBraces = (agentContent.match(/\}/g) ?? []).length;
    expect(openBraces).toBe(closeBraces);

    const openParens = (agentContent.match(/\(/g) ?? []).length;
    const closeParens = (agentContent.match(/\)/g) ?? []).length;
    expect(openParens).toBe(closeParens);
  });

  it("tools.ts has balanced braces and parentheses", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG, tools: [TOOL_DEF] });
    const toolsContent = getFile(result, "src/tools.ts").content;

    const openBraces = (toolsContent.match(/\{/g) ?? []).length;
    const closeBraces = (toolsContent.match(/\}/g) ?? []).length;
    expect(openBraces).toBe(closeBraces);

    const openParens = (toolsContent.match(/\(/g) ?? []).length;
    const closeParens = (toolsContent.match(/\)/g) ?? []).length;
    expect(openParens).toBe(closeParens);
  });

  it("package.json is valid JSON", () => {
    const result = generateAgentCode({ agentConfig: BASE_CONFIG });
    expect(() => JSON.parse(result.packageJson)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// toAgentSlug helper
// ---------------------------------------------------------------------------

describe("toAgentSlug", () => {
  it("converts spaces and special chars to hyphens", () => {
    expect(toAgentSlug("My Support Bot!")).toBe("my-support-bot");
  });

  it("lowercases the name", () => {
    expect(toAgentSlug("UPPERCASE")).toBe("uppercase");
  });

  it("trims leading and trailing hyphens", () => {
    expect(toAgentSlug("---bot---")).toBe("bot");
  });

  it("returns 'agent' for an empty or all-special-char name", () => {
    expect(toAgentSlug("!!!")).toBe("agent");
  });
});

// ---------------------------------------------------------------------------
// toToolIdentifier helper
// ---------------------------------------------------------------------------

describe("toToolIdentifier", () => {
  it("converts hyphen-separated name to camelCase", () => {
    expect(toToolIdentifier("lookup-order")).toBe("lookupOrder");
  });

  it("handles multiple hyphens", () => {
    expect(toToolIdentifier("get-current-weather")).toBe("getCurrentWeather");
  });

  it("handles underscore separator", () => {
    expect(toToolIdentifier("send_email")).toBe("sendEmail");
  });
});
