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
 */
export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <DashboardShell>{children}</DashboardShell>;
}
