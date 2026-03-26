"use client";

/**
 * Lazy-load helpers
 *
 * Wraps Next.js `dynamic()` with a consistent Skeleton fallback so every
 * heavy component renders a polished loading state while the JS chunk loads.
 *
 * Usage:
 * ```tsx
 * import { lazyLoad } from "@/components/performance/lazy-load";
 *
 * const VisualBuilder = lazyLoad(() => import("@/components/builder/visual-builder"));
 * const AnalyticsCharts = lazyLoad(() => import("@/components/analytics/charts"), {
 *   fallback: <SkeletonCard />,
 *   ssr: false,
 * });
 * ```
 *
 * Pre-wired lazy exports are at the bottom of this file.
 */

import dynamic from "next/dynamic";
import * as React from "react";
import { Skeleton, SkeletonCard } from "@/components/ui/skeleton";

// ---------------------------------------------------------------------------
// Generic factory
// ---------------------------------------------------------------------------

interface LazyLoadOptions {
  /** Custom loading fallback. Defaults to a full-width skeleton bar. */
  fallback?: React.ReactNode;
  /**
   * Whether to render on the server.
   * Set to false for browser-only components (charts, canvas, etc.).
   * @default false
   */
  ssr?: boolean;
}

/**
 * Creates a lazily-loaded component with a Skeleton fallback.
 *
 * @param importFn  Dynamic import factory, e.g. `() => import('./MyComponent')`
 * @param options   Optional loading fallback and SSR flag
 */
export function lazyLoad<T extends React.ComponentType<React.ComponentProps<T>>>(
  importFn: () => Promise<{ default: T }>,
  options: LazyLoadOptions = {}
): T {
  const { fallback = <DefaultFallback />, ssr = false } = options;

  return dynamic(importFn, {
    loading: () => <>{fallback}</>,
    ssr,
  }) as unknown as T;
}

// ---------------------------------------------------------------------------
// Default fallback
// ---------------------------------------------------------------------------

function DefaultFallback() {
  return (
    <div className="w-full space-y-3 p-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Canvas / chart fallback
// ---------------------------------------------------------------------------

function ChartFallback() {
  return (
    <div
      className="flex h-64 w-full items-center justify-center rounded-xl border border-border bg-card"
      aria-busy="true"
      aria-label="Loading chart"
    >
      <Skeleton className="h-48 w-full rounded-lg" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pre-wired lazy component exports
// ---------------------------------------------------------------------------

/**
 * Lazily loaded Visual Builder.
 * The builder is a heavy canvas component — skip SSR, show a card skeleton.
 */
export const LazyVisualBuilder = lazyLoad(
  () => import("@/components/builder/canvas"),
  {
    fallback: (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    ),
    ssr: false,
  }
);

/**
 * Lazily loaded Analytics charts panel.
 * Recharts and D3 are large — always skip SSR.
 */
export const LazyAnalyticsCharts = lazyLoad(
  () => import("@/components/analytics/charts"),
  {
    fallback: <ChartFallback />,
    ssr: false,
  }
);

/**
 * Lazily loaded Marketplace detail modal.
 * Heavy markdown renderer — skip SSR.
 */
export const LazyMarketplaceDetail = lazyLoad(
  () => import("@/components/analytics/charts"), // placeholder — swap for real path when created
  {
    fallback: <SkeletonCard />,
    ssr: false,
  }
);
