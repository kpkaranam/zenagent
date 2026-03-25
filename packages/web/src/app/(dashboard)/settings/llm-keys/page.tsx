"use client";

import { useState } from "react";
import type { LLMProvider } from "@zenagent/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { MOCK_LLM_KEYS, type MockLlmProviderKey } from "@/lib/mock-data";

// ---------------------------------------------------------------------------
// Provider metadata
// ---------------------------------------------------------------------------

interface ProviderMeta {
  label: string;
  description: string;
  keyPrefix: string;
  docsUrl: string;
}

const PROVIDER_META: Record<LLMProvider, ProviderMeta> = {
  openai: {
    label: "OpenAI",
    description: "GPT-4o, GPT-4o mini, and more.",
    keyPrefix: "sk-",
    docsUrl: "https://platform.openai.com/api-keys",
  },
  anthropic: {
    label: "Anthropic",
    description: "Claude 3.5 Sonnet, Claude 3 Opus, and more.",
    keyPrefix: "sk-ant-",
    docsUrl: "https://console.anthropic.com/settings/keys",
  },
  google: {
    label: "Google",
    description: "Gemini 1.5 Pro, Gemini 2.0 Flash, and more.",
    keyPrefix: "AIza",
    docsUrl: "https://aistudio.google.com/apikey",
  },
};

const ALL_PROVIDERS: LLMProvider[] = ["openai", "anthropic", "google"];

// ---------------------------------------------------------------------------
// Add key dialog
// ---------------------------------------------------------------------------

function AddKeyDialog({
  provider,
  onAdd,
}: {
  provider: LLMProvider;
  onAdd: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [keyValue, setKeyValue] = useState("");
  const meta = PROVIDER_META[provider];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!keyValue.trim()) return;
    onAdd(keyValue.trim());
    setKeyValue("");
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">Add key</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add {meta.label} API key</DialogTitle>
          <DialogDescription>
            Paste your {meta.label} API key. It will be encrypted at rest and never exposed in the
            UI.{" "}
            <a
              href={meta.docsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              Get your key
            </a>
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor={`llm-key-${provider}`} className="block text-sm font-medium text-foreground">
              API key
            </label>
            <Input
              id={`llm-key-${provider}`}
              type="password"
              value={keyValue}
              onChange={(e) => setKeyValue(e.target.value)}
              required
              placeholder={`${meta.keyPrefix}...`}
              autoComplete="off"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save key</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Delete key dialog
// ---------------------------------------------------------------------------

function DeleteKeyDialog({
  providerLabel,
  onConfirm,
}: {
  providerLabel: string;
  onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          aria-label={`Remove ${providerLabel} key`}
        >
          Remove
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {providerLabel} key?</DialogTitle>
          <DialogDescription>
            Any agents using {providerLabel} will stop working until a new key is added.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm();
              setOpen(false);
            }}
          >
            Remove key
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Provider row
// ---------------------------------------------------------------------------

function ProviderRow({
  provider,
  existingKey,
  onAdd,
  onDelete,
  onSetDefault,
}: {
  provider: LLMProvider;
  existingKey: MockLlmProviderKey | undefined;
  onAdd: (provider: LLMProvider, key: string) => void;
  onDelete: (provider: LLMProvider) => void;
  onSetDefault: (provider: LLMProvider) => void;
}) {
  const meta = PROVIDER_META[provider];
  const isConfigured = !!existingKey;

  return (
    <div className="flex items-center gap-4 px-6 py-4">
      {/* Provider icon placeholder */}
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-xs font-bold text-muted-foreground"
        aria-hidden="true"
      >
        {meta.label.slice(0, 2).toUpperCase()}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="font-medium text-foreground">{meta.label}</span>
          {existingKey?.isDefault && (
            <Badge className="border-transparent bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">
              Default
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {isConfigured ? (
            <code className="font-mono">{existingKey.maskedKey}</code>
          ) : (
            meta.description
          )}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {isConfigured ? (
          <>
            {!existingKey.isDefault && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onSetDefault(provider)}
                aria-label={`Set ${meta.label} as default provider`}
              >
                Set default
              </Button>
            )}
            <DeleteKeyDialog
              providerLabel={meta.label}
              onConfirm={() => onDelete(provider)}
            />
          </>
        ) : (
          <AddKeyDialog provider={provider} onAdd={(key) => onAdd(provider, key)} />
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function LlmKeysPage() {
  const [llmKeys, setLlmKeys] = useState<MockLlmProviderKey[]>(MOCK_LLM_KEYS);

  function handleAdd(provider: LLMProvider, key: string) {
    // Mask the key for display
    const maskedKey = `${key.slice(0, 6)}...${key.slice(-4)}`;
    const isFirst = !llmKeys.some((k) => k.provider === provider);
    const newKey: MockLlmProviderKey = {
      id: `llmkey_${Date.now()}`,
      provider,
      label: PROVIDER_META[provider].label,
      maskedKey,
      isDefault: isFirst && llmKeys.length === 0,
      addedAt: new Date().toISOString(),
    };
    setLlmKeys((prev) => {
      // Replace existing key for same provider
      const filtered = prev.filter((k) => k.provider !== provider);
      return [...filtered, newKey];
    });
  }

  function handleDelete(provider: LLMProvider) {
    setLlmKeys((prev) => {
      const remaining = prev.filter((k) => k.provider !== provider);
      // If deleted key was default, promote first remaining
      if (prev.find((k) => k.provider === provider)?.isDefault && remaining.length > 0) {
        remaining[0] = { ...remaining[0], isDefault: true };
      }
      return remaining;
    });
  }

  function handleSetDefault(provider: LLMProvider) {
    setLlmKeys((prev) =>
      prev.map((k) => ({ ...k, isDefault: k.provider === provider }))
    );
  }

  const configuredCount = llmKeys.length;

  return (
    <div className="max-w-2xl space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">LLM provider keys</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure API keys for the LLM providers your agents use. Keys are encrypted at rest.
        </p>
      </div>

      {/* Info notice */}
      <div
        className="flex gap-3 rounded-md border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200"
        role="note"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="mt-0.5 shrink-0"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M12 16v-4" />
          <path d="M12 8h.01" />
        </svg>
        <p>
          Keys are stored encrypted and are never returned via the API after saving. Usage charges
          are billed directly to your provider account.
        </p>
      </div>

      {/* Providers card */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Configured providers</CardTitle>
          <CardDescription>
            {configuredCount === 0
              ? "No providers configured yet."
              : `${configuredCount} of ${ALL_PROVIDERS.length} providers configured.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <ul role="list" aria-label="LLM providers">
            {ALL_PROVIDERS.map((provider, idx) => {
              const existingKey = llmKeys.find((k) => k.provider === provider);
              return (
                <li
                  key={provider}
                  className={idx < ALL_PROVIDERS.length - 1 ? "border-b border-border" : ""}
                >
                  <ProviderRow
                    provider={provider}
                    existingKey={existingKey}
                    onAdd={handleAdd}
                    onDelete={handleDelete}
                    onSetDefault={handleSetDefault}
                  />
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
