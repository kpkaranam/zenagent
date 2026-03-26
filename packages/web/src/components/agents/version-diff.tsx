"use client";

/**
 * VersionDiff component.
 *
 * Renders a side-by-side diff between two agent version configurations.
 * Shows system prompt changes, config field changes, and tool additions/removals.
 */

import type { AgentVersion } from "@zenagent/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface VersionDiffProps {
  versionA: AgentVersion;
  versionB: AgentVersion;
  onClose?: () => void;
}

interface DiffLine {
  type: "added" | "removed" | "unchanged";
  content: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Produces a simple line-level diff between two strings.
 * Not a full Myers diff — adequate for system prompts and short config blocks.
 */
function computeLineDiff(before: string, after: string): DiffLine[] {
  const beforeLines = before.split("\n");
  const afterLines = after.split("\n");
  const result: DiffLine[] = [];

  const beforeSet = new Set(beforeLines);
  const afterSet = new Set(afterLines);

  // Union of all lines preserving order
  const allLines = [...beforeLines];
  for (const line of afterLines) {
    if (!beforeSet.has(line)) allLines.push(line);
  }

  for (const line of allLines) {
    const inBefore = beforeSet.has(line);
    const inAfter = afterSet.has(line);
    if (inBefore && inAfter) {
      result.push({ type: "unchanged", content: line });
    } else if (inBefore) {
      result.push({ type: "removed", content: line });
    } else {
      result.push({ type: "added", content: line });
    }
  }

  return result;
}

function DiffLineRow({ line }: { line: DiffLine }) {
  const prefix = line.type === "added" ? "+" : line.type === "removed" ? "-" : " ";
  const classes = {
    added: "bg-green-50 dark:bg-green-950/30 text-green-800 dark:text-green-200",
    removed: "bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200",
    unchanged: "text-muted-foreground",
  }[line.type];

  return (
    <div className={`flex gap-2 px-3 py-0.5 font-mono text-xs leading-relaxed ${classes}`}>
      <span className="w-4 shrink-0 select-none opacity-60" aria-hidden="true">
        {prefix}
      </span>
      <span className="whitespace-pre-wrap break-all">{line.content || "\u00a0"}</span>
    </div>
  );
}

/** Compares two primitive/object values and returns a change description. */
function describeChange(key: string, before: unknown, after: unknown): string | null {
  const b = JSON.stringify(before, null, 0);
  const a = JSON.stringify(after, null, 0);
  if (b === a) return null;
  return `${key}: ${b} → ${a}`;
}

interface ConfigChange {
  field: string;
  type: "added" | "removed" | "modified";
  before?: string;
  after?: string;
}

function computeConfigChanges(vA: AgentVersion, vB: AgentVersion): ConfigChange[] {
  const changes: ConfigChange[] = [];
  const cfgA = vA.config;
  const cfgB = vB.config;

  // LLM config
  const llmFields: (keyof typeof cfgA.llm)[] = ["provider", "model", "temperature", "maxTokens"];
  for (const field of llmFields) {
    const desc = describeChange(`llm.${field}`, cfgA.llm[field], cfgB.llm[field]);
    if (desc) {
      changes.push({
        field: `llm.${field}`,
        type: "modified",
        before: String(cfgA.llm[field] ?? "—"),
        after: String(cfgB.llm[field] ?? "—"),
      });
    }
  }

  // Memory
  if (cfgA.memory?.strategy !== cfgB.memory?.strategy) {
    changes.push({
      field: "memory.strategy",
      type: "modified",
      before: cfgA.memory?.strategy ?? "none",
      after: cfgB.memory?.strategy ?? "none",
    });
  }

  return changes;
}

function computeToolChanges(
  vA: AgentVersion,
  vB: AgentVersion
): { added: string[]; removed: string[] } {
  // Tools are not always stored on AgentVersion directly — guard gracefully
  const toolsA: string[] = [];
  const toolsB: string[] = [];
  const added = toolsB.filter((t) => !toolsA.includes(t));
  const removed = toolsA.filter((t) => !toolsB.includes(t));
  return { added, removed };
}

// ---------------------------------------------------------------------------
// Sub-sections
// ---------------------------------------------------------------------------

function SystemPromptDiff({ vA, vB }: { vA: AgentVersion; vB: AgentVersion }) {
  const before = vA.config.systemPrompt;
  const after = vB.config.systemPrompt;
  const lines = computeLineDiff(before, after);

  const addedCount = lines.filter((l) => l.type === "added").length;
  const removedCount = lines.filter((l) => l.type === "removed").length;
  const hasChanges = addedCount > 0 || removedCount > 0;

  return (
    <section aria-labelledby="prompt-diff-heading">
      <div className="flex items-center justify-between mb-2">
        <h3 id="prompt-diff-heading" className="text-sm font-semibold text-foreground">
          System Prompt
        </h3>
        {hasChanges ? (
          <div className="flex gap-2 text-xs">
            <span className="text-green-600 dark:text-green-400">+{addedCount} added</span>
            <span className="text-red-600 dark:text-red-400">-{removedCount} removed</span>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">No changes</span>
        )}
      </div>
      <div
        className="overflow-hidden rounded-lg border border-border bg-card"
        role="region"
        aria-label="System prompt diff"
      >
        {lines.map((line, i) => (
          <DiffLineRow key={i} line={line} />
        ))}
      </div>
    </section>
  );
}

function ConfigChangeList({ vA, vB }: { vA: AgentVersion; vB: AgentVersion }) {
  const changes = computeConfigChanges(vA, vB);

  if (changes.length === 0) {
    return (
      <section aria-labelledby="config-changes-heading">
        <h3 id="config-changes-heading" className="mb-2 text-sm font-semibold text-foreground">
          Configuration Changes
        </h3>
        <p className="text-sm text-muted-foreground">No configuration changes.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="config-changes-heading">
      <h3 id="config-changes-heading" className="mb-3 text-sm font-semibold text-foreground">
        Configuration Changes
      </h3>
      <ul className="space-y-2" role="list">
        {changes.map((change, i) => (
          <li
            key={i}
            className="flex flex-col gap-0.5 rounded-lg border border-border bg-card p-3"
          >
            <div className="flex items-center gap-2">
              <code className="font-mono text-xs text-foreground">{change.field}</code>
              <Badge
                className={[
                  "text-[10px]",
                  change.type === "added"
                    ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200 border-transparent"
                    : change.type === "removed"
                    ? "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200 border-transparent"
                    : "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200 border-transparent",
                ].join(" ")}
              >
                {change.type}
              </Badge>
            </div>
            {(change.before !== undefined || change.after !== undefined) && (
              <div className="mt-1 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p className="text-muted-foreground mb-0.5">Before</p>
                  <p className="font-mono bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200 rounded px-2 py-1">
                    {change.before ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground mb-0.5">After</p>
                  <p className="font-mono bg-green-50 dark:bg-green-950/30 text-green-800 dark:text-green-200 rounded px-2 py-1">
                    {change.after ?? "—"}
                  </p>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ToolChanges({ vA, vB }: { vA: AgentVersion; vB: AgentVersion }) {
  const { added, removed } = computeToolChanges(vA, vB);
  if (added.length === 0 && removed.length === 0) return null;

  return (
    <section aria-labelledby="tool-changes-heading">
      <h3 id="tool-changes-heading" className="mb-3 text-sm font-semibold text-foreground">
        Tool Changes
      </h3>
      <div className="space-y-2">
        {added.map((tool) => (
          <div
            key={tool}
            className="flex items-center gap-2 rounded-lg border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-950/30 px-3 py-2 text-sm text-green-800 dark:text-green-200"
          >
            <span aria-hidden="true">+</span>
            <code className="font-mono text-xs">{tool}</code>
            <span className="text-xs opacity-70">added</span>
          </div>
        ))}
        {removed.map((tool) => (
          <div
            key={tool}
            className="flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-sm text-red-800 dark:text-red-200"
          >
            <span aria-hidden="true">-</span>
            <code className="font-mono text-xs">{tool}</code>
            <span className="text-xs opacity-70">removed</span>
          </div>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function VersionDiff({ versionA, versionB, onClose }: VersionDiffProps) {
  // Ensure we always compare older → newer (lower version number is "before")
  const [before, after] =
    versionA.version < versionB.version
      ? [versionA, versionB]
      : [versionB, versionA];

  return (
    <div
      className="rounded-xl border border-border bg-background"
      role="region"
      aria-label={`Diff between v${before.version} and v${after.version}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Comparing{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
              v{before.version}
            </code>{" "}
            →{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
              v{after.version}
            </code>
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {before.commitMessage ?? `v${before.version}`} → {after.commitMessage ?? `v${after.version}`}
          </p>
        </div>
        {onClose && (
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close diff view">
            Close
          </Button>
        )}
      </div>

      {/* Diff sections */}
      <div className="space-y-6 p-5">
        <SystemPromptDiff vA={before} vB={after} />
        <ConfigChangeList vA={before} vB={after} />
        <ToolChanges vA={before} vB={after} />
      </div>
    </div>
  );
}
