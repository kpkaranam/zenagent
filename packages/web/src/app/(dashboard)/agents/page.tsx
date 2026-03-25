import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Agents — ZenAgent",
  description: "View and manage all AI agents in your workspace.",
};

/**
 * Agent List page.
 *
 * Displays all agents in the current workspace with status, channels, and
 * conversation metrics. Data will be fetched server-side via the API client
 * once TASK-008 (backend) is complete.
 */
export default function AgentsPage() {
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Agents</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Build, deploy, and manage your AI agents.
          </p>
        </div>
        <Link
          href="/agents/new"
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          New Agent
        </Link>
      </div>

      {/* Empty state placeholder */}
      <div className="flex min-h-64 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card p-12 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-muted">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-muted-foreground"
            aria-hidden="true"
          >
            <path d="M12 8V4H8" />
            <rect width="16" height="12" x="4" y="8" rx="2" />
            <path d="M2 14h2" />
            <path d="M20 14h2" />
            <path d="M15 13v2" />
            <path d="M9 13v2" />
          </svg>
        </div>
        <h2 className="mb-1 text-base font-semibold text-foreground">No agents yet</h2>
        <p className="mb-6 max-w-sm text-sm text-muted-foreground">
          Create your first AI agent to get started. Choose from a template in the Marketplace
          or build from scratch.
        </p>
        <div className="flex gap-3">
          <Link
            href="/agents/new"
            className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Create Agent
          </Link>
          <Link
            href="/marketplace"
            className="inline-flex items-center rounded-md border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
          >
            Browse Templates
          </Link>
        </div>
      </div>
    </div>
  );
}
