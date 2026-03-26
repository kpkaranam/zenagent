"use client";

/**
 * AgentVersionList — version timeline with diff, filter, and version actions.
 *
 * Features:
 * - Vertical timeline layout (active version highlighted)
 * - Status badges: active (green), inactive (gray), rolling_back (yellow)
 * - Search by commit message, filter by status
 * - "Compare" to show side-by-side VersionDiff
 * - "Activate" with confirmation dialog
 * - "Rollback to this version" with confirmation dialog
 * - "View Config" inline JSON expand
 */

import { useState, useMemo } from "react";
import type { AgentVersion } from "@zenagent/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatDate } from "@/lib/mock-data";
import { VersionDiff } from "./version-diff";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function VersionStatusBadge({ status }: { status: AgentVersion["status"] }) {
  if (status === "active") {
    return (
      <Badge className="border-transparent bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">
        Active
      </Badge>
    );
  }
  if (status === "rolling_back") {
    return (
      <Badge className="border-transparent bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200">
        Rolling back
      </Badge>
    );
  }
  return <Badge variant="secondary">Inactive</Badge>;
}

function getUserInitials(userId: string): string {
  // Derive pseudo-initials from userId for avatar display
  const map: Record<string, string> = {
    usr_01: "AR",
    usr_02: "JC",
    usr_03: "SP",
    usr_04: "ML",
  };
  return map[userId] ?? userId.slice(-2).toUpperCase();
}

function getUserName(userId: string): string {
  const map: Record<string, string> = {
    usr_01: "Alex Rivera",
    usr_02: "Jordan Chen",
    usr_03: "Sam Patel",
    usr_04: "Morgan Lee",
  };
  return map[userId] ?? userId;
}

// ---------------------------------------------------------------------------
// Rollback / Activate confirmation dialog
// ---------------------------------------------------------------------------

