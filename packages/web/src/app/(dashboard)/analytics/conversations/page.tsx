import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Conversations — ZenAgent Analytics",
  description: "Explore and search individual agent conversations.",
};

/**
 * Conversation Explorer page.
 *
 * Provides a searchable, filterable list of all conversations across agents.
 * Clicking a conversation opens the full transcript in a side panel.
 *
 * Data fetched from API once TASK-008 is ready.
 * Real-time updates via WebSocket/SSE planned for later tasks.
 */
export default function ConversationsPage() {
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Conversations</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Search and review all agent conversations in your workspace.
        </p>
      </div>

      {/* Search and filters */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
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
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="search"
            placeholder="Search conversations..."
            className="h-10 w-full rounded-md border border-border bg-background pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Search conversations"
          />
        </div>
        <select
          className="h-10 rounded-md border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Filter by agent"
          defaultValue=""
        >
          <option value="">All agents</option>
        </select>
      </div>

      {/* Conversation list placeholder */}
      <div
        className="flex min-h-64 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card p-12 text-center"
        role="status"
        aria-label="Conversations list"
      >
        <p className="text-sm text-muted-foreground">
          Conversation list will appear once the API is connected.
        </p>
      </div>
    </div>
  );
}
