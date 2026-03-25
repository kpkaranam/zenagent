import type { Metadata } from "next";

interface AgentDetailPageProps {
  params: Promise<{ agentId: string }>;
}

export async function generateMetadata({ params }: AgentDetailPageProps): Promise<Metadata> {
  const { agentId } = await params;
  return {
    title: `Agent ${agentId} — ZenAgent`,
    description: "View and configure your AI agent.",
  };
}

/**
 * Agent Detail page.
 *
 * Shows agent configuration, channels, knowledge base, version history,
 * and settings. Will use tabs once the tab components are built.
 *
 * Data will be fetched by agentId once the API client (TASK-008) is ready.
 */
export default async function AgentDetailPage({ params }: AgentDetailPageProps) {
  const { agentId } = await params;

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Agent Detail</h1>
          <p className="mt-1 font-mono text-xs text-muted-foreground">ID: {agentId}</p>
        </div>
        <button
          type="button"
          className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Deploy
        </button>
      </div>

      {/* Tab placeholder */}
      <div className="rounded-lg border border-border bg-card p-6">
        <nav className="flex gap-4 border-b border-border pb-4" aria-label="Agent sections">
          {["Builder", "Code View", "Knowledge Base", "Channels", "Versions", "Settings"].map(
            (tab) => (
              <button
                key={tab}
                type="button"
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {tab}
              </button>
            )
          )}
        </nav>
        <div
          className="flex min-h-48 items-center justify-center text-sm text-muted-foreground"
          role="status"
        >
          Agent builder coming in upcoming tasks.
        </div>
      </div>
    </div>
  );
}