function ConfirmDialog({
  triggerLabel,
  title,
  description,
  confirmLabel,
  confirmVariant,
  onConfirm,
  disabled,
}: {
  triggerLabel: string;
  title: string;
  description: string;
  confirmLabel: string;
  confirmVariant?: "destructive" | "default";
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled}>
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant={confirmVariant ?? "default"}
            onClick={() => {
              onConfirm();
              setOpen(false);
            }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Single timeline entry
// ---------------------------------------------------------------------------

interface VersionTimelineItemProps {
  version: AgentVersion;
  isFirst: boolean;
  isLast: boolean;
  isCompareSelected: boolean;
  compareCount: number;
  onActivate: (id: string) => void;
  onRollback: (id: string) => void;
  onToggleCompare: (version: AgentVersion) => void;
}

function VersionTimelineItem({
  version,
  isFirst,
  isLast,
  isCompareSelected,
  compareCount,
  onActivate,
  onRollback,
  onToggleCompare,
}: VersionTimelineItemProps) {
  const [configExpanded, setConfigExpanded] = useState(false);
  const isActive = version.status === "active";

  return (
    <li className="relative flex gap-4">
      {/* Timeline spine */}
      <div className="flex flex-col items-center" aria-hidden="true">
        {/* Top connector */}
        <div className={`w-px flex-none ${isFirst ? "invisible" : "bg-border"}`} style={{ height: 20 }} />
        {/* Node */}
        <div
          className={[
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 font-mono text-xs font-bold z-10",
            isActive
              ? "border-green-500 bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-300"
              : "border-border bg-background text-muted-foreground",
          ].join(" ")}
          aria-label={`Version ${version.version} node`}
        >
          v{version.version}
        </div>
        {/* Bottom connector */}
        <div
          className={`flex-1 w-px ${isLast ? "invisible" : "bg-border"}`}
          style={{ minHeight: 24 }}
        />
      </div>

      {/* Card */}
      <div
        className={[
          "mb-4 flex-1 min-w-0 rounded-xl border p-4 transition-shadow",
          isActive
            ? "border-green-300 dark:border-green-700 bg-green-50/50 dark:bg-green-950/20 shadow-sm"
            : "border-border bg-card",
          isCompareSelected ? "ring-2 ring-primary ring-offset-1" : "",
        ].join(" ")}
        aria-current={isActive ? "true" : undefined}
      >
        {/* Header row */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm font-semibold text-foreground">
                v{version.version}
              </span>
              <VersionStatusBadge status={version.status} />
              {isActive && (
                <Badge className="border-transparent bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200 text-[10px]">
                  Current
                </Badge>
              )}
            </div>
            <p className="mt-1 text-sm text-foreground leading-snug">
              {version.commitMessage ?? <em className="text-muted-foreground">No commit message</em>}
            </p>
          </div>

          {/* Deployed by */}
          <div className="flex items-center gap-2 shrink-0">
            {version.deployedBy && (
              <>
                <div
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground"
                  title={getUserName(version.deployedBy)}
                  aria-label={`Deployed by ${getUserName(version.deployedBy)}`}
                >
                  {getUserInitials(version.deployedBy)}
                </div>
                <div className="text-right">
                  <p className="text-xs text-foreground">{getUserName(version.deployedBy)}</p>
                  <p className="text-xs text-muted-foreground">{formatDate(version.createdAt)}</p>
                </div>
              </>
            )}
            {!version.deployedBy && (
              <p className="text-xs text-muted-foreground">{formatDate(version.createdAt)}</p>
            )}
          </div>
        </div>

        {/* Config expand */}
        {configExpanded && (
          <div className="mt-4 overflow-hidden rounded-lg border border-border">
            <div className="bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground border-b border-border">
              Full Config JSON
            </div>
            <pre className="overflow-x-auto p-3 text-xs text-foreground leading-relaxed">
              {JSON.stringify(version.config, null, 2)}
            </pre>
          </div>
        )}

        {/* Action row */}
        <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label={`Actions for v${version.version}`}>
          {/* View config */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setConfigExpanded((v) => !v)}
            aria-expanded={configExpanded}
            aria-controls={`config-${version.id}`}
          >
            {configExpanded ? "Hide Config" : "View Config"}
          </Button>

          {/* Compare toggle */}
          <Button
            variant={isCompareSelected ? "default" : "outline"}
            size="sm"
            onClick={() => onToggleCompare(version)}
            disabled={!isCompareSelected && compareCount >= 2}
            aria-pressed={isCompareSelected}
            aria-label={isCompareSelected ? "Deselect for comparison" : "Select for comparison"}
          >
            {isCompareSelected ? "Selected" : "Compare"}
          </Button>

          {/* Activate / Rollback — only for inactive versions */}
          {version.status !== "active" && (
            <>
              <ConfirmDialog
                triggerLabel="Activate"
                title={`Activate v${version.version}?`}
                description={`This will make v${version.version} the active version. The current active version will become inactive. Changes take effect immediately.`}
                confirmLabel={`Activate v${version.version}`}
                onConfirm={() => onActivate(version.id)}
              />
              <ConfirmDialog
                triggerLabel="Rollback"
                title={`Rollback to v${version.version}?`}
                description={`This will deactivate the current version and roll back to v${version.version} (${formatDate(version.createdAt)}). Users will immediately start talking to the rolled-back agent.`}
                confirmLabel={`Rollback to v${version.version}`}
                confirmVariant="destructive"
                onConfirm={() => onRollback(version.id)}
              />
            </>
          )}
        </div>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface AgentVersionListProps {
  versions: AgentVersion[];
  onActivate: (versionId: string) => void;
  onRollback: (versionId: string) => void;
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function AgentVersionList({ versions, onActivate, onRollback }: AgentVersionListProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | AgentVersion["status"]>("all");
  const [compareVersions, setCompareVersions] = useState<AgentVersion[]>([]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return versions.filter((v) => {
      const matchesStatus = statusFilter === "all" || v.status === statusFilter;
      const matchesSearch =
        !q || (v.commitMessage ?? "").toLowerCase().includes(q) || `v${v.version}`.includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [versions, searchQuery, statusFilter]);

  function handleToggleCompare(version: AgentVersion) {
    setCompareVersions((prev) => {
      if (prev.some((v) => v.id === version.id)) {
        return prev.filter((v) => v.id !== version.id);
      }
      if (prev.length >= 2) return prev;
      return [...prev, version];
    });
  }

  function clearCompare() {
    setCompareVersions([]);
  }

  if (versions.length === 0) {
    return (
      <div
        className="flex min-h-40 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground"
        role="status"
      >
        No versions yet. Deploy the agent to create the first version.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="relative flex-1 min-w-48">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="14"
            height="14"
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
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by commit message..."
            className="h-9 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Search version history"
          />
        </div>

        {/* Status filter */}
        <div className="flex items-center gap-2">
          <label htmlFor="status-filter" className="text-xs text-muted-foreground whitespace-nowrap">
            Status
          </label>
          <select
            id="status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="h-9 rounded-md border border-border bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="rolling_back">Rolling back</option>
          </select>
        </div>

        {/* Compare hint */}
        {compareVersions.length > 0 && (
          <div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs text-primary">
            {compareVersions.length === 1
              ? "Select one more version to compare"
              : `Comparing v${compareVersions[0].version} and v${compareVersions[1].version}`}
            <Button variant="ghost" size="sm" className="h-5 px-1 text-xs" onClick={clearCompare}>
              Clear
            </Button>
          </div>
        )}
      </div>

      {/* Results empty state */}
      {filtered.length === 0 ? (
        <div
          className="flex min-h-32 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground"
          role="status"
        >
          No versions match your filters.
        </div>
      ) : (
        <ul
          className="space-y-0"
          role="list"
          aria-label={`Agent version history — ${filtered.length} version${filtered.length !== 1 ? "s" : ""}`}
        >
          {filtered.map((version, index) => (
            <VersionTimelineItem
              key={version.id}
              version={version}
              isFirst={index === 0}
              isLast={index === filtered.length - 1}
              isCompareSelected={compareVersions.some((v) => v.id === version.id)}
              compareCount={compareVersions.length}
              onActivate={onActivate}
              onRollback={onRollback}
              onToggleCompare={handleToggleCompare}
            />
          ))}
        </ul>
      )}

      {/* Version diff panel */}
      {compareVersions.length === 2 && (
        <div className="mt-6" aria-live="polite">
          <VersionDiff
            versionA={compareVersions[0]}
            versionB={compareVersions[1]}
            onClose={clearCompare}
          />
        </div>
      )}
    </div>
  );
}
