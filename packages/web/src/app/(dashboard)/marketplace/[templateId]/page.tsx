"use client";

/**
 * Marketplace Template Detail page.
 *
 * Shows full template description, capabilities, sample conversations,
 * configuration preview, requirements, ratings, and an install button.
 * Also features a "Similar Templates" sidebar.
 */

import { useState, use } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  MOCK_MARKETPLACE_TEMPLATES,
  MOCK_TEMPLATE_REVIEWS,
  getCategoryLabel,
  getRatingDistribution,
} from "@/lib/mock-marketplace";
import type { MarketplaceTemplate, SampleConversationTurn } from "@zenagent/shared";
import { formatDate } from "@/lib/mock-data";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function StarRating({
  rating,
  size = "sm",
}: {
  rating: number;
  size?: "sm" | "lg";
}) {
  const px = size === "lg" ? 20 : 14;
  const full = Math.floor(rating);
  const half = rating - full >= 0.5;
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`${rating.toFixed(1)} out of 5 stars`}
    >
      {Array.from({ length: 5 }, (_, i) => {
        const filled = i < full;
        const isHalf = !filled && i === full && half;
        return (
          <svg
            key={i}
            xmlns="http://www.w3.org/2000/svg"
            width={px}
            height={px}
            viewBox="0 0 24 24"
            fill={filled || isHalf ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="2"
            className={filled || isHalf ? "text-amber-400" : "text-muted-foreground/30"}
            aria-hidden="true"
          >
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
        );
      })}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Section: Sample Conversations
// ---------------------------------------------------------------------------

function ConversationMessage({ turn }: { turn: SampleConversationTurn }) {
  const isUser = turn.role === "user";
  return (
    <div className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
      {!isUser && (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
          AI
        </div>
      )}
      <div
        className={[
          "max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap",
          isUser
            ? "rounded-tr-sm bg-primary text-primary-foreground"
            : "rounded-tl-sm border border-border bg-card text-foreground",
        ].join(" ")}
        role={isUser ? undefined : "article"}
        aria-label={isUser ? "User message" : "Agent response"}
      >
        {turn.content}
      </div>
      {isUser && (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">
          You
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section: Rating Distribution
// ---------------------------------------------------------------------------

function RatingBar({ star, pct }: { star: number; pct: number }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-10 shrink-0 text-right text-muted-foreground">{star} stars</span>
      <div
        className="relative h-2 flex-1 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${star} star ratings: ${pct}%`}
      >
        <div
          className="absolute left-0 top-0 h-full rounded-full bg-amber-400 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-8 shrink-0 text-muted-foreground">{pct}%</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section: Similar templates sidebar
// ---------------------------------------------------------------------------

function SimilarTemplates({ current }: { current: MarketplaceTemplate }) {
  const similar = MOCK_MARKETPLACE_TEMPLATES.filter(
    (t) => t.category === current.category && t.id !== current.id
  ).slice(0, 4);

  if (similar.length === 0) return null;

  return (
    <section aria-labelledby="similar-heading">
      <h2 id="similar-heading" className="mb-3 text-sm font-semibold text-foreground">
        Similar Templates
      </h2>
      <ul className="space-y-3" role="list">
        {similar.map((t) => (
          <li key={t.id}>
            <Link
              href={`/marketplace/${t.id}`}
              className="group flex flex-col gap-1 rounded-lg border border-border bg-card p-3 transition-colors hover:border-primary/50 hover:bg-muted/50"
            >
              <span className="text-sm font-medium text-foreground group-hover:text-primary line-clamp-1">
                {t.name}
              </span>
              <span className="line-clamp-2 text-xs text-muted-foreground leading-relaxed">
                {t.description}
              </span>
              {t.rating && (
                <div className="mt-1 flex items-center gap-1">
                  <StarRating rating={t.rating} size="sm" />
                  <span className="text-xs text-muted-foreground">{t.rating.toFixed(1)}</span>
                </div>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Install dialog
// ---------------------------------------------------------------------------

function InstallDialog({
  template,
  open,
  onOpenChange,
}: {
  template: MarketplaceTemplate;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [installed, setInstalled] = useState(false);

  function handleInstall() {
    // In production this would call the install API
    setInstalled(true);
    setTimeout(() => {
      onOpenChange(false);
      setInstalled(false);
    }, 1500);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Install &ldquo;{template.name}&rdquo;</DialogTitle>
          <DialogDescription>
            This will create a new agent in your workspace based on this template. You can
            customize it before going live.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border border-border bg-muted/50 p-4 text-sm">
          <p className="font-medium text-foreground">What will be installed:</p>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            <li>Agent configuration with pre-written system prompt</li>
            <li>
              {template.toolDefinitions.length} built-in tool
              {template.toolDefinitions.length !== 1 ? "s" : ""}
            </li>
            {template.requiredIntegrations.length > 0 && (
              <li>
                Requires integration: {template.requiredIntegrations.join(", ")}
              </li>
            )}
          </ul>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleInstall} disabled={installed}>
            {installed ? "Installing..." : "Install to Workspace"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

interface TemplateDetailPageProps {
  params: Promise<{ templateId: string }>;
}

export default function TemplateDetailPage({ params }: TemplateDetailPageProps) {
  const { templateId } = use(params);
  const [installOpen, setInstallOpen] = useState(false);
  const [configExpanded, setConfigExpanded] = useState(false);

  const template = MOCK_MARKETPLACE_TEMPLATES.find((t) => t.id === templateId);
  const reviews = MOCK_TEMPLATE_REVIEWS[templateId] ?? [];
  const ratingDist = getRatingDistribution(reviews);

  if (!template) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center text-center">
        <p className="font-medium text-foreground">Template not found</p>
        <p className="mt-1 text-sm text-muted-foreground">
          This template may have been removed or the ID is invalid.
        </p>
        <Button variant="outline" size="sm" className="mt-4" asChild>
          <Link href="/marketplace">Back to Marketplace</Link>
        </Button>
      </div>
    );
  }

  const avgRating = reviews.length > 0
    ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
    : template.rating;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <ol className="flex items-center gap-2">
          <li>
            <Link href="/marketplace" className="hover:text-foreground transition-colors">
              Marketplace
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li className="text-foreground" aria-current="page">
            {template.name}
          </li>
        </ol>
      </nav>

      {/* Main layout */}
      <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
        {/* Primary content */}
        <main className="min-w-0 flex-1 space-y-8">
          {/* Header */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="capitalize">
                  {getCategoryLabel(template.category)}
                </Badge>
                {template.llmRequirements.toolCallSupport && (
                  <Badge variant="outline" className="text-xs">
                    Tool calling required
                  </Badge>
                )}
              </div>
              <h1 className="text-2xl font-bold text-foreground leading-tight">
                {template.name}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                by {template.authorId.replace("usr_ext_", "Community Author ")}
              </p>
              {avgRating && (
                <div className="mt-2 flex items-center gap-2">
                  <StarRating rating={avgRating} />
                  <span className="text-sm text-muted-foreground">
                    {avgRating.toFixed(1)} &middot; {template.installCount.toLocaleString()} installs
                  </span>
                </div>
              )}
            </div>
            <Button
              size="lg"
              onClick={() => setInstallOpen(true)}
              className="shrink-0"
              aria-label={`Install ${template.name}`}
            >
              Install Template
            </Button>
          </div>

          {/* Tags */}
          <div className="flex flex-wrap gap-1.5" aria-label="Template tags">
            {template.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-border bg-muted px-2.5 py-1 text-xs text-muted-foreground"
              >
                {tag}
              </span>
            ))}
          </div>

          {/* Description */}
          <section aria-labelledby="description-heading">
            <h2 id="description-heading" className="mb-3 text-lg font-semibold text-foreground">
              About this template
            </h2>
            {template.longDescription ? (
              /* Render markdown-ish content as preformatted text with basic styles.
                 In production use a Markdown renderer (e.g. react-markdown). */
              <div className="prose prose-sm max-w-none text-muted-foreground leading-relaxed">
                {template.longDescription.split("\n").map((line, i) => {
                  if (line.startsWith("## ")) {
                    return (
                      <h3 key={i} className="mt-4 mb-1 text-base font-semibold text-foreground">
                        {line.replace("## ", "")}
                      </h3>
                    );
                  }
                  if (line.startsWith("### ")) {
                    return (
                      <h4 key={i} className="mt-3 mb-1 text-sm font-semibold text-foreground">
                        {line.replace("### ", "")}
                      </h4>
                    );
                  }
                  if (line.startsWith("- ")) {
                    return (
                      <p key={i} className="ml-4 before:content-['•'] before:mr-2 text-sm">
                        {line.replace("- ", "")}
                      </p>
                    );
                  }
                  if (line.trim() === "") return <div key={i} className="h-2" />;
                  return (
                    <p key={i} className="text-sm">
                      {line}
                    </p>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground leading-relaxed">{template.description}</p>
            )}
          </section>

          {/* Capabilities */}
          {template.toolDefinitions.length > 0 && (
            <section aria-labelledby="capabilities-heading">
              <h2 id="capabilities-heading" className="mb-3 text-lg font-semibold text-foreground">
                Capabilities
              </h2>
              <ul className="space-y-2" role="list">
                {template.toolDefinitions.map((tool) => (
                  <li key={tool.name} className="flex items-start gap-2 text-sm">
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
                      className="mt-0.5 shrink-0 text-primary"
                      aria-hidden="true"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    <span>
                      <strong className="font-medium text-foreground">{tool.name}</strong>
                      {" — "}
                      <span className="text-muted-foreground">{tool.description}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Sample conversations */}
          {template.sampleConversations.length > 0 && (
            <section aria-labelledby="sample-conversations-heading">
              <h2
                id="sample-conversations-heading"
                className="mb-4 text-lg font-semibold text-foreground"
              >
                Sample Conversations
              </h2>
              <div className="space-y-6">
                {template.sampleConversations.slice(0, 2).map((convo, ci) => (
                  <div
                    key={ci}
                    className="rounded-xl border border-border bg-muted/30 p-5"
                    aria-label={`Sample conversation ${ci + 1}`}
                  >
                    <p className="mb-4 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Example {ci + 1}
                    </p>
                    <div className="space-y-3">
                      {convo.map((turn, ti) => (
                        <ConversationMessage key={ti} turn={turn} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Configuration preview */}
          <section aria-labelledby="config-heading">
            <div className="flex items-center justify-between">
              <h2 id="config-heading" className="text-lg font-semibold text-foreground">
                Configuration Preview
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfigExpanded((v) => !v)}
                aria-expanded={configExpanded}
                aria-controls="config-panel"
              >
                {configExpanded ? "Collapse" : "Expand"}
              </Button>
            </div>
            <div
              id="config-panel"
              className={`mt-3 overflow-hidden rounded-lg border border-border transition-all ${configExpanded ? "" : "max-h-40"}`}
            >
              <div className="bg-muted/50 px-4 py-2 text-xs font-medium text-muted-foreground border-b border-border">
                Agent Config
              </div>
              <div className="space-y-4 p-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                    System Prompt
                  </p>
                  <p className="text-sm text-foreground bg-muted rounded-md px-3 py-2 leading-relaxed">
                    {template.config.systemPrompt}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                      LLM Provider
                    </p>
                    <p className="text-foreground capitalize">{template.config.llm.provider}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                      Model
                    </p>
                    <p className="font-mono text-xs text-foreground">{template.config.llm.model}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                      Temperature
                    </p>
                    <p className="text-foreground">{template.config.llm.temperature ?? "default"}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                      Max Tokens
                    </p>
                    <p className="text-foreground">{template.config.llm.maxTokens?.toLocaleString() ?? "default"}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                      Memory Strategy
                    </p>
                    <p className="text-foreground capitalize">{template.config.memory?.strategy ?? "none"}</p>
                  </div>
                  {template.config.memory?.maxMessages && (
                    <div>
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                        Max Messages
                      </p>
                      <p className="text-foreground">{template.config.memory.maxMessages}</p>
                    </div>
                  )}
                </div>
                {configExpanded && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                      Full JSON
                    </p>
                    <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs text-foreground">
                      {JSON.stringify(template.config, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Requirements */}
          <section aria-labelledby="requirements-heading">
            <h2 id="requirements-heading" className="mb-3 text-lg font-semibold text-foreground">
              Requirements
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-card p-4">
                <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  LLM Provider
                </p>
                <p className="text-sm capitalize text-foreground">
                  {template.llmRequirements.recommendedProvider ?? "Any"}
                  {template.llmRequirements.toolCallSupport && (
                    <span className="ml-2 text-xs text-muted-foreground">(tool calling required)</span>
                  )}
                </p>
                {template.llmRequirements.minContextWindow && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Min context: {(template.llmRequirements.minContextWindow / 1000).toFixed(0)}k tokens
                  </p>
                )}
              </div>
              <div className="rounded-lg border border-border bg-card p-4">
                <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Integrations
                </p>
                {template.requiredIntegrations.length > 0 ? (
                  <ul className="space-y-1" role="list">
                    {template.requiredIntegrations.map((int) => (
                      <li key={int} className="flex items-center gap-1.5 text-sm text-foreground">
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          width="12"
                          height="12"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="text-primary"
                          aria-hidden="true"
                        >
                          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                        </svg>
                        {int}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No external integrations required</p>
                )}
              </div>
            </div>
          </section>

          {/* Ratings and reviews */}
          <section aria-labelledby="reviews-heading">
            <h2 id="reviews-heading" className="mb-4 text-lg font-semibold text-foreground">
              Ratings &amp; Reviews
            </h2>

            {reviews.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-card p-8 text-center">
                <p className="text-sm text-muted-foreground">
                  No reviews yet. Be the first to install and review this template.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Summary */}
                <div className="flex flex-col gap-6 rounded-xl border border-border bg-card p-6 sm:flex-row sm:items-start">
                  {/* Average */}
                  <div className="flex flex-col items-center gap-1 shrink-0 text-center">
                    <span className="text-5xl font-bold text-foreground">
                      {avgRating?.toFixed(1)}
                    </span>
                    {avgRating && <StarRating rating={avgRating} size="lg" />}
                    <span className="text-xs text-muted-foreground">
                      {reviews.length} review{reviews.length !== 1 ? "s" : ""}
                    </span>
                  </div>

                  {/* Bar chart */}
                  <div className="flex-1 space-y-2 min-w-0" aria-label="Rating distribution">
                    {[5, 4, 3, 2, 1].map((star) => (
                      <RatingBar key={star} star={star} pct={ratingDist[star] ?? 0} />
                    ))}
                  </div>
                </div>

                {/* Review list */}
                <ul className="space-y-4" role="list" aria-label="User reviews">
                  {reviews.map((review) => (
                    <li
                      key={review.id}
                      className="rounded-lg border border-border bg-card p-5"
                    >
                      <div className="flex items-start gap-3">
                        {/* Avatar */}
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                          aria-label={`${review.userName}'s avatar`}
                        >
                          {review.userAvatarInitials}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-sm text-foreground">
                              {review.userName}
                            </span>
                            <StarRating rating={review.rating} />
                            <span className="text-xs text-muted-foreground ml-auto">
                              {formatDate(review.createdAt)}
                            </span>
                          </div>
                          {review.review && (
                            <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                              {review.review}
                            </p>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </main>

        {/* Sidebar */}
        <aside className="w-full shrink-0 space-y-6 lg:w-64" aria-label="Template sidebar">
          {/* Install CTA (repeated in sidebar) */}
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="mb-4 text-center">
              {avgRating && <StarRating rating={avgRating} size="lg" />}
              <p className="mt-1 text-xs text-muted-foreground">
                {template.installCount.toLocaleString()} installs
              </p>
            </div>
            <Button
              className="w-full"
              onClick={() => setInstallOpen(true)}
              size="lg"
            >
              Install Template
            </Button>
            {template.publishedAt && (
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Published {formatDate(template.publishedAt)}
              </p>
            )}
          </div>

          <SimilarTemplates current={template} />
        </aside>
      </div>

      {/* Install dialog */}
      <InstallDialog
        template={template}
        open={installOpen}
        onOpenChange={setInstallOpen}
      />
    </div>
  );
}
