import type { MetricSummary } from "@/lib/mock-analytics";

interface MetricCardProps {
  label: string;
  metric: MetricSummary;
  /** Whether a "down" trend is good (e.g. error rate, response time) */
  invertTrend?: boolean;
}

export function MetricCard({ label, metric, invertTrend = false }: MetricCardProps) {
  // Determine display colour: green = good, red = bad
  const isPositive =
    metric.direction === "flat"
      ? null
      : invertTrend
        ? metric.direction === "down"
        : metric.direction === "up";

  const trendColour =
    isPositive === null
      ? "text-muted-foreground"
      : isPositive
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-red-600 dark:text-red-400";

  return (
    <div
      className="rounded-lg border border-border bg-card p-5"
      role="region"
      aria-label={label}
    >
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-bold text-foreground tabular-nums">{metric.formatted}</p>
      <div className={`mt-1 flex items-center gap-1 text-xs font-medium ${trendColour}`}>
        {metric.direction !== "flat" && (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {metric.direction === "up" ? (
              <>
                <path d="m18 15-6-6-6 6" />
              </>
            ) : (
              <>
                <path d="m6 9 6 6 6-6" />
              </>
            )}
          </svg>
        )}
        <span>
          {metric.trend}
          <span className="ml-1 font-normal text-muted-foreground">vs prev period</span>
        </span>
      </div>
    </div>
  );
}
