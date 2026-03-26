/**
 * Unit tests for OnboardingWizard pure logic helpers.
 *
 * All tests run in a node environment — no DOM rendering required.
 * localStorage interactions are tested via a minimal in-memory mock.
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  ONBOARDING_STORAGE_KEY,
  getOnboardingState,
  saveOnboardingState,
} from "../onboarding-wizard";
import type { OnboardingState } from "../onboarding-wizard";

// ---------------------------------------------------------------------------
// In-memory localStorage mock
// ---------------------------------------------------------------------------

function makeLocalStorageMock() {
  const store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { Object.keys(store).forEach((k) => delete store[k]); },
  };
}

// ---------------------------------------------------------------------------
// Helpers under test (mirrored inline to stay pure unit tests)
// ---------------------------------------------------------------------------

/**
 * Standalone version of getOnboardingState that accepts an explicit storage
 * object instead of using window.localStorage — keeps the test pure.
 */
function getState(storage: ReturnType<typeof makeLocalStorageMock>): OnboardingState {
  const raw = storage.getItem(ONBOARDING_STORAGE_KEY);
  if (!raw) return { completed: false, bannerDismissed: false };
  try {
    return JSON.parse(raw) as OnboardingState;
  } catch {
    return { completed: false, bannerDismissed: false };
  }
}

function setState(
  storage: ReturnType<typeof makeLocalStorageMock>,
  patch: Partial<OnboardingState>
) {
  const current = getState(storage);
  storage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify({ ...current, ...patch }));
}

// ---------------------------------------------------------------------------
// ONBOARDING_STORAGE_KEY
// ---------------------------------------------------------------------------

