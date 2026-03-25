import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Marketplace — ZenAgent",
  description: "Browse and install pre-built AI agent templates.",
};

const CATEGORIES = [
  "All",
  "Customer Support",
  "Sales",
  "HR & Onboarding",
  "Data Analysis",
  "Code Assistant",
  "Content Creation",
];

/**
 * Marketplace Browse page.
 *
 * Displays a searchable, filterable grid of agent templates.
 * Templates will be fetched from the API once TASK-008 is complete.
 */
export default function MarketplacePage() {
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Marketplace</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Discover and install pre-built agent templates.
        </p>
      </div>

      {/* Search bar */}
      <div className="relative">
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
          placeholder="Search templates..."
          className="h-10 w-full rounded-md border border-border bg-background pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Search marketplace templates"
        />
      </div>

      {/* Category navigation */}
      <nav className="flex flex-wrap gap-2" aria-label="Template categories">
        {CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            className={[
              "rounded-full px-4 py-1.5 text-xs font-medium transition-colors",
              category === "All"
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-background text-foreground hover:bg-muted",
            ].join(" ")}
          >
            {category}
          </button>
        ))}
      </nav>

      {/* Template grid placeholder */}
      <div
        className="flex min-h-64 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card p-12 text-center"
        role="status"
        aria-label="Templates loading"
      >
        <p className="text-sm text-muted-foreground">
          Template cards will appear here once the API is connected.
        </p>
      </div>
    </div>
  );
}
