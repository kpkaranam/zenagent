import * as React from "react";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Skeleton — animated pulse placeholder for loading states
// ---------------------------------------------------------------------------

interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * Preset variant shaping:
   * - "text"      — short inline block mimicking a line of text
   * - "card"      — rectangular block mimicking a card
   * - "avatar"    — small rounded-full circle
   * - "table-row" — full-width short bar mimicking a table row
   */
  variant?: "text" | "card" | "avatar" | "table-row";
}

const VARIANT_CLASSES: Record<NonNullable<SkeletonProps["variant"]>, string> = {
  text: "h-4 w-3/4 rounded",
  card: "h-32 w-full rounded-xl",
  avatar: "h-10 w-10 rounded-full",
  "table-row": "h-10 w-full rounded-md",
};

/**
 * Skeleton
 *
 * Render a shimmering placeholder while content loads.
 *
 * ```tsx
 * // Default usage (plain rectangle — caller controls sizing via className)
 * <Skeleton className="h-6 w-40" />
 *
 * // Named variant
 * <Skeleton variant="card" />
 * <Skeleton variant="avatar" />
 * ```
 */
function Skeleton({ className, variant, ...props }: SkeletonProps) {
  return (
    <div
      role="status"
      aria-label="Loading"
      aria-busy="true"
      className={cn(
        "animate-pulse rounded-md bg-muted",
        variant ? VARIANT_CLASSES[variant] : undefined,
        className
      )}
      {...props}
    />
  );
}

// ---------------------------------------------------------------------------
// Compound helpers for common layouts
// ---------------------------------------------------------------------------

/** A block of multiple text skeleton lines (paragraph placeholder). */
function SkeletonParagraph({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-2" role="status" aria-label="Loading text">
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          className={cn("h-4 rounded", i === lines - 1 ? "w-1/2" : "w-full")}
        />
      ))}
    </div>
  );
}

/** Skeleton matching an agent / marketplace card layout. */
function SkeletonCard() {
  return (
    <div
      className="rounded-xl border border-border bg-card p-6 shadow"
      role="status"
      aria-label="Loading card"
    >
      <div className="mb-4 flex items-start justify-between gap-2">
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <SkeletonParagraph lines={2} />
      <div className="mt-4 flex gap-2">
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
    </div>
  );
}

/** Skeleton for a single table row. */
function SkeletonTableRow({ cols = 4 }: { cols?: number }) {
  return (
    <div
      className="flex items-center gap-4 px-4 py-3"
      role="status"
      aria-label="Loading table row"
    >
      {Array.from({ length: cols }).map((_, i) => (
        <Skeleton
          key={i}
          className={cn("h-4 flex-1 rounded", i === 0 ? "max-w-[8rem]" : undefined)}
        />
      ))}
    </div>
  );
}

export { Skeleton, SkeletonParagraph, SkeletonCard, SkeletonTableRow };
