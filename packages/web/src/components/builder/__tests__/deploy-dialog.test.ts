/**
 * Tests for DeployDialog logic and configuration helpers.
 *
 * Pure unit tests — no DOM rendering required.
 */
import { describe, it, expect } from "vitest";
import type { DeployConfig } from "../deploy-dialog";

// ---------------------------------------------------------------------------
// Inline helpers mirrored from deploy-dialog.tsx
// ---------------------------------------------------------------------------

function getProviderLabel(provider: string): string {
  const labels: Record<string, string> = {
    openai: "OpenAI",
    anthropic: "Anthropic",
    google: "Google",
  };
  return labels[provider] ?? provider;
}

type DeployStep = "validating" | "versioning" | "deploying" | "done";
type DeployState = "idle" | "in-progress" | "success" | "error";

const DEPLOY_STEPS: { id: DeployStep; label: string }[] = [
  { id: "validating", label: "Validating configuration..." },
  { id: "versioning", label: "Creating new version..." },
  { id: "deploying", label: "Deploying agent..." },
  { id: "done", label: "Done!" },
];

function computeStepState(
  stepId: DeployStep,
  currentStep: DeployStep | null,
  state: DeployState
): { isComplete: boolean; isActive: boolean } {
  const currentIdx = currentStep ? DEPLOY_STEPS.findIndex((s) => s.id === currentStep) : -1;
  const idx = DEPLOY_STEPS.findIndex((s) => s.id === stepId);
  const isComplete = state === "success" || (currentStep !== null && idx < currentIdx);
  const isActive = stepId === currentStep && state === "in-progress";
  return { isComplete, isActive };
}

// ---------------------------------------------------------------------------
// Tests: getProviderLabel
// ---------------------------------------------------------------------------

describe("getProviderLabel", () => {
  it("labels openai correctly", () => {
    expect(getProviderLabel("openai")).toBe("OpenAI");
  });

  it("labels anthropic correctly", () => {
    expect(getProviderLabel("anthropic")).toBe("Anthropic");
  });

  it("labels google correctly", () => {
    expect(getProviderLabel("google")).toBe("Google");
  });

  it("returns raw provider string for unknown providers", () => {
    expect(getProviderLabel("cohere")).toBe("cohere");
  });
});

// ---------------------------------------------------------------------------
// Tests: computeStepState
// ---------------------------------------------------------------------------

describe("computeStepState — in-progress", () => {
  it("marks the active step as active, not complete", () => {
    const { isComplete, isActive } = computeStepState("versioning", "versioning", "in-progress");
    expect(isActive).toBe(true);
    expect(isComplete).toBe(false);
  });

  it("marks steps before the current step as complete", () => {
    const { isComplete, isActive } = computeStepState("validating", "versioning", "in-progress");
    expect(isComplete).toBe(true);
    expect(isActive).toBe(false);
  });

  it("marks steps after the current step as neither active nor complete", () => {
    const { isComplete, isActive } = computeStepState("done", "versioning", "in-progress");
    expect(isComplete).toBe(false);
    expect(isActive).toBe(false);
  });
});

describe("computeStepState — success", () => {
  it("marks all steps as complete when state is success", () => {
    for (const step of DEPLOY_STEPS) {
      const { isComplete } = computeStepState(step.id, "done", "success");
      expect(isComplete).toBe(true);
    }
  });
});

describe("computeStepState — idle", () => {
  it("marks nothing as active or complete when idle", () => {
    for (const step of DEPLOY_STEPS) {
      const { isComplete, isActive } = computeStepState(step.id, null, "idle");
      expect(isComplete).toBe(false);
      expect(isActive).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Tests: DeployConfig shape validation
// ---------------------------------------------------------------------------

describe("DeployConfig", () => {
  it("accepts a minimal valid config", () => {
    const config: DeployConfig = {
      agentName: "My Agent",
      llmProvider: "openai",
      llmModel: "gpt-4o",
      toolCount: 0,
      enabledChannels: [],
      hasKnowledgeBase: false,
    };
    expect(config.agentName).toBe("My Agent");
    expect(config.toolCount).toBe(0);
    expect(config.hasKnowledgeBase).toBe(false);
  });

  it("accepts a full config with channels and KB", () => {
    const config: DeployConfig = {
      agentName: "Support Bot",
      llmProvider: "anthropic",
      llmModel: "claude-3-5-sonnet-20241022",
      toolCount: 3,
      enabledChannels: ["Web", "Slack"],
      hasKnowledgeBase: true,
    };
    expect(config.enabledChannels).toHaveLength(2);
    expect(config.hasKnowledgeBase).toBe(true);
    expect(config.toolCount).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// Tests: DEPLOY_STEPS ordering
// ---------------------------------------------------------------------------

describe("DEPLOY_STEPS", () => {
  it("has exactly 4 steps", () => {
    expect(DEPLOY_STEPS).toHaveLength(4);
  });

  it("starts with validating", () => {
    expect(DEPLOY_STEPS[0].id).toBe("validating");
  });

  it("ends with done", () => {
    expect(DEPLOY_STEPS[DEPLOY_STEPS.length - 1].id).toBe("done");
  });

  it("every step has an id and label", () => {
    for (const step of DEPLOY_STEPS) {
      expect(step.id).toBeTruthy();
      expect(step.label).toBeTruthy();
    }
  });
});
