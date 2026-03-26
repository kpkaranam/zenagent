"use client";

/**
 * Marketplace Browse page.
 *
 * Displays a searchable, filterable, sortable grid of agent templates.
 * Client component so search/filter state is managed locally.
 */

import { useState, useMemo } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  MOCK_MARKETPLACE_TEMPLATES,
  getCategoryLabel,
  getTemplateCounts,
} from "@/lib/mock-marketplace";
import type { MarketplaceTemplate } from "@zenagent/shared";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CATEGORY_OPTIONS = [
  { value: "all", label: "All" },
  { value: "customer-support", label: "Customer Support" },
  { value: "sales", label: "Sales" },
  { value: "hr", label: "HR" },
  { value: "operations", label: "Operations" },
  { value: "marketing", label: "Marketing" },
  { value: "engineering", label: "Engineering" },
  { value: "custom", label: "Custom" },
];

const SORT_OPTIONS = [
  { value: "popular", label: "Most Popular" },
  { value: "newest", label: "Newest" },
  { value: "rated", label: "Highest Rated" },
];

const PAGE_SIZE = 12;

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function StarRating({ rating, count }: { rating?: number; count?: number }) {
  if (!rating) return <span className="text-xs text-muted-foreground">No ratings yet</span>;
  const full = Math.floor(rating);
  const half = rating - full >= 0.5;
  return (
    <span className="flex items-center gap-1" aria-label={`${rating.toFixed(1)} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => {
        const filled = i < full;
        const isHalf = !filled && i === full && half;
        return (
          <svg
            key={i}
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill={filled || isHalf ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="2"
            className={filled || isHalf ? "text-amber-400" : "text-muted-foreground/40"}
            aria-hidden="true"
          >
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
        );
      })}
      <span className="text-xs text-muted-foreground">
        {rating.toFixed(1)}{count !== undefined ? ` (${count.toLocaleString()})` : ""}
      </span>
    </span>
  );
}

function TemplateCard({ template }: { template: MarketplaceTemplate }) {
  const visibleTags = template.tags.slice(0, 3);
  const extraTags = template.tags.length - visibleTags.length;

  return (
    <article className="flex flex-col rounded-lg border border-border bg-card transition-shadow hover:shadow-md">
      <div className="flex-1 p-5">
        {/* Header */}
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate font-semibold text-foreground leading-tight">
              {template.name}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              by {template.authorId.replace("usr_ext_", "Author ")}
            </p>
          </div>
          <Badge
            variant="secondary"
            className="shrink-0 capitalize text-xs"
          >
            {getCategoryLabel(template.category)}
          </Badge>
        </div>

        {/* Description */}
        <p className="mb-3 line-clamp-2 text-sm text-muted-foreground leading-relaxed">
          {template.description}
        </p>

        {/* Tags */}
        <div className="mb-4 flex flex-wrap gap-1.5" aria-label="Template tags">
          {visibleTags.map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground"
            >
              {tag}
            </span>
          ))}
          {extraTags > 0 && (
            <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              +{extraTags} more
            </span>
          )}
        </div>

        {/* Rating */}
        <div className="mb-2">
          <StarRating rating={template.rating} count={template.installCount} />
        </div>

        {/* Install count */}
        <p className="text-xs text-muted-foreground">
          {template.installCount.toLocaleString()} installs
        </p>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
        <Link
          href={`/marketplace/${template.id}`}
          className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          View details
        </Link>
        <Button size="sm" asChild>
          <Link href={`/marketplace/${template.id}?action=install`}>
            Install
          </Link>
        </Button>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Main page component
// ---------------------------------------------------------------------------

export default function MarketplacePage() {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [sortBy, setSortBy] = useState("popular");
  const [page, setPage] = useState(1);

  const counts = useMemo(() => getTemplateCounts(), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MOCK_MARKETPLACE_TEMPLATES.filter((t) => {
      const matchesCategory = activeCategory === "all" || t.category === activeCategory;
      const matchesQuery =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q));
      return matchesCategory && matchesQuery;
    });
  }, [query, activeCategory]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (sortBy === "popular") return b.installCount - a.installCount;
      if (sortBy === "rated") return (b.rating ?? 0) - (a.rating ?? 0);
      // newest
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [filtered, sortBy]);

  const totalPages = Math.ceil(sorted.length / PAGE_SIZE);
  const paginatedTemplates = sorted.slice(0, page * PAGE_SIZE);
  const hasMore = page < totalPages;

  function handleCategoryChange(value: string) {
    setActiveCategory(value);
    setPage(1);
  }

  function handleQueryChange(e: React.ChangeEvent<HTMLInputElement>) {
    setQuery(e.target.value);
    setPage(1);
  }

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div className="rounded-xl border border-border bg-gradient-to-br from-primary/5 to-primary/10 px-8 py-10">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Agent Marketplace
        </h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Discover and install production-ready AI agent templates built by ZenAgent and the community.
          Deploy in minutes, customize for your workflow.
        </p>
        {/* Search */}
        <div className="relative mt-6 max-w-lg">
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
            value={query}
            onChange={handleQueryChange}
            placeholder="Search templates by name, description, or tag..."
            className="h-11 w-full rounded-lg border border-border bg-background pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Search marketplace templates"
          />
        </div>
      </div>

      {/* Category nav + Sort row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <nav
          className="flex flex-wrap gap-2"
          aria-label="Template categories"
        >
          {CATEGORY_OPTIONS.map((cat) => {
            const count = cat.value === "all" ? counts.all : (counts[cat.value] ?? 0);
            const isActive = activeCategory === cat.value;
            return (
              <button
                key={cat.value}
                type="button"
                onClick={() => handleCategoryChange(cat.value)}
                aria-pressed={isActive}
                className={[
                  "flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-background text-foreground hover:bg-muted",
                ].join(" ")}
              >
                {cat.label}
                <span
                  className={[
                    "rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none",
                    isActive ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground",
                  ].join(" ")}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Sort */}
        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="sort-select" className="text-xs text-muted-foreground whitespace-nowrap">
            Sort by
          </label>
          <select
            id="sort-select"
            value={sortBy}
            onChange={(e) => { setSortBy(e.target.value); setPage(1); }}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Results count */}
      <p className="text-sm text-muted-foreground" aria-live="polite" aria-atomic="true">
        {sorted.length === 0
          ? "No templates found."
          : `Showing ${paginatedTemplates.length} of ${sorted.length} template${sorted.length !== 1 ? "s" : ""}`}
      </p>

      {/* Template grid */}
      {sorted.length === 0 ? (
        <div
          className="flex min-h-64 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card p-12 text-center"
          role="status"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="mb-3 text-muted-foreground/40"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <p className="font-medium text-foreground">No templates found</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Try adjusting your search or browsing a different category.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => { setQuery(""); setActiveCategory("all"); }}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <div
          className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
          aria-label="Template grid"
        >
          {paginatedTemplates.map((template) => (
            <TemplateCard key={template.id} template={template} />
          ))}
        </div>
      )}

      {/* Load more */}
      {hasMore && (
        <div className="flex justify-center pt-2">
          <Button
            variant="outline"
            onClick={() => setPage((p) => p + 1)}
            aria-label="Load more templates"
          >
            Load more templates ({sorted.length - paginatedTemplates.length} remaining)
          </Button>
        </div>
      )}
    </div>
  );
}
