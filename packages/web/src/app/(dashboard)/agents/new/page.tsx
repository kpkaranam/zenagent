import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create Agent — ZenAgent",
  description: "Create a new AI agent for your workspace.",
};

/**
 * Create Agent page.
 *
 * Presents the agent creation wizard (3-step flow: Configure → Add Knowledge
 * → Deploy) or direct-to-builder option per PRD section 8.4.
 *
 * The full wizard will be implemented as part of the visual builder task.
 */
export default function NewAgentPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Create Agent</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Start from a template or build your agent from scratch.
        </p>
      </div>

      {/* Creation options */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Blank agent */}
        <button
          type="button"
          className="group flex flex-col gap-3 rounded-lg border border-border bg-card p-6 text-left transition-colors hover:border-primary hover:bg-card"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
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
          </div>
          <div>
            <p className="font-semibold text-foreground">Blank Agent</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Start from scratch and configure your agent step by step.
            </p>
          </div>
        </button>

        {/* From template */}
        <button
          type="button"
          className="group flex flex-col gap-3 rounded-lg border border-border bg-card p-6 text-left transition-colors hover:border-primary hover:bg-card"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
              <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
            </svg>
          </div>
          <div>
            <p className="font-semibold text-foreground">From Template</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Browse pre-built templates from the Marketplace.
            </p>
          </div>
        </button>
      </div>

      {/* Wizard placeholder */}
      <div
        className="rounded-lg border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground"
        role="status"
      >
        Agent creation wizard — coming in upcoming builder tasks.
      </div>
    </div>
  );
}
