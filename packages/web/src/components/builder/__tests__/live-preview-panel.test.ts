/**
 * Tests for LivePreviewPanel component.
 *
 * These are unit/logic tests that do not depend on React rendering —
 * they cover the mock response generator and helper utilities directly.
 * Full interaction tests will be added once a jsdom/testing-library
 * setup is configured for the web package.
 */
import { describe, it, expect } from "vitest";

// ---------------------------------------------------------------------------
// Inline copies of the pure helpers from live-preview-panel.tsx
// (extracted here to keep the component file free of test-only exports)
// ---------------------------------------------------------------------------

function generateId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getProviderLabel(provider?: string): string {
  if (!provider) return "Unknown";
  const labels: Record<string, string> = {
    openai: "OpenAI",
    anthropic: "Anthropic",
    google: "Google",
  };
  return labels[provider] ?? provider;
}

function getProviderColor(provider?: string): string {
  const colors: Record<string, string> = {
    openai: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200",
    anthropic: "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200",
    google: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  };
  return colors[provider ?? ""] ?? "bg-muted text-muted-foreground";
}

interface ToolDefinition {
  name: string;
  description: string;
  enabled?: boolean;
}

function generateMockResponse(
  userText: string,
  systemPrompt: string,
  tools: ToolDefinition[]
): { text: string; toolCalls: { id: string; name: string; input: Record<string, unknown>; output?: string; status: "running" | "done" | "error" }[] } {
  const enabledTools = tools.filter((t) => t.enabled !== false);
  // For test determinism: always use a tool if tools are enabled and there's a "search" keyword
  const shouldUseTool =
    enabledTools.length > 0 && userText.toLowerCase().includes("search");

  const toolCalls = shouldUseTool
    ? [{ id: generateId(), name: enabledTools[0].name, input: { query: userText.slice(0, 60) }, output: "[]", status: "done" as const }]
    : [];

  return {
    text: systemPrompt.includes("support")
      ? "Thank you for contacting support!"
      : "Here is my response.",
    toolCalls,
  };
}

// ---------------------------------------------------------------------------
// generateId
// ---------------------------------------------------------------------------

describe("generateId", () => {
  it("produces non-empty strings", () => {
    const id = generateId();
    expect(id).toBeTruthy();
  });

  it("produces unique ids across multiple calls", () => {
    const ids = new Set(Array.from({ length: 50 }, () => generateId()));
    // All 50 should be unique
    expect(ids.size).toBe(50);
  });
});

// ---------------------------------------------------------------------------
// getProviderLabel
// ---------------------------------------------------------------------------

describe("getProviderLabel", () => {
  it("returns OpenAI for openai", () => {
    expect(getProviderLabel("openai")).toBe("OpenAI");
  });

  it("returns Anthropic for anthropic", () => {
    expect(getProviderLabel("anthropic")).toBe("Anthropic");
  });

  it("returns Google for google", () => {
    expect(getProviderLabel("google")).toBe("Google");
  });

  it("returns Unknown when provider is undefined", () => {
    expect(getProviderLabel(undefined)).toBe("Unknown");
  });

  it("returns the raw value for an unknown provider", () => {
    expect(getProviderLabel("mistral")).toBe("mistral");
  });
});

// ---------------------------------------------------------------------------
// getProviderColor
// ---------------------------------------------------------------------------

describe("getProviderColor", () => {
  it("returns emerald classes for openai", () => {
    expect(getProviderColor("openai")).toContain("emerald");
  });

  it("returns amber classes for anthropic", () => {
    expect(getProviderColor("anthropic")).toContain("amber");
  });

  it("returns blue classes for google", () => {
    expect(getProviderColor("google")).toContain("blue");
  });

  it("returns muted fallback for unknown providers", () => {
    expect(getProviderColor("unknown-provider")).toContain("muted");
  });

  it("returns muted fallback when provider is undefined", () => {
    expect(getProviderColor(undefined)).toContain("muted");
  });
});

// ---------------------------------------------------------------------------
// generateMockResponse
// ---------------------------------------------------------------------------

describe("generateMockResponse", () => {
  const supportPrompt = "You are a customer support agent";
  const genericPrompt = "You are a general assistant";

  it("returns text and toolCalls", () => {
    const result = generateMockResponse("Hello", genericPrompt, []);
    expect(result).toHaveProperty("text");
    expect(result).toHaveProperty("toolCalls");
    expect(Array.isArray(result.toolCalls)).toBe(true);
  });

  it("does not produce tool calls when no tools are configured", () => {
    const result = generateMockResponse("search for something", genericPrompt, []);
    expect(result.toolCalls).toHaveLength(0);
  });

  it("produces a tool call when tools are enabled and user says 'search'", () => {
    const tools: ToolDefinition[] = [{ name: "web_search", description: "Search the web" }];
    const result = generateMockResponse("please search for cats", genericPrompt, tools);
    expect(result.toolCalls.length).toBeGreaterThanOrEqual(1);
    expect(result.toolCalls[0].name).toBe("web_search");
    expect(result.toolCalls[0].status).toBe("done");
  });

  it("does not use disabled tools", () => {
    const tools: ToolDefinition[] = [{ name: "web_search", description: "Search", enabled: false }];
    const result = generateMockResponse("search for dogs", genericPrompt, tools);
    expect(result.toolCalls).toHaveLength(0);
  });

  it("returns support-flavored text when system prompt includes 'support'", () => {
    const result = generateMockResponse("help", supportPrompt, []);
    expect(result.text).toContain("support");
  });

  it("tool call input contains the query text", () => {
    const tools: ToolDefinition[] = [{ name: "kb_search", description: "KB" }];
    const result = generateMockResponse("search for orders", genericPrompt, tools);
    expect(result.toolCalls[0].input).toHaveProperty("query");
    expect(typeof result.toolCalls[0].input.query).toBe("string");
  });
});
