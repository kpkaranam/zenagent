"use client";

/**
 * VirtualList — render only the visible subset of a long list.
 *
 * This is a lightweight, dependency-free implementation that uses the
 * Intersection Observer API to reveal batches of items as the user scrolls.
 * For very large lists (10 000+ items) consider replacing the inner logic
 * with `react-window` or `@tanstack/react-virtual`, but for the expected
 * sizes of the conversation explorer, marketplace browse, and audit logs
 * this approach avoids an additional bundle dependency.
 *
 * Usage:
 * ```tsx
 * <VirtualList
 *   items={conversations}
 *   estimatedItemHeight={72}
 *   renderItem={(item) => <ConversationRow key={item.id} item={item} />}
 *   aria-label="Conversation list"
 * />
 * ```
 */

import * as React from "react";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface VirtualListProps<T> {
  /** The full dataset to render. */
  items: T[];
  /**
   * Approximate height in pixels of a single row.
   * Used to compute the placeholder height that prevents layout shift.
   * @default 56
   */
  estimatedItemHeight?: number;
  /**
   * Number of items to render per "page".
   * More items per page = fewer scroll-triggered renders but larger initial
   * paint. Tune based on item complexity.
   * @default 40
   */
  pageSize?: number;
  /** Render function for each visible item. Must provide a stable key. */
  renderItem: (item: T, index: number) => React.ReactNode;
  /** Optional wrapper className applied to the outer container. */
  className?: string;
  /** Accessible label for the list element. */
  "aria-label"?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function VirtualList<T>({
  items,
  estimatedItemHeight = 56,
  pageSize = 40,
  renderItem,
  className,
  "aria-label": ariaLabel,
}: VirtualListProps<T>) {
  const [visibleCount, setVisibleCount] = React.useState(pageSize);
  const sentinelRef = React.useRef<HTMLDivElement>(null);

  // Reveal the next page of items when the sentinel enters the viewport.
  React.useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && visibleCount < items.length) {
          setVisibleCount((prev) => Math.min(prev + pageSize, items.length));
        }
      },
      { rootMargin: "200px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [visibleCount, items.length, pageSize]);

  // Reset when items array reference changes (e.g. filter applied).
  React.useEffect(() => {
    setVisibleCount(pageSize);
  }, [items, pageSize]);

  const visibleItems = items.slice(0, visibleCount);
  const hiddenCount = items.length - visibleCount;
  const placeholderHeight = hiddenCount * estimatedItemHeight;

  return (
    <div
      role="list"
      aria-label={ariaLabel}
      className={cn("relative", className)}
    >
      {visibleItems.map((item, index) => (
        <div key={index} role="listitem">
          {renderItem(item, index)}
        </div>
      ))}

      {/* Invisible sentinel + bottom placeholder preserve scroll position */}
      {hiddenCount > 0 && (
        <>
          <div
            ref={sentinelRef}
            aria-hidden="true"
            style={{ height: 1 }}
          />
          <div
            aria-hidden="true"
            style={{ height: placeholderHeight }}
          />
        </>
      )}
    </div>
  );
}
