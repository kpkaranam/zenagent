"use client";

import { useState } from "react";
import type { AgentConfig, LLMProvider } from "@zenagent/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

// ---------------------------------------------------------------------------
// Model options per provider
// ---------------------------------------------------------------------------

const PROVIDER_MODELS: Record<LLMProvider, string[]> = {
  openai: ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo", "gpt-3.5-turbo"],
  anthropic: [
    "claude-3-5-sonnet-20241022",
    "claude-3-5-haiku-20241022",
    "claude-3-opus-20240229",
  ],
  google: ["gemini-1.5-pro", "gemini-1.5-flash", "gemini-2.0-flash"],
};

const PROVIDERS: { value: LLMProvider; label: string }[] = [
  { value: "openai", label: "OpenAI" },
  { value: "anthropic", label: "Anthropic" },
  { value: "google", label: "Google" },
];

const MEMORY_STRATEGIES = [
  { value: "sliding-window", label: "Sliding window" },
  { value: "summary", label: "Summary" },
  { value: "full", label: "Full history" },
] as const;

// ---------------------------------------------------------------------------
// Field components
// ---------------------------------------------------------------------------

function Label({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-sm font-medium text-foreground"
    >
      {children}
    </label>
  );
}

function FieldGroup({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`space-y-1.5 ${className}`}>{children}</div>;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface AgentConfigFormProps {
  initialConfig: AgentConfig;
  onSave: (config: AgentConfig, commitMessage: string) => void;
  isSaving?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function AgentConfigForm({ initialConfig, onSave, isSaving = false }: AgentConfigFormProps) {
  const [name, setName] = useState(initialConfig.name);
  const [description, setDescription] = useState(initialConfig.description ?? "");
  const [systemPrompt, setSystemPrompt] = useState(initialConfig.systemPrompt);
  const [provider, setProvider] = useState<LLMProvider>(initialConfig.llm.provider);
  const [model, setModel] = useState(initialConfig.llm.model);
  const [temperature, setTemperature] = useState(initialConfig.llm.temperature ?? 0.7);
  const [maxTokens, setMaxTokens] = useState(initialConfig.llm.maxTokens ?? 1024);
  const [memoryStrategy, setMemoryStrategy] = useState(
    initialConfig.memory?.strategy ?? "sliding-window"
  );
  const [maxMessages, setMaxMessages] = useState(initialConfig.memory?.maxMessages ?? 20);
  const [commitMessage, setCommitMessage] = useState("");

  // When provider changes, reset model to first available
  function handleProviderChange(newProvider: LLMProvider) {
    setProvider(newProvider);
    setModel(PROVIDER_MODELS[newProvider][0]);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const config: AgentConfig = {
      name: name.trim(),
      description: description.trim() || undefined,
      systemPrompt: systemPrompt.trim(),
      llm: {
        provider,
        model,
        temperature,
        maxTokens,
      },
      memory: {
        strategy: memoryStrategy,
        ...(memoryStrategy === "sliding-window" ? { maxMessages } : {}),
      },
    };
    onSave(config, commitMessage.trim() || "Updated configuration");
  }

  const availableModels = PROVIDER_MODELS[provider] ?? [];

  return (
    <form onSubmit={handleSubmit} className="space-y-6" aria-label="Agent configuration">
      {/* Identity */}
      <section aria-labelledby="identity-heading">
        <h3 id="identity-heading" className="mb-4 text-sm font-semibold text-foreground">
          Identity
        </h3>
        <div className="space-y-4">
          <FieldGroup>
            <Label htmlFor="agent-name">Name</Label>
            <Input
              id="agent-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
              placeholder="My Agent"
            />
          </FieldGroup>
          <FieldGroup>
            <Label htmlFor="agent-description">Description</Label>
            <Textarea
              id="agent-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="A short description visible to users and in the marketplace."
            />
          </FieldGroup>
          <FieldGroup>
            <Label htmlFor="agent-system-prompt">System prompt</Label>
            <Textarea
              id="agent-system-prompt"
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              rows={8}
              required
              placeholder="You are a helpful assistant..."
              className="font-mono text-xs"
            />
            <p className="text-xs text-muted-foreground">
              This prompt is injected at the start of every conversation.
            </p>
          </FieldGroup>
        </div>
      </section>

      {/* LLM */}
      <section aria-labelledby="llm-heading" className="border-t border-border pt-6">
        <h3 id="llm-heading" className="mb-4 text-sm font-semibold text-foreground">
          Language model
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FieldGroup>
            <Label htmlFor="llm-provider">Provider</Label>
            <select
              id="llm-provider"
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value as LLMProvider)}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {PROVIDERS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </FieldGroup>
          <FieldGroup>
            <Label htmlFor="llm-model">Model</Label>
            <select
              id="llm-model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {availableModels.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </FieldGroup>
          <FieldGroup>
            <Label htmlFor="llm-temperature">
              Temperature{" "}
              <span className="font-normal text-muted-foreground">({temperature.toFixed(1)})</span>
            </Label>
            <input
              id="llm-temperature"
              type="range"
              min={0}
              max={2}
              step={0.1}
              value={temperature}
              onChange={(e) => setTemperature(parseFloat(e.target.value))}
              className="h-2 w-full cursor-pointer accent-primary"
              aria-valuemin={0}
              aria-valuemax={2}
              aria-valuenow={temperature}
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>0 — precise</span>
              <span>2 — creative</span>
            </div>
          </FieldGroup>
          <FieldGroup>
            <Label htmlFor="llm-max-tokens">Max tokens</Label>
            <Input
              id="llm-max-tokens"
              type="number"
              min={1}
              max={32000}
              value={maxTokens}
              onChange={(e) => setMaxTokens(parseInt(e.target.value, 10))}
            />
          </FieldGroup>
        </div>
      </section>

      {/* Memory */}
      <section aria-labelledby="memory-heading" className="border-t border-border pt-6">
        <h3 id="memory-heading" className="mb-4 text-sm font-semibold text-foreground">
          Memory
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FieldGroup>
            <Label htmlFor="memory-strategy">Strategy</Label>
            <select
              id="memory-strategy"
              value={memoryStrategy}
              onChange={(e) =>
                setMemoryStrategy(
                  e.target.value as "sliding-window" | "summary" | "full"
                )
              }
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {MEMORY_STRATEGIES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </FieldGroup>
          {memoryStrategy === "sliding-window" && (
            <FieldGroup>
              <Label htmlFor="memory-max-messages">Max messages</Label>
              <Input
                id="memory-max-messages"
                type="number"
                min={1}
                max={200}
                value={maxMessages}
                onChange={(e) => setMaxMessages(parseInt(e.target.value, 10))}
              />
            </FieldGroup>
          )}
        </div>
      </section>

      {/* Save */}
      <div className="flex flex-col gap-3 border-t border-border pt-6 sm:flex-row sm:items-end">
        <FieldGroup className="flex-1">
          <Label htmlFor="commit-message">
            Change summary{" "}
            <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="commit-message"
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            placeholder="Describe what you changed..."
            maxLength={200}
          />
        </FieldGroup>
        <Button type="submit" disabled={isSaving} className="shrink-0">
          {isSaving ? "Saving..." : "Save and create version"}
        </Button>
      </div>
    </form>
  );
}
