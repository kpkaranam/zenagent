import Link from "next/link";
import { DashboardShell } from "@/components/layout/shell";

/**
 * Dashboard route group layout.
 *
 * All routes under (dashboard)/ share this layout, which renders the
 * sidebar navigation and top header via DashboardShell.
 *
 * TASK-010 will add auth guard here:
 *   import { auth } from "@clerk/nextjs/server";
 *   const { userId } = auth();
 *   if (!userId) redirect("/sign-in");
 *
 * Performance:
 * - Prefetch links for the most-visited routes are rendered as hidden
 *   <Link prefetch> elements so Next.js eagerly loads the route chunk.
 * - Page-level Suspense boundaries are defined in individual route
 *   pages; the shell here just ensures the chrome (sidebar + header)
 *   is always available while page content streams in.
 */

/** Routes that should be prefetched on every dashboard page load. */
const PREFETCH_ROUTES = [
  "/agents",
  "/marketplace",
  "/analytics",
  "/settings",
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <DashboardShell>
      {/*
       * Invisible prefetch anchors.
       * Next.js will eagerly fetch these route bundles in the background,
       * making navigation to these pages feel instant.
       */}
      <div aria-hidden="true" className="sr-only" tabIndex={-1}>
        {PREFETCH_ROUTES.map((href) => (
          <Link key={href} href={href} prefetch>
            {href}
          </Link>
        ))}
      </div>

      {children}
    </DashboardShell>
  );
}
