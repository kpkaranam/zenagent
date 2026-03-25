import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Settings — ZenAgent",
  description: "Manage workspace settings, team members, and API keys.",
};

const SETTINGS_SECTIONS = [
  {
    href: "/settings",
    label: "Workspace",
    description: "Name, logo, timezone, and general workspace preferences.",
  },
  {
    href: "/settings/team",
    label: "Team Members",
    description: "Invite and manage team members and their roles.",
  },
  {
    href: "/settings/api-keys",
    label: "API Keys",
    description: "Create and manage API keys for programmatic access.",
  },
];

/**
 * Workspace Settings page.
 *
 * Provides links to all settings sub-sections and displays the workspace
 * configuration form.
 */
export default function SettingsPage() {
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your workspace configuration.
        </p>
      </div>

      {/* Settings navigation cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SETTINGS_SECTIONS.map((section) => (
          <Link
            key={section.href}
            href={section.href}
            className="group flex flex-col gap-2 rounded-lg border border-border bg-card p-5 transition-colors hover:border-primary"
          >
            <p className="font-semibold text-foreground group-hover:text-primary">
              {section.label}
            </p>
            <p className="text-sm text-muted-foreground">{section.description}</p>
          </Link>
        ))}
      </div>

      {/* Workspace settings form placeholder */}
      <div className="rounded-lg border border-border bg-card p-6">
        <h2 className="mb-4 text-base font-semibold text-foreground">Workspace Settings</h2>
        <div
          className="flex min-h-32 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground"
          role="status"
        >
          Workspace settings form — coming in upcoming tasks.
        </div>
      </div>
    </div>
  );
}
