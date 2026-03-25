import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Analytics — ZenAgent",
  description: "Monitor agent performance and conversation metrics.",
};

const METRIC_CARDS = [
  { label: "Total Conversations", value: "—", subtext: "Last 7 days" },
  { label: "Total Messages", value: "—", subtext: "Last 7 days" },
  { label: "Unique Users", value: "—", subtext: "Last 7 days" },
  { label: "Avg Response Time", value: "—", subtext: "Last 7 days" },
  { label: "Error Rate", value: "—", subtext: "Last 7 days" },
];

/**
 * Analytics Dashboard page.
 *
 * Displays metric summary cards, time-series charts, and a link to the
 * conversation explorer. Date range is controlled via URL searchParams
 * (shareable via URL per architecture section 6.2).
 *
 * Charts use Recharts (to be integrated in later task).
 * Data fetched from API once TASK-008 is ready.
 */
export default function AnalyticsPage() {
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Analytics</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Monitor performance across all your agents.
          </p>
        </div>

        {/* Date range picker placeholder */}
        <div className="flex items-center gap-2">
          {["7d", "30d", "90d"].map((range) => (
            <button
              key={range}
              type="button"
              className={[
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                range === "7d"
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-background text-foreground hover:bg-muted",
              ].join(" ")}
            >
              {range}
            </button>
          ))}
        </div>
      </div>

      {/* Metric cards */}
      <div
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
        aria-label="Key metrics"
      >
        {METRIC_CARDS.map((card) => (
          <div
            key={card.label}
            className="rounded-lg border border-border bg-card p-5"
            role="region"
            aria-label={card.label}
          >
            <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
            <p className="mt-2 text-2xl font-bold text-foreground">{card.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{card.subtext}</p>
          </div>
        ))}
      </div>

      {/* Chart placeholder */}
      <div className="rounded-lg border border-border bg-card p-6">
        <h2 className="mb-4 text-base font-semibold text-foreground">Conversations Over Time</h2>
        <div
          className="flex h-48 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground"
          role="img"
          aria-label="Conversations over time chart — loading"
        >
          Chart will appear once Recharts is integrated.
        </div>
      </div>

      {/* Link to conversation explorer */}
      <div className="flex items-center justify-between rounded-lg border border-border bg-card p-5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Conversation Explorer</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Search and review individual conversations.
          </p>
        </div>
        <Link
          href="/analytics/conversations"
          className="text-sm font-medium text-primary hover:underline"
        >
          View all
        </Link>
      </div>
    </div>
  );
}
