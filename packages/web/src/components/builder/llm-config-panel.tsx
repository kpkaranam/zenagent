"use client";

import { useState } from "react";
import type { LLMConfig, LLMProvider } from "@zenagent/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Model catalogue
// ---------------------------------------------------------------------------

interface ModelInfo {
  id: string;
  label: string;
  contextWindow: number;
  /** Estimated cost per 1 000 input tokens in USD. */
  costPer1kInput: number;
  /** Estimated cost per 1 000 output tokens in USD. */
  costPer1kOutput: number;
  /** Recommended max token range. */
  recommendedMax: [number, number];
}

const MODELS: Record<LLMProvider, ModelInfo[]> = {
  openai: [
    { id: "gpt-4o", label: "GPT-4o", contextWindow: 128000, costPer1kInput: 0.005, costPer1kOutput: 0.015, recommendedMax: [512, 4096] },
    { id: "gpt-4o-mini", label: "GPT-4o Mini", contextWindow: 128000, costPer1kInput: 0.00015, costPer1kOutput: 0.0006, recommendedMax: [256, 4096] },
    { id: "gpt-4-turbo", label: "GPT-4 Turbo", contextWindow: 128000, costPer1kInput: 0.01, costPer1kOutput: 0.03, recommendedMax: [512, 4096] },
  ],
  anthropic: [
    { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4", contextWindow: 200000, costPer1kInput: 0.003, costPer1kOutput: 0.015, recommendedMax: [512, 8192] },
    { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5", contextWindow: 200000, costPer1kInput: 0.00025, costPer1kOutput: 0.00125, recommendedMax: [256, 4096] },
  ],
  google: [
    { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash", contextWindow: 1000000, costPer1kInput: 0.00015, costPer1kOutput: 0.0006, recommendedMax: [256, 8192] },
    { id: "gemini-2.0-pro", label: "Gemini 2.0 Pro", contextWindow: 2000000, costPer1kInput: 0.00125, costPer1kOutput: 0.005, recommendedMax: [512, 8192] },
  ],
};

const PROVIDERS: { value: LLMProvider; label: string; description: string }[] = [
  { value: "openai", label: "OpenAI", description: "GPT-4o and GPT-4 family" },
  { value: "anthropic", label: "Anthropic", description: "Claude Sonnet and Haiku" },
  { value: "google", label: "Google", description: "Gemini 2.0 family" },
];

const TEMPERATURE_MARKS = [
  { value: 0, label: "Precise" },
  { value: 0.7, label: "Balanced" },
  { value: 1.5, label: "Creative" },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatCost(dollars: number): string {
  if (dollars < 0.001) return `$${(dollars * 1000).toFixed(3)}m`;
  return `$${dollars.toFixed(4)}`;
}

function getModelInfo(provider: LLMProvider, modelId: string): ModelInfo | undefined {
  return MODELS[provider]?.find((m) => m.id === modelId);
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

interface ProviderCardProps {
  provider: (typeof PROVIDERS)[number];
  selected: boolean;
  onSelect: () => void;
}

function ProviderCard({ provider, selected, onSelect }: ProviderCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex w-full flex-col gap-1 rounded-lg border-2 p-3 text-left transition-colors",
        selected
          ? "border-primary bg-primary/5"
          : "border-border bg-background hover:border-primary/50 hover:bg-muted/30"
      )}
    >
      <span className="text-sm font-semibold text-foreground">{provider.label}</span>
      <span className="text-xs text-muted-foreground">{provider.description}</span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface LlmConfigPanelProps {
  value: LLMConfig;
  onChange: (value: LLMConfig) => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function LlmConfigPanel({ value, onChange }: LlmConfigPanelProps) {
  const [localFallbacks, setLocalFallbacks] = useState<LLMConfig[]>(value.fallback ?? []);

  const selectedModels = MODELS[value.provider] ?? [];
  const currentModel = getModelInfo(value.provider, value.model);
  const temperature = value.temperature ?? 0.7;
  const maxTokens = value.maxTokens ?? 1024;

  function setProvider(provider: LLMProvider) {
    const firstModel = MODELS[provider][0];
    onChange({
      ...value,
      provider,
      model: firstModel.id,
      fallback: localFallbacks,
    });
  }

  function setModel(model: string) {
    onChange({ ...value, model, fallback: localFallbacks });
  }

  function setTemperature(temp: number) {
    onChange({ ...value, temperature: temp, fallback: localFallbacks });
  }

  function setMaxTokens(tokens: number) {
    onChange({ ...value, maxTokens: tokens, fallback: localFallbacks });
  }

  function addFallback() {
    const defaultProvider: LLMProvider = value.provider === "openai" ? "anthropic" : "openai";
    const newFallback: LLMConfig = {
      provider: defaultProvider,
      model: MODELS[defaultProvider][0].id,
      temperature: 0.7,
      maxTokens: 1024,
    };
    const updated = [...localFallbacks, newFallback];
    setLocalFallbacks(updated);
    onChange({ ...value, fallback: updated });
  }

  function updateFallback(index: number, patch: Partial<LLMConfig>) {
    const updated = localFallbacks.map((fb, i) => {
      if (i !== index) return fb;
      const merged = { ...fb, ...patch };
      // If provider changed, reset model
      if (patch.provider && patch.provider !== fb.provider) {
        merged.model = MODELS[patch.provider][0].id;
      }
      return merged;
    });
    setLocalFallbacks(updated);
    onChange({ ...value, fallback: updated });
  }

  function removeFallback(index: number) {
    const updated = localFallbacks.filter((_, i) => i !== index);
    setLocalFallbacks(updated);
    onChange({ ...value, fallback: updated });
  }

  // Move fallback up/down (simple sort)
  function moveFallback(index: number, direction: "up" | "down") {
    const swap = direction === "up" ? index - 1 : index + 1;
    if (swap < 0 || swap >= localFallbacks.length) return;
    const updated = [...localFallbacks];
    [updated[index], updated[swap]] = [updated[swap], updated[index]];
    setLocalFallbacks(updated);
    onChange({ ...value, fallback: updated });
  }

  return (
    <div className="space-y-6">
      {/* Provider selection */}
      <section aria-labelledby="llm-provider-heading">
        <h4
          id="llm-provider-heading"
          className="mb-3 text-sm font-semibold text-foreground"
        >
          Provider
        </h4>
        <div
          role="radiogroup"
          aria-labelledby="llm-provider-heading"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          {PROVIDERS.map((p) => (
            <ProviderCard
              key={p.value}
              provider={p}
              selected={value.provider === p.value}
              onSelect={() => setProvider(p.value)}
            />
          ))}
        </div>
      </section>

      {/* Model selection */}
      <section aria-labelledby="llm-model-heading">
        <h4
          id="llm-model-heading"
          className="mb-3 text-sm font-semibold text-foreground"
        >
          Model
        </h4>
        <select
          id="llm-model"
          value={value.model}
          onChange={(e) => setModel(e.target.value)}
          aria-labelledby="llm-model-heading"
          className="flex h-9 w-full max-w-sm rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {selectedModels.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>

        {/* Model info */}
        {currentModel && (
          <div className="mt-2 flex flex-wrap gap-3">
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
              Context: {(currentModel.contextWindow / 1000).toFixed(0)}k tokens
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
              Input: {formatCost(currentModel.costPer1kInput)} / 1K
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
              Output: {formatCost(currentModel.costPer1kOutput)} / 1K
            </span>
          </div>
        )}
      </section>

      {/* Temperature */}
      <section aria-labelledby="llm-temp-heading">
        <div className="mb-3 flex items-center justify-between">
          <h4 id="llm-temp-heading" className="text-sm font-semibold text-foreground">
            Temperature
          </h4>
          <span className="font-mono text-sm text-muted-foreground">{temperature.toFixed(1)}</span>
        </div>

        <input
          id="llm-temperature"
          type="range"
          min={0}
          max={2}
          step={0.1}
          value={temperature}
          onChange={(e) => setTemperature(parseFloat(e.target.value))}
          className="h-2 w-full cursor-pointer accent-primary"
          aria-labelledby="llm-temp-heading"
          aria-valuemin={0}
          aria-valuemax={2}
          aria-valuenow={temperature}
          aria-label={`Temperature: ${temperature.toFixed(1)}`}
        />

        <div className="mt-1 flex justify-between">
          {TEMPERATURE_MARKS.map((mark) => (
            <button
              key={mark.value}
              type="button"
              onClick={() => setTemperature(mark.value)}
              className="text-xs text-muted-foreground hover:text-foreground"
              title={`Set to ${mark.value} (${mark.label})`}
            >
              <span className="block text-center">{mark.value}</span>
              <span className="block text-center">{mark.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Max tokens */}
      <section aria-labelledby="llm-tokens-heading">
        <h4
          id="llm-tokens-heading"
          className="mb-3 text-sm font-semibold text-foreground"
        >
          Max tokens
        </h4>
        <div className="flex max-w-xs items-center gap-3">
          <Input
            id="llm-max-tokens"
            type="number"
            min={1}
            max={currentModel?.contextWindow ?? 32000}
            value={maxTokens}
            onChange={(e) => setMaxTokens(parseInt(e.target.value, 10) || 1024)}
            aria-labelledby="llm-tokens-heading"
          />
        </div>
        {currentModel && (
          <p className="mt-1.5 text-xs text-muted-foreground">
            Recommended range for {currentModel.label}: {currentModel.recommendedMax[0].toLocaleString()} –{" "}
            {currentModel.recommendedMax[1].toLocaleString()} tokens
          </p>
        )}
      </section>

      {/* Fallback chain */}
      <section aria-labelledby="llm-fallback-heading">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h4 id="llm-fallback-heading" className="text-sm font-semibold text-foreground">
              Fallback chain
            </h4>
            <p className="text-xs text-muted-foreground">
              Providers tried in order if the primary fails.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={addFallback}>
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
              className="mr-1.5"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add fallback
          </Button>
        </div>

        {localFallbacks.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border py-4 text-center text-sm text-muted-foreground">
            No fallbacks configured.
          </p>
        ) : (
          <ul className="space-y-2" role="list" aria-label="Fallback providers">
            {localFallbacks.map((fb, i) => {
              const fbModels = MODELS[fb.provider] ?? [];
              return (
                <li
                  key={i}
                  className="flex items-center gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2"
                >
                  {/* Drag handle (visual only — keyboard reorder via buttons) */}
                  <span
                    className="cursor-grab text-muted-foreground"
                    aria-hidden="true"
                    title="Drag to reorder"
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
                    >
                      <circle cx="9" cy="5" r="1" fill="currentColor" />
                      <circle cx="9" cy="12" r="1" fill="currentColor" />
                      <circle cx="9" cy="19" r="1" fill="currentColor" />
                      <circle cx="15" cy="5" r="1" fill="currentColor" />
                      <circle cx="15" cy="12" r="1" fill="currentColor" />
                      <circle cx="15" cy="19" r="1" fill="currentColor" />
                    </svg>
                  </span>

                  <span className="w-5 shrink-0 text-center text-xs font-medium text-muted-foreground">
                    {i + 1}
                  </span>

                  {/* Provider select */}
                  <select
                    value={fb.provider}
                    onChange={(e) => updateFallback(i, { provider: e.target.value as LLMProvider })}
                    aria-label={`Fallback ${i + 1} provider`}
                    className="h-8 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {PROVIDERS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>

                  {/* Model select */}
                  <select
                    value={fb.model}
                    onChange={(e) => updateFallback(i, { model: e.target.value })}
                    aria-label={`Fallback ${i + 1} model`}
                    className="h-8 flex-1 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {fbModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>

                  {/* Reorder buttons */}
                  <button
                    type="button"
                    onClick={() => moveFallback(i, "up")}
                    disabled={i === 0}
                    aria-label={`Move fallback ${i + 1} up`}
                    className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m18 15-6-6-6 6" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => moveFallback(i, "down")}
                    disabled={i === localFallbacks.length - 1}
                    aria-label={`Move fallback ${i + 1} down`}
                    className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>

                  {/* Remove */}
                  <button
                    type="button"
                    onClick={() => removeFallback(i)}
                    aria-label={`Remove fallback ${i + 1}`}
                    className="rounded p-1 text-muted-foreground hover:text-destructive"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Cost indicator */}
      {currentModel && (
        <div
          className="rounded-lg border border-border bg-muted/30 p-3"
          role="status"
          aria-label="Estimated cost for selected model"
        >
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
            Estimated cost per 1K tokens
          </p>
          <div className="flex gap-4 text-sm">
            <span>
              <span className="text-muted-foreground">Input: </span>
              <span className="font-medium text-foreground">
                {formatCost(currentModel.costPer1kInput)}
              </span>
            </span>
            <span>
              <span className="text-muted-foreground">Output: </span>
              <span className="font-medium text-foreground">
                {formatCost(currentModel.costPer1kOutput)}
              </span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
