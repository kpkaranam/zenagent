"use client";

import { useState } from "react";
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
      <Badge className="border-transparent bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200">
        Rolling back
      </Badge>
    );
  }
  return (
    <Badge variant="secondary">Inactive</Badge>
  );
}

// ---------------------------------------------------------------------------
// Rollback confirmation dialog
// ---------------------------------------------------------------------------

function RollbackDialog({
  version,
  onConfirm,
}: {
  version: AgentVersion;
  onConfirm: (versionId: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`Rollback to v${version.version}`}>
          Rollback
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rollback to v{version.version}?</DialogTitle>
          <DialogDescription>
            This will deactivate the current version and activate v{version.version} (
            {formatDate(version.createdAt)}). Users will immediately start talking to the rolled-back
            agent.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm(version.id);
              setOpen(false);
            }}
          >
            Rollback to v{version.version}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
// Component
// ---------------------------------------------------------------------------

export function AgentVersionList({ versions, onActivate, onRollback }: AgentVersionListProps) {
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
    <div className="overflow-hidden rounded-lg border border-border">
      <table className="w-full text-sm" role="grid" aria-label="Agent version history">
        <thead>
          <tr className="border-b border-border bg-muted/50">
            <th scope="col" className="px-4 py-3 text-left font-medium text-muted-foreground">
              Version
            </th>
            <th scope="col" className="px-4 py-3 text-left font-medium text-muted-foreground">
              Change summary
            </th>
            <th scope="col" className="px-4 py-3 text-left font-medium text-muted-foreground">
              Deployed
            </th>
            <th scope="col" className="px-4 py-3 text-left font-medium text-muted-foreground">
              Status
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium text-muted-foreground">
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {versions.map((version) => (
            <tr key={version.id} className="bg-card transition-colors hover:bg-muted/30">
              <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">
                v{version.version}
              </td>
              <td className="max-w-xs px-4 py-3 text-muted-foreground">
                <span className="line-clamp-1">{version.commitMessage ?? "—"}</span>
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                {formatDate(version.createdAt)}
              </td>
              <td className="px-4 py-3">
                <VersionStatusBadge status={version.status} />
              </td>
              <td className="px-4 py-3">
                <div className="flex items-center justify-end gap-2">
                  {version.status !== "active" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onActivate(version.id)}
                        aria-label={`Activate v${version.version}`}
                      >
                        Activate
                      </Button>
                      <RollbackDialog version={version} onConfirm={onRollback} />
                    </>
                  )}
                  {version.status === "active" && (
                    <span className="text-xs text-muted-foreground">Current</span>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
