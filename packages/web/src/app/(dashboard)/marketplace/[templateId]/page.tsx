import type { Metadata } from "next";

interface TemplateDetailPageProps {
  params: Promise<{ templateId: string }>;
}

export async function generateMetadata({ params }: TemplateDetailPageProps): Promise<Metadata> {
  const { templateId } = await params;
  return {
    title: `Template ${templateId} — ZenAgent Marketplace`,
    description: "View template details and install to your workspace.",
  };
}

/**
 * Marketplace Template Detail page.
 *
 * Shows full template description, capabilities, sample conversation,
 * author info, ratings, and an install button.
 *
 * Data fetched by templateId once TASK-008 API is ready.
 */
export default async function TemplateDetailPage({ params }: TemplateDetailPageProps) {
  const { templateId } = await params;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <ol className="flex items-center gap-2">
          <li>
            <a href="/marketplace" className="hover:text-foreground">
              Marketplace
            </a>
          </li>
          <li aria-hidden="true">/</li>
          <li className="text-foreground" aria-current="page">
            Template
          </li>
        </ol>
      </nav>

      {/* Template header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Template Detail</h1>
          <p className="mt-1 font-mono text-xs text-muted-foreground">ID: {templateId}</p>
        </div>
        <button
          type="button"
          className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Install Template
        </button>
      </div>

      {/* Content placeholder */}
      <div
        className="rounded-lg border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground"
        role="status"
      >
        Template description, capabilities, and sample conversation will appear here.
      </div>
    </div>
  );
}
