import { Header } from "./header";
import { Sidebar } from "./sidebar";

interface DashboardShellProps {
  children: React.ReactNode;
  workspaceName?: string;
}

/**
 * Dashboard shell — combines the Sidebar and Header with a main content area.
 * Used by the (dashboard) route group layout.
 */
export function DashboardShell({ children, workspaceName }: DashboardShellProps) {
  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Sidebar — fixed on the left */}
      <Sidebar />

      {/* Right side: header + scrollable main content */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header workspaceName={workspaceName} />

        <main
          id="main-content"
          className="flex-1 overflow-y-auto p-6 scrollbar-thin"
          role="main"
          aria-label="Main content"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
