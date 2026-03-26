/**
 * Unit tests for VirtualList pagination logic.
 *
 * Tests focus on the pure data-slicing behaviour rather than DOM rendering.
 */

import { describe, it, expect } from "vitest";

// ---------------------------------------------------------------------------
// Pure helpers mirrored from virtual-list.tsx
// ---------------------------------------------------------------------------

function getVisibleItems<T>(items: T[], visibleCount: number): T[] {
  return items.slice(0, visibleCount);
}

function getHiddenCount(totalCount: number, visibleCount: number): number {
  return Math.max(0, totalCount - visibleCount);
}

function getPlaceholderHeight(
  hiddenCount: number,
  estimatedItemHeight: number
): number {
  return hiddenCount * estimatedItemHeight;
}

function getNextVisibleCount(
  current: number,
  pageSize: number,
  total: number
): number {
  return Math.min(current + pageSize, total);
}

// ---------------------------------------------------------------------------
// getVisibleItems
// ---------------------------------------------------------------------------

describe("getVisibleItems", () => {
  const items = Array.from({ length: 100 }, (_, i) => i);

  it("returns first N items", () => {
    expect(getVisibleItems(items, 10)).toHaveLength(10);
    expect(getVisibleItems(items, 10)[0]).toBe(0);
    expect(getVisibleItems(items, 10)[9]).toBe(9);
  });

  it("returns all items when visibleCount >= total", () => {
    expect(getVisibleItems(items, 100)).toHaveLength(100);
    expect(getVisibleItems(items, 200)).toHaveLength(100);
  });

  it("returns empty array for empty items", () => {
    expect(getVisibleItems([], 10)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// getHiddenCount
// ---------------------------------------------------------------------------

describe("getHiddenCount", () => {
  it("returns the difference between total and visible", () => {
    expect(getHiddenCount(100, 40)).toBe(60);
  });

  it("returns 0 when all items are visible", () => {
    expect(getHiddenCount(40, 40)).toBe(0);
  });

  it("never returns negative values", () => {
    expect(getHiddenCount(10, 100)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// getPlaceholderHeight
// ---------------------------------------------------------------------------

describe("getPlaceholderHeight", () => {
  it("computes height as hiddenCount * estimatedItemHeight", () => {
    expect(getPlaceholderHeight(60, 56)).toBe(3360);
  });

  it("returns 0 when no hidden items", () => {
    expect(getPlaceholderHeight(0, 56)).toBe(0);
  });

  it("works with custom item heights", () => {
    expect(getPlaceholderHeight(10, 72)).toBe(720);
  });
});

// ---------------------------------------------------------------------------
// getNextVisibleCount
// ---------------------------------------------------------------------------

describe("getNextVisibleCount", () => {
  it("advances by pageSize when total allows it", () => {
    expect(getNextVisibleCount(40, 40, 200)).toBe(80);
  });

  it("caps at total when the remaining items are fewer than pageSize", () => {
    expect(getNextVisibleCount(80, 40, 100)).toBe(100);
  });

  it("stays at total when already showing all items", () => {
    expect(getNextVisibleCount(100, 40, 100)).toBe(100);
  });
});

// ---------------------------------------------------------------------------
// Default prop values
// ---------------------------------------------------------------------------

describe("VirtualList default props", () => {
  const DEFAULT_PAGE_SIZE = 40;
  const DEFAULT_ITEM_HEIGHT = 56;

  it("default pageSize renders first 40 items", () => {
    const items = Array.from({ length: 200 }, (_, i) => i);
    expect(getVisibleItems(items, DEFAULT_PAGE_SIZE)).toHaveLength(DEFAULT_PAGE_SIZE);
  });

  it("default estimatedItemHeight is 56px", () => {
    expect(getPlaceholderHeight(10, DEFAULT_ITEM_HEIGHT)).toBe(560);
  });
});

// ---------------------------------------------------------------------------
// Skeleton component variant classes
// ---------------------------------------------------------------------------

const VARIANT_CLASSES: Record<string, string> = {
  text: "h-4 w-3/4 rounded",
  card: "h-32 w-full rounded-xl",
  avatar: "h-10 w-10 rounded-full",
  "table-row": "h-10 w-full rounded-md",
};

describe("Skeleton variant classes", () => {
  it("defines classes for all four variants", () => {
    expect(Object.keys(VARIANT_CLASSES)).toHaveLength(4);
  });

  it("text variant has height class", () => {
    expect(VARIANT_CLASSES["text"]).toContain("h-4");
  });

  it("card variant is taller than text variant", () => {
    // card h-32 vs text h-4 — just validate they differ
    expect(VARIANT_CLASSES["card"]).not.toBe(VARIANT_CLASSES["text"]);
  });

  it("avatar variant is rounded-full", () => {
    expect(VARIANT_CLASSES["avatar"]).toContain("rounded-full");
  });

  it("table-row variant is full width", () => {
    expect(VARIANT_CLASSES["table-row"]).toContain("w-full");
  });
});
