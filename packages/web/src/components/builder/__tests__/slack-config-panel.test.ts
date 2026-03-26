/**
 * Tests for SlackConfigPanel logic helpers.
 *
 * Pure unit tests covering channel selection and settings defaults.
 */
import { describe, it, expect } from "vitest";

// ---------------------------------------------------------------------------
// Inline helpers from slack-config-panel.tsx
// ---------------------------------------------------------------------------

type SlackConnectionStatus = "disconnected" | "connected" | "error";

function getStatusLabel(status: SlackConnectionStatus): string {
  const labels: Record<SlackConnectionStatus, string> = {
    connected: "Connected",
    disconnected: "Disconnected",
    error: "Error",
  };
  return labels[status];
}

function toggleChannel(selected: string[], channel: string): string[] {
  return selected.includes(channel)
    ? selected.filter((c) => c !== channel)
    : [...selected, channel];
}

function normalizeSlashCommand(value: string): string {
  if (!value.startsWith("/")) return `/${value}`;
  return value;
}

function clampResponseLength(value: number): number {
  return Math.max(100, Math.min(40000, value));
}

// ---------------------------------------------------------------------------
// Tests: getStatusLabel
// ---------------------------------------------------------------------------

describe("getStatusLabel", () => {
  it("returns Connected for connected status", () => {
    expect(getStatusLabel("connected")).toBe("Connected");
  });

  it("returns Disconnected for disconnected status", () => {
    expect(getStatusLabel("disconnected")).toBe("Disconnected");
  });

  it("returns Error for error status", () => {
    expect(getStatusLabel("error")).toBe("Error");
  });
});

// ---------------------------------------------------------------------------
// Tests: toggleChannel
// ---------------------------------------------------------------------------

describe("toggleChannel", () => {
  it("adds a channel not already in the list", () => {
    const result = toggleChannel(["#support"], "#general");
    expect(result).toContain("#general");
    expect(result).toContain("#support");
  });

  it("removes a channel that is already in the list", () => {
    const result = toggleChannel(["#support", "#general"], "#general");
    expect(result).not.toContain("#general");
    expect(result).toContain("#support");
  });

  it("does not mutate the original array", () => {
    const original = ["#support"];
    toggleChannel(original, "#general");
    expect(original).toHaveLength(1);
  });

  it("returns empty array when removing last channel", () => {
    const result = toggleChannel(["#support"], "#support");
    expect(result).toHaveLength(0);
  });

  it("handles adding to an empty list", () => {
    const result = toggleChannel([], "#general");
    expect(result).toEqual(["#general"]);
  });
});

// ---------------------------------------------------------------------------
// Tests: normalizeSlashCommand
// ---------------------------------------------------------------------------

describe("normalizeSlashCommand", () => {
  it("prepends / when missing", () => {
    expect(normalizeSlashCommand("agent")).toBe("/agent");
  });

  it("does not add extra / when already present", () => {
    expect(normalizeSlashCommand("/agent")).toBe("/agent");
  });

  it("handles empty string", () => {
    expect(normalizeSlashCommand("")).toBe("/");
  });

  it("preserves commands with hyphens", () => {
    expect(normalizeSlashCommand("/my-agent")).toBe("/my-agent");
  });
});

// ---------------------------------------------------------------------------
// Tests: clampResponseLength
// ---------------------------------------------------------------------------

describe("clampResponseLength", () => {
  it("clamps values below minimum to 100", () => {
    expect(clampResponseLength(0)).toBe(100);
    expect(clampResponseLength(50)).toBe(100);
    expect(clampResponseLength(99)).toBe(100);
  });

  it("clamps values above Slack max to 40000", () => {
    expect(clampResponseLength(40001)).toBe(40000);
    expect(clampResponseLength(999999)).toBe(40000);
  });

  it("preserves valid values in range", () => {
    expect(clampResponseLength(100)).toBe(100);
    expect(clampResponseLength(4000)).toBe(4000);
    expect(clampResponseLength(40000)).toBe(40000);
    expect(clampResponseLength(1500)).toBe(1500);
  });
});

// ---------------------------------------------------------------------------
// Tests: SlackConnectionStatus type coverage
// ---------------------------------------------------------------------------

describe("SlackConnectionStatus values", () => {
  const allStatuses: SlackConnectionStatus[] = ["connected", "disconnected", "error"];

  it("covers all statuses with labels", () => {
    for (const s of allStatuses) {
      expect(getStatusLabel(s)).toBeTruthy();
    }
  });
});