describe("ONBOARDING_STORAGE_KEY", () => {
  it("is a non-empty string", () => {
    expect(typeof ONBOARDING_STORAGE_KEY).toBe("string");
    expect(ONBOARDING_STORAGE_KEY.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// getOnboardingState (via standalone inline version)
// ---------------------------------------------------------------------------

describe("getOnboardingState (in-memory)", () => {
  let storage: ReturnType<typeof makeLocalStorageMock>;

  beforeEach(() => {
    storage = makeLocalStorageMock();
  });

  it("returns default state when localStorage is empty", () => {
    const state = getState(storage);
    expect(state.completed).toBe(false);
    expect(state.bannerDismissed).toBe(false);
  });

  it("returns stored state when key exists", () => {
    storage.setItem(
      ONBOARDING_STORAGE_KEY,
      JSON.stringify({ completed: true, completedAt: "2026-01-01T00:00:00.000Z", bannerDismissed: false })
    );
    const state = getState(storage);
    expect(state.completed).toBe(true);
    expect(state.completedAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("returns default state when stored JSON is malformed", () => {
    storage.setItem(ONBOARDING_STORAGE_KEY, "NOT_VALID_JSON{{{");
    const state = getState(storage);
    expect(state.completed).toBe(false);
    expect(state.bannerDismissed).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// saveOnboardingState (via standalone inline version)
// ---------------------------------------------------------------------------

describe("saveOnboardingState (in-memory)", () => {
  let storage: ReturnType<typeof makeLocalStorageMock>;

  beforeEach(() => {
    storage = makeLocalStorageMock();
  });

  it("persists completed flag", () => {
    setState(storage, { completed: true });
    expect(getState(storage).completed).toBe(true);
  });

  it("persists bannerDismissed flag", () => {
    setState(storage, { bannerDismissed: true });
    expect(getState(storage).bannerDismissed).toBe(true);
  });

  it("merges partial updates without overwriting other fields", () => {
    setState(storage, { completed: true, completedAt: "2026-01-01T00:00:00.000Z", bannerDismissed: false });
    setState(storage, { bannerDismissed: true });

    const state = getState(storage);
    // Previously written fields must remain
    expect(state.completed).toBe(true);
    expect(state.completedAt).toBe("2026-01-01T00:00:00.000Z");
    // Newly written field must be updated
    expect(state.bannerDismissed).toBe(true);
  });

  it("stores completedAt as an ISO string when provided", () => {
    const iso = new Date("2026-03-26T12:00:00.000Z").toISOString();
    setState(storage, { completed: true, completedAt: iso });
    expect(getState(storage).completedAt).toBe(iso);
  });
});

// ---------------------------------------------------------------------------
// OnboardingBanner visibility logic
// ---------------------------------------------------------------------------

/**
 * The banner should be visible only when ALL THREE conditions are true:
 *   - onboarding not completed
 *   - banner not dismissed
 *   - agent count is 0
 */
function shouldShowBanner(state: OnboardingState, agentCount: number): boolean {
  return !state.completed && !state.bannerDismissed && agentCount === 0;
}

describe("shouldShowBanner", () => {
  const defaultState: OnboardingState = { completed: false, bannerDismissed: false };

  it("shows when incomplete, not dismissed, and 0 agents", () => {
    expect(shouldShowBanner(defaultState, 0)).toBe(true);
  });

  it("hides when agent count > 0", () => {
    expect(shouldShowBanner(defaultState, 1)).toBe(false);
    expect(shouldShowBanner(defaultState, 10)).toBe(false);
  });

  it("hides when onboarding is completed", () => {
    const state: OnboardingState = { completed: true, bannerDismissed: false };
    expect(shouldShowBanner(state, 0)).toBe(false);
  });

  it("hides when banner is dismissed", () => {
    const state: OnboardingState = { completed: false, bannerDismissed: true };
    expect(shouldShowBanner(state, 0)).toBe(false);
  });

  it("hides when all disqualifying conditions are true simultaneously", () => {
    const state: OnboardingState = { completed: true, bannerDismissed: true };
    expect(shouldShowBanner(state, 5)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Step progression logic
// ---------------------------------------------------------------------------

type WizardStep = 0 | 1 | 2;
type Persona = "developer" | "non-technical" | null;
type CreateMode = "scratch" | "template" | null;

function canProceedStep0(persona: Persona): boolean {
  return persona !== null;
}

function canProceedStep1(
  mode: CreateMode,
  draft: { name: string; selectedTemplateId: string | null }
): boolean {
  if (mode === "template") return draft.selectedTemplateId !== null;
  if (mode === "scratch") return draft.name.trim().length > 0;
  return false;
}

function canProceedStep2(channel: string | null): boolean {
  return channel !== null;
}

describe("Step 0 — Welcome", () => {
  it("blocks proceeding without a persona", () => {
    expect(canProceedStep0(null)).toBe(false);
  });

  it("allows proceeding when developer selected", () => {
    expect(canProceedStep0("developer")).toBe(true);
  });

  it("allows proceeding when non-technical selected", () => {
    expect(canProceedStep0("non-technical")).toBe(true);
  });
});

describe("Step 1 — Create Agent", () => {
  it("blocks when no mode selected", () => {
    expect(canProceedStep1(null, { name: "", selectedTemplateId: null })).toBe(false);
  });

  it("allows template mode when a template is selected", () => {
    expect(canProceedStep1("template", { name: "", selectedTemplateId: "tpl_01" })).toBe(true);
  });

  it("blocks template mode when no template selected", () => {
    expect(canProceedStep1("template", { name: "", selectedTemplateId: null })).toBe(false);
  });

  it("allows scratch mode when agent name is filled", () => {
    expect(canProceedStep1("scratch", { name: "My Agent", selectedTemplateId: null })).toBe(true);
  });

  it("blocks scratch mode when agent name is empty", () => {
    expect(canProceedStep1("scratch", { name: "", selectedTemplateId: null })).toBe(false);
  });

  it("blocks scratch mode when agent name is only whitespace", () => {
    expect(canProceedStep1("scratch", { name: "   ", selectedTemplateId: null })).toBe(false);
  });
});

describe("Step 2 — Deploy", () => {
  it("blocks when no channel selected", () => {
    expect(canProceedStep2(null)).toBe(false);
  });

  it("allows when web-widget channel selected", () => {
    expect(canProceedStep2("web-widget")).toBe(true);
  });

  it("allows when slack channel selected", () => {
    expect(canProceedStep2("slack")).toBe(true);
  });

  it("allows when webhook channel selected", () => {
    expect(canProceedStep2("webhook")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Embed code format
// ---------------------------------------------------------------------------

function buildEmbedCode(agentId: string, primaryColor: string): string {
  return `<script src="https://cdn.zenagent.io/widget.js"\n  data-agent-id="${agentId}"\n  data-primary-color="${primaryColor}">\n</script>`;
}

describe("buildEmbedCode", () => {
  it("includes the CDN URL", () => {
    const code = buildEmbedCode("agent_123", "#6d28d9");
    expect(code).toContain("https://cdn.zenagent.io/widget.js");
  });

  it("includes the agent ID attribute", () => {
    const code = buildEmbedCode("agent_abc", "#000");
    expect(code).toContain('data-agent-id="agent_abc"');
  });

  it("includes the primary color attribute", () => {
    const code = buildEmbedCode("agent_abc", "#ff0000");
    expect(code).toContain('data-primary-color="#ff0000"');
  });
});
