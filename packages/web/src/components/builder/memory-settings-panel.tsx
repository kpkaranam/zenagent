"use client";

import { useState } from "react";
import type { MemoryConfig } from "@zenagent/shared";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ResponseFormat = "text" | "markdown" | "json";

export interface BehaviorSettings {
  maxIterations: number;
  responseFormat: ResponseFormat;
  greetingMessage: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MEMORY_STRATEGIES: {
  value: MemoryConfig["strategy"];
  label: string;
  description: string;
}[] = [
  {
    value: "sliding-window",
    label: "Sliding Window",
    description: "Keep the last N messages. Oldest messages are discarded as the window fills.",
  },
  {
    value: "summary",
    label: "Summary",
    description: "Summarize older messages into a condensed block, preserving context efficiently.",
  },
  {
    value: "full",
    label: "Full History",
    description: "Keep all messages for the entire conversation. May increase token costs significantly.",
  },
];

const RESPONSE_FORMATS: { value: ResponseFormat; label: string; description: string }[] = [
  { value: "text", label: "Plain Text", description: "Simple unformatted text responses." },
  { value: "markdown", label: "Markdown", description: "Rich text with headings, lists, and code blocks." },
  { value: "json", label: "JSON", description: "Structured JSON output for programmatic use." },
];

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface MemorySettingsPanelProps {
  memory: MemoryConfig;
  behavior: BehaviorSettings;
  onMemoryChange: (memory: MemoryConfig) => void;
  onBehaviorChange: (behavior: BehaviorSettings) => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function MemorySettingsPanel({
  memory,
  behavior,
  onMemoryChange,
  onBehaviorChange,
}: MemorySettingsPanelProps) {
  const [showIterationsHelp, setShowIterationsHelp] = useState(false);

  function setStrategy(strategy: MemoryConfig["strategy"]) {
    onMemoryChange({ ...memory, strategy });
  }

  function setMaxMessages(val: number) {
    onMemoryChange({ ...memory, maxMessages: val });
  }

  function setBehaviorField<K extends keyof BehaviorSettings>(key: K, value: BehaviorSettings[K]) {
    onBehaviorChange({ ...behavior, [key]: value });
  }

  return (
    <div className="space-y-8">
      {/* Memory strategy */}
      <section aria-labelledby="memory-strategy-heading">
        <h4
          id="memory-strategy-heading"
          className="mb-1 text-sm font-semibold text-foreground"
        >
          Memory Strategy
        </h4>
        <p className="mb-3 text-xs text-muted-foreground">
          Controls how conversation history is managed between turns.
        </p>

        <div
          role="radiogroup"
          aria-labelledby="memory-strategy-heading"
          className="space-y-2"
        >
          {MEMORY_STRATEGIES.map((s) => (
            <label
              key={s.value}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-lg border-2 p-4 transition-colors",
                memory.strategy === s.value
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/40"
              )}
            >
              <input
                type="radio"
                name="memory-strategy"
                value={s.value}
                checked={memory.strategy === s.value}
                onChange={() => setStrategy(s.value)}
                className="mt-0.5 h-4 w-4 accent-primary"
                aria-label={s.label}
              />
              <div className="flex-1">
                <span className="text-sm font-medium text-foreground">{s.label}</span>
                <p className="mt-0.5 text-xs text-muted-foreground">{s.description}</p>

                {/* Inline config for sliding-window and summary */}
                {memory.strategy === s.value && s.value !== "full" && (
                  <div className="mt-3 flex items-center gap-2">
                    <label
                      htmlFor={`max-messages-${s.value}`}
                      className="text-xs text-muted-foreground"
                    >
                      Max messages:
                    </label>
                    <Input
                      id={`max-messages-${s.value}`}
                      type="number"
                      min={1}
                      max={200}
                      value={memory.maxMessages ?? 20}
                      onChange={(e) => setMaxMessages(parseInt(e.target.value, 10) || 20)}
                      className="h-7 w-20 text-sm"
                      aria-label="Maximum number of messages to retain"
                    />
                  </div>
                )}

                {memory.strategy === s.value && s.value === "full" && (
                  <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                    Full history may increase token costs. Monitor usage carefully.
                  </p>
                )}
              </div>
            </label>
          ))}
        </div>
      </section>

      {/* Behavior settings */}
      <section aria-labelledby="behavior-heading">
        <h4
          id="behavior-heading"
          className="mb-4 text-sm font-semibold text-foreground"
        >
          Behavior Settings
        </h4>

        <div className="space-y-5">
          {/* Max iterations */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <label
                htmlFor="max-iterations"
                className="text-sm font-medium text-foreground"
              >
                Max iterations
              </label>
              <button
                type="button"
                onClick={() => setShowIterationsHelp((v) => !v)}
                aria-expanded={showIterationsHelp}
                aria-label="Help for max iterations"
                className="rounded text-muted-foreground hover:text-foreground"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 16v-4M12 8h.01" />
                </svg>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Input
                id="max-iterations"
                type="number"
                min={1}
                max={50}
                value={behavior.maxIterations}
                onChange={(e) =>
                  setBehaviorField("maxIterations", Math.min(50, Math.max(1, parseInt(e.target.value, 10) || 10)))
                }
                className="h-9 w-24"
                aria-describedby={showIterationsHelp ? "iterations-help" : undefined}
              />
              <span className="text-xs text-muted-foreground">iterations (1–50)</span>
            </div>

            {showIterationsHelp && (
              <p
                id="iterations-help"
                className="rounded-md bg-muted p-2.5 text-xs text-muted-foreground"
                role="note"
              >
                Max iterations limits how many tool-call/reasoning cycles the agent can perform per
                turn. Higher values allow more complex tasks but increase latency and cost. The
                default of 10 suits most use cases.
              </p>
            )}
          </div>

          {/* Response format */}
          <div className="space-y-1.5">
            <label
              htmlFor="response-format"
              className="text-sm font-medium text-foreground"
            >
              Response format
            </label>
            <select
              id="response-format"
              value={behavior.responseFormat}
              onChange={(e) => setBehaviorField("responseFormat", e.target.value as ResponseFormat)}
              className="flex h-9 w-full max-w-xs rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Response format"
            >
              {RESPONSE_FORMATS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              {RESPONSE_FORMATS.find((f) => f.value === behavior.responseFormat)?.description}
            </p>
          </div>

          {/* Greeting message */}
          <div className="space-y-1.5">
            <label
              htmlFor="greeting-message"
              className="text-sm font-medium text-foreground"
            >
              Greeting message{" "}
              <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <Input
              id="greeting-message"
              value={behavior.greetingMessage}
              onChange={(e) => setBehaviorField("greetingMessage", e.target.value)}
              placeholder="Hello! How can I help you today?"
              maxLength={500}
              aria-label="First message shown to users when they open a chat"
            />
            <p className="text-xs text-muted-foreground">
              This message is shown to users the first time they open a chat with this agent.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
