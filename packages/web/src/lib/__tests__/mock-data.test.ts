/**
 * Tests for mock-data helpers.
 * These run with Vitest once the web package test runner is configured.
 */
import { describe, it, expect } from "vitest";
import {
  MOCK_AGENTS,
  MOCK_AGENT_VERSIONS,
  MOCK_MEMBERS,
  MOCK_API_KEYS,
  MOCK_LLM_KEYS,
  MOCK_WORKSPACE,
  getEnabledChannels,
  getActiveVersionConfig,
  formatDate,
} from "../mock-data";

// ---------------------------------------------------------------------------
// MOCK_AGENTS
// ---------------------------------------------------------------------------

describe("MOCK_AGENTS", () => {
  it("contains at least one agent per status", () => {
    const statuses = MOCK_AGENTS.map((a) => a.status);
    expect(statuses).toContain("active");
    expect(statuses).toContain("inactive");
    expect(statuses).toContain("draft");
    expect(statuses).toContain("archived");
  });

  it("every agent has required fields", () => {
    for (const agent of MOCK_AGENTS) {
      expect(agent.id).toBeTruthy();
      expect(agent.name).toBeTruthy();
      expect(agent.slug).toBeTruthy();
      expect(agent.workspaceId).toBe(MOCK_WORKSPACE.id);
      expect(agent.createdAt).toBeTruthy();
      expect(agent.updatedAt).toBeTruthy();
    }
  });

  it("slugs are URL-safe", () => {
    for (const agent of MOCK_AGENTS) {
      expect(agent.slug).toMatch(/^[a-z0-9-]+$/);
    }
  });
});

// ---------------------------------------------------------------------------
// MOCK_AGENT_VERSIONS
// ---------------------------------------------------------------------------

describe("MOCK_AGENT_VERSIONS", () => {
  it("has version entries for every mock agent", () => {
    for (const agent of MOCK_AGENTS) {
      expect(MOCK_AGENT_VERSIONS).toHaveProperty(agent.id);
    }
  });

  it("versions are sorted newest-first", () => {
    for (const versions of Object.values(MOCK_AGENT_VERSIONS)) {
      for (let i = 0; i < versions.length - 1; i++) {
        expect(versions[i].version).toBeGreaterThan(versions[i + 1].version);
      }
    }
  });

  it("at most one active version per agent", () => {
    for (const [agentId, versions] of Object.entries(MOCK_AGENT_VERSIONS)) {
      const activeCount = versions.filter((v) => v.status === "active").length;
      expect(activeCount).toBeLessThanOrEqual(1);
    }
  });
});

// ---------------------------------------------------------------------------
// getEnabledChannels
// ---------------------------------------------------------------------------

describe("getEnabledChannels", () => {
  it("returns empty array when config is undefined", () => {
    expect(getEnabledChannels(undefined)).toEqual([]);
  });

  it("returns empty array when no channels defined", () => {
    expect(getEnabledChannels({ name: "x", systemPrompt: "", llm: { provider: "openai", model: "gpt-4o" } })).toEqual([]);
  });

  it("returns Web when web channel is enabled", () => {
    const config = {
      name: "x",
      systemPrompt: "",
      llm: { provider: "openai" as const, model: "gpt-4o" },
      channels: { web: { enabled: true } },
    };
    expect(getEnabledChannels(config)).toContain("Web");
  });

  it("does not return Web when web is disabled", () => {
    const config = {
      name: "x",
      systemPrompt: "",
      llm: { provider: "openai" as const, model: "gpt-4o" },
      channels: { web: { enabled: false } },
    };
    expect(getEnabledChannels(config)).not.toContain("Web");
  });

  it("returns both Web and Slack when both enabled", () => {
    const config = {
      name: "x",
      systemPrompt: "",
      llm: { provider: "openai" as const, model: "gpt-4o" },
      channels: { web: { enabled: true }, slack: { enabled: true } },
    };
    const channels = getEnabledChannels(config);
    expect(channels).toContain("Web");
    expect(channels).toContain("Slack");
  });
});

// ---------------------------------------------------------------------------
// getActiveVersionConfig
// ---------------------------------------------------------------------------

describe("getActiveVersionConfig", () => {
  it("returns undefined for agent with no versions", () => {
    expect(getActiveVersionConfig("agent_04")).toBeUndefined();
  });

  it("returns config for agent with an active version", () => {
    const config = getActiveVersionConfig("agent_01");
    expect(config).toBeDefined();
    expect(config?.name).toBeTruthy();
  });

  it("returns undefined when no active version exists", () => {
    const config = getActiveVersionConfig("agent_03");
    // agent_03 has a version but it is inactive
    expect(config).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// formatDate
// ---------------------------------------------------------------------------

describe("formatDate", () => {
  it("formats an ISO date to a human-readable string", () => {
    const result = formatDate("2026-03-25T12:00:00.000Z");
    expect(result).toMatch(/Mar/);
    expect(result).toMatch(/2026/);
  });

  it("does not throw for any mock agent date", () => {
    for (const agent of MOCK_AGENTS) {
      expect(() => formatDate(agent.createdAt)).not.toThrow();
      expect(() => formatDate(agent.updatedAt)).not.toThrow();
    }
  });
});

// ---------------------------------------------------------------------------
// MOCK_MEMBERS
// ---------------------------------------------------------------------------

describe("MOCK_MEMBERS", () => {
  it("has exactly one owner", () => {
    const owners = MOCK_MEMBERS.filter((m) => m.role === "owner");
    expect(owners).toHaveLength(1);
  });

  it("every member has a valid email", () => {
    for (const member of MOCK_MEMBERS) {
      expect(member.user.email).toMatch(/@/);
    }
  });
});

// ---------------------------------------------------------------------------
// MOCK_API_KEYS
// ---------------------------------------------------------------------------

describe("MOCK_API_KEYS", () => {
  it("every key has a prefix and scope", () => {
    for (const key of MOCK_API_KEYS) {
      expect(key.keyPrefix).toBeTruthy();
      expect(["readonly", "deploy", "admin"]).toContain(key.scope);
    }
  });
});

// ---------------------------------------------------------------------------
// MOCK_LLM_KEYS
// ---------------------------------------------------------------------------

describe("MOCK_LLM_KEYS", () => {
  it("at most one key is marked default", () => {
    const defaultKeys = MOCK_LLM_KEYS.filter((k) => k.isDefault);
    expect(defaultKeys.length).toBeLessThanOrEqual(1);
  });
});
