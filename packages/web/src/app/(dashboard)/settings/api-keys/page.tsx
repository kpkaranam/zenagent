"use client";

import { useState } from "react";
import type { ApiKeyScope } from "@zenagent/shared";
import type { ApiKey } from "@zenagent/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { MOCK_API_KEYS, formatDate } from "@/lib/mock-data";

// ---------------------------------------------------------------------------
// Scope helpers
// ---------------------------------------------------------------------------

const SCOPE_CLASS: Record<ApiKeyScope, string> = {
  readonly: "border-transparent bg-muted text-muted-foreground",
  deploy: "border-transparent bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  admin:
    "border-transparent bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200",
};

const SCOPES: { value: ApiKeyScope; label: string; description: string }[] = [
  { value: "readonly", label: "Read-only", description: "Can read agents and analytics." },
  { value: "deploy", label: "Deploy", description: "Can deploy and manage agents." },
  { value: "admin", label: "Admin", description: "Full API access." },
];

// ---------------------------------------------------------------------------
// Revoke confirmation dialog
// ---------------------------------------------------------------------------

function RevokeDialog({
  apiKey,
  onConfirm,
}: {
  apiKey: ApiKey;
  onConfirm: (keyId: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          aria-label={`Revoke API key ${apiKey.name}`}
        >
          Revoke
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Revoke &ldquo;{apiKey.name}&rdquo;?</DialogTitle>
          <DialogDescription>
            This will immediately invalidate the key. Any integrations using it will stop working.
            This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm(apiKey.id);
              setOpen(false);
            }}
          >
            Revoke key
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Create key dialog
// ---------------------------------------------------------------------------

interface NewKeyResult {
  apiKey: ApiKey;
  fullKey: string;
}

function CreateKeyDialog({ onCreate }: { onCreate: (result: NewKeyResult) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<ApiKeyScope>("readonly");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    const prefix = scope === "admin" ? "za_admin_" : scope === "deploy" ? "za_live_" : "za_ro_";
    const randomSuffix = Math.random().toString(36).slice(2, 10);
    const fullKey = `${prefix}${randomSuffix}${"x".repeat(24)}`;

    const newKey: ApiKey = {
      id: `key_${Date.now()}`,
      workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
      createdBy: "usr_01",
      name: name.trim(),
      keyPrefix: prefix,
      scope,
      createdAt: new Date().toISOString(),
    };

    onCreate({ apiKey: newKey, fullKey });
    setName("");
    setScope("readonly");
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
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
            aria-hidden="true"
          >
            <path d="M5 12h14" />
            <path d="M12 5v14" />
          </svg>
          Create API key
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create API key</DialogTitle>
          <DialogDescription>
            Give the key a descriptive name and select the minimum required scope.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="key-name" className="block text-sm font-medium text-foreground">
              Key name
            </label>
            <Input
              id="key-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={80}
              placeholder="e.g. CI Pipeline"
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">Scope</p>
            {SCOPES.map((s) => (
              <label
                key={s.value}
                className={[
                  "flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors",
                  scope === s.value
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/50",
                ].join(" ")}
              >
                <input
                  type="radio"
                  name="scope"
                  value={s.value}
                  checked={scope === s.value}
                  onChange={() => setScope(s.value)}
                  className="mt-0.5"
                />
                <div>
                  <p className="text-sm font-medium text-foreground">{s.label}</p>
                  <p className="text-xs text-muted-foreground">{s.description}</p>
                </div>
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create key</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// New key reveal dialog
// ---------------------------------------------------------------------------

function NewKeyRevealDialog({
  result,
  onClose,
}: {
  result: NewKeyResult | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!result) return null;

  function handleCopy() {
    navigator.clipboard.writeText(result!.fullKey).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <Dialog open={!!result} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Your new API key</DialogTitle>
          <DialogDescription>
            Copy and store this key securely. You will not be able to see it again.
          </DialogDescription>
        </DialogHeader>
        <div
          className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-800 dark:bg-amber-950"
          role="alert"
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
            className="shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          >
            <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
            <path d="M12 9v4" />
            <path d="M12 17h.01" />
          </svg>
          <p className="text-xs text-amber-800 dark:text-amber-200">
            Shown once. Store it somewhere secure.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-md bg-muted px-3 py-2">
          <code className="flex-1 overflow-x-auto font-mono text-xs text-foreground">
            {result.fullKey}
          </code>
          <Button size="sm" variant="outline" onClick={handleCopy} aria-label="Copy API key">
            {copied ? (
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
                <path d="M20 6 9 17l-5-5" />
              </svg>
            ) : (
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
                <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
                <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
              </svg>
            )}
          </Button>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function ApiKeysPage() {
  const [keys, setKeys] = useState<ApiKey[]>(MOCK_API_KEYS);
  const [newKeyResult, setNewKeyResult] = useState<NewKeyResult | null>(null);

  function handleCreate(result: NewKeyResult) {
    setKeys((prev) => [result.apiKey, ...prev]);
    setNewKeyResult(result);
  }

  function handleRevoke(keyId: string) {
    setKeys((prev) => prev.filter((k) => k.id !== keyId));
  }

  return (
    <div className="max-w-3xl space-y-6">
      {/* Page header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">API keys</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create and manage API keys for programmatic access.
          </p>
        </div>
        <CreateKeyDialog onCreate={handleCreate} />
      </div>

      {/* Security notice */}
      <div
        className="flex gap-3 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
        role="alert"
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
          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
          <path d="M12 9v4" />
          <path d="M12 17h.01" />
        </svg>
        <p>
          API keys are shown once at creation time. Store them securely — you cannot retrieve
          them again.
        </p>
      </div>

      {/* Keys table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Active keys</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {keys.length === 0 ? (
            <div className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">
              No API keys yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label="API keys">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th scope="col" className="px-4 py-3 text-left font-medium text-muted-foreground">
                      Name
                    </th>
                    <th scope="col" className="px-4 py-3 text-left font-medium text-muted-foreground">
                      Key prefix
                    </th>
                    <th scope="col" className="px-4 py-3 text-left font-medium text-muted-foreground">
                      Scope
                    </th>
                    <th scope="col" className="px-4 py-3 text-left font-medium text-muted-foreground">
                      Last used
                    </th>
                    <th scope="col" className="px-4 py-3 text-left font-medium text-muted-foreground">
                      Created
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium text-muted-foreground">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {keys.map((key) => (
                    <tr key={key.id} className="bg-card transition-colors hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium text-foreground">{key.name}</td>
                      <td className="px-4 py-3">
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                          {key.keyPrefix}...
                        </code>
                      </td>
                      <td className="px-4 py-3">
                        <Badge className={SCOPE_CLASS[key.scope]}>
                          {key.scope.charAt(0).toUpperCase() + key.scope.slice(1)}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                        {key.lastUsedAt ? formatDate(key.lastUsedAt) : "Never"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                        {formatDate(key.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <RevokeDialog apiKey={key} onConfirm={handleRevoke} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* New key reveal */}
      <NewKeyRevealDialog result={newKeyResult} onClose={() => setNewKeyResult(null)} />
    </div>
  );
}
