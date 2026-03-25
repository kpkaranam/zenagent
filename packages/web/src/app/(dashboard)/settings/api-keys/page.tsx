import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "API Keys — ZenAgent Settings",
  description: "Create and manage API keys for programmatic access to ZenAgent.",
};

/**
 * API Keys settings page.
 *
 * Allows workspace admins to create, view, and revoke API keys used for
 * programmatic access to the ZenAgent API and SDK.
 *
 * Keys are only shown once on creation (never retrieved after); the list
 * shows key prefix + creation date + last used date.
 *
 * Data fetched from API once TASK-008 is complete.
 */
export default function ApiKeysPage() {
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">API Keys</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create and manage API keys for programmatic access.
          </p>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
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
            aria-hidden="true"
          >
            <path d="M5 12h14" />
            <path d="M12 5v14" />
          </svg>
          Create API Key
        </button>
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
          API keys are only displayed once at creation time. Store them securely — you cannot
          retrieve them again.
        </p>
      </div>

      {/* Keys table placeholder */}
      <div className="rounded-lg border border-border bg-card">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-sm font-semibold text-foreground">Active Keys</h2>
        </div>
        <div
          className="flex min-h-40 items-center justify-center p-8 text-sm text-muted-foreground"
          role="status"
        >
          API keys will appear here once the API is connected.
        </div>
      </div>
    </div>
  );
}
