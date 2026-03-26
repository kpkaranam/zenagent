"use client";

import { useState } from "react";
import Link from "next/link";
import { MetricCard } from "@/components/analytics/metric-card";
import { LineChart } from "@/components/analytics/line-chart";
import { BarChart } from "@/components/analytics/bar-chart";
import { DonutChart } from "@/components/analytics/donut-chart";
import {
  MOCK_OVERVIEW_7D,
  MOCK_OVERVIEW_30D,
  MOCK_OVERVIEW_90D,
  MOCK_DAILY_7D,
  MOCK_DAILY_30D,
  MOCK_DAILY_90D,
  MOCK_TOP_AGENTS_7D,
  MOCK_CHANNEL_BREAKDOWN,
  formatDate,
  type DailyPoint,
  type MetricSummary,
} from "@/lib/mock-analytics";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Range = "7d" | "30d" | "90d";

interface RangeConfig {
  label: string;
  overview: {
    totalConversations: MetricSummary;
    totalMessages: MetricSummary;
    uniqueUsers: MetricSummary;
    avgResponseTimeMs: MetricSummary;
  };
  daily: DailyPoint[];
}

const RANGE_CONFIGS: Record<Range, RangeConfig> = {
  "7d": { label: "Last 7 days", overview: MOCK_OVERVIEW_7D, daily: MOCK_DAILY_7D },
  "30d": { label: "Last 30 days", overview: MOCK_OVERVIEW_30D, daily: MOCK_DAILY_30D },
  "90d": { label: "Last 90 days", overview: MOCK_OVERVIEW_90D, daily: MOCK_DAILY_90D },
};

const RANGES: Range[] = ["7d", "30d", "90d"];

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function AnalyticsPage() {
  const [activeRange, setActiveRange] = useState<Range>("7d");
  const config = RANGE_CONFIGS[activeRange];

  const chartData = config.daily.map((d) => ({
    conversations: { label: formatDate(d.date), value: d.conversations },
    messages: { label: formatDate(d.date), value: d.messages },
    responseTime: { label: formatDate(d.date), value: d.responseTimeMs },
    errorRate: { label: formatDate(d.date), value: d.errorRate },
  }));

  const conversationsData = chartData.map((d) => d.conversations);
  const messagesData = chartData.map((d) => d.messages);
  const responseTimeData = chartData.map((d) => d.responseTime);
  const errorRateData = chartData.map((d) => d.errorRate);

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

        {/* Date range picker */}
        <div className="flex items-center gap-2" role="group" aria-label="Date range">
          {RANGES.map((range) => (
            <button
              key={range}
              type="button"
              onClick={() => setActiveRange(range)}
              aria-pressed={activeRange === range}
              className={[
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                activeRange === range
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
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        aria-label="Key metrics"
      >
        <MetricCard label="Total Conversations" metric={config.overview.totalConversations} />
        <MetricCard label="Total Messages" metric={config.overview.totalMessages} />
        <MetricCard label="Unique Users" metric={config.overview.uniqueUsers} />
        <MetricCard
          label="Avg Response Time"
          metric={config.overview.avgResponseTimeMs}
          invertTrend
        />
      </div>

      {/* Charts — row 1 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-card p-6">
          <h2 className="mb-4 text-sm font-semibold text-foreground">Conversations Over Time</h2>
          <LineChart data={conversationsData} color="#6366f1" area height={180} />
        </section>

        <section className="rounded-lg border border-border bg-card p-6">
          <h2 className="mb-4 text-sm font-semibold text-foreground">Messages per Day</h2>
          <BarChart data={messagesData} color="#22d3ee" height={180} />
        </section>
      </div>

      {/* Charts — row 2 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-card p-6">
          <h2 className="mb-4 text-sm font-semibold text-foreground">Response Time Trend</h2>
          <LineChart
            data={responseTimeData}
            color="#f59e0b"
            area={false}
            height={160}
            unit="ms"
          />
        </section>

        <section className="rounded-lg border border-border bg-card p-6">
          <h2 className="mb-4 text-sm font-semibold text-foreground">Error Rate (%)</h2>
          <LineChart
            data={errorRateData}
            color="#ef4444"
            area
            height={160}
            unit="%"
          />
        </section>
      </div>

      {/* Top agents table + Channel breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Top agents table (takes 2/3 width) */}
        <section className="lg:col-span-2 rounded-lg border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-6 py-4">
            <h2 className="text-sm font-semibold text-foreground">Top Agents</h2>
            <span className="text-xs text-muted-foreground">{config.label}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" aria-label="Top agents performance table">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="px-6 py-3 text-xs font-medium text-muted-foreground">Agent</th>
                  <th className="px-4 py-3 text-xs font-medium text-muted-foreground text-right">
                    Conversations
                  </th>
                  <th className="px-4 py-3 text-xs font-medium text-muted-foreground text-right">
                    Messages
                  </th>
                  <th className="px-4 py-3 text-xs font-medium text-muted-foreground text-right">
                    Success Rate
                  </th>
                  <th className="px-6 py-3 text-xs font-medium text-muted-foreground text-right">
                    Avg Response
                  </th>
                </tr>
              </thead>
              <tbody>
                {MOCK_TOP_AGENTS_7D.map((agent, i) => (
                  <tr
                    key={agent.agentId}
                    className={
                      i < MOCK_TOP_AGENTS_7D.length - 1 ? "border-b border-border" : ""
                    }
                  >
                    <td className="px-6 py-4 font-medium text-foreground">{agent.agentName}</td>
                    <td className="px-4 py-4 text-right tabular-nums text-foreground">
                      {agent.conversations.toLocaleString()}
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums text-foreground">
                      {agent.messages.toLocaleString()}
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">
                      <span
                        className={
                          agent.successRate >= 95
                            ? "text-emerald-600 dark:text-emerald-400"
                            : agent.successRate >= 85
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-red-600 dark:text-red-400"
                        }
                      >
                        {agent.successRate.toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right tabular-nums text-foreground">
                      {(agent.avgResponseTimeMs / 1000).toFixed(2)}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Channel breakdown (takes 1/3 width) */}
        <section className="rounded-lg border border-border bg-card p-6">
          <h2 className="mb-6 text-sm font-semibold text-foreground">Channel Breakdown</h2>
          <DonutChart
            segments={MOCK_CHANNEL_BREAKDOWN.map((c) => ({
              label: c.channel,
              value: c.conversations,
              color: c.color,
            }))}
            size={140}
            thickness={28}
          />
        </section>
      </div>

      {/* Links to sub-pages */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex items-center justify-between rounded-lg border border-border bg-card p-5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Conversation Explorer</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Search and review individual conversations.
            </p>
          </div>
          <Link
            href="/analytics/conversations"
            className="ml-4 shrink-0 text-sm font-medium text-primary hover:underline"
          >
            View all
          </Link>
        </div>
        <div className="flex items-center justify-between rounded-lg border border-border bg-card p-5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Error Tracking</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Investigate agent errors and failures.
            </p>
          </div>
          <Link
            href="/analytics/errors"
            className="ml-4 shrink-0 text-sm font-medium text-primary hover:underline"
          >
            View errors
          </Link>
        </div>
      </div>
    </div>
  );
}
