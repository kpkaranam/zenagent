import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { eq, and, ilike, or, sql, desc, asc } from 'drizzle-orm';
import {
  createDb,
  marketplaceTemplates,
  templateRatings,
  agents,
  agentVersions,
} from '@zenagent/db';
import type { Database } from '@zenagent/db';
import type { SubmitTemplateDto, UpdateTemplateDto, ListTemplatesQueryDto } from './marketplace.dto.js';

// ---------------------------------------------------------------------------
// Response shape types
// ---------------------------------------------------------------------------

export interface TemplateRecord {
  id: string;
  authorId: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  tags: string[];
  config: Record<string, unknown>;
  sampleConversations: unknown[][];
  status: string;
  installCount: number;
  rating: number | null;
  ratingCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RatingRecord {
  id: string;
  templateId: string;
  userId: string;
  rating: number;
  review: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    page: number;
    perPage: number;
    total: number;
    totalPages: number;
  };
}

export interface CategoryCount {
  category: string;
  count: number;
}

export interface InstallResult {
  templateId: string;
  agentId: string;
  workspaceId: string;
  installedBy: string;
  installedAt: string;
}

// ---------------------------------------------------------------------------
// Editable statuses (the template can be modified only in these states)
// ---------------------------------------------------------------------------
const EDITABLE_STATUSES = ['draft', 'pending_review', 'rejected'];

/**
 * Marketplace service.
 * Business logic for template submission, browsing, installation, and ratings.
 */
@Injectable()
export class MarketplaceService {
  private readonly logger = new Logger(MarketplaceService.name);
  private readonly db: Database = createDb(process.env.DATABASE_URL!);

  // ─── Slug helpers ──────────────────────────────────────────────────────────

  /**
   * Generate a URL-safe slug from a template name.
   *
   * @param name - Human-readable template name.
   * @returns URL-safe slug string.
   */
  generateSlug(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/[\s]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  /**
   * Ensure a slug is globally unique in the marketplace by appending a numeric
   * suffix when necessary.
   *
   * @param baseSlug - Candidate slug without suffix.
   * @param excludeId - Optional template ID to exclude (for updates).
   * @returns A slug guaranteed to be globally unique.
   */
  private async makeUniqueSlug(baseSlug: string, excludeId?: string): Promise<string> {
    let candidate = baseSlug;
    let attempt = 0;

    while (true) {
      const rows = await this.db
        .select({ id: marketplaceTemplates.id })
        .from(marketplaceTemplates)
        .where(eq(marketplaceTemplates.slug, candidate))
        .limit(1);

      const conflict = rows[0];
      if (!conflict || (excludeId && conflict.id === excludeId)) {
        return candidate;
      }

      attempt++;
      candidate = `${baseSlug}-${attempt}`;
    }
  }

  // ─── Format helpers ─────────────────────────────────────────────────────────

  private formatTemplate(row: typeof marketplaceTemplates.$inferSelect): TemplateRecord {
    return {
      id: row.id,
      authorId: row.authorId,
      name: row.name,
      slug: row.slug,
      description: row.description,
      category: row.category,
      tags: (row.tags as string[]) ?? [],
      config: row.config as Record<string, unknown>,
      sampleConversations: (row.sampleConversations as unknown[][]) ?? [],
      status: row.status,
      installCount: row.installCount,
      rating: row.rating ?? null,
      ratingCount: row.ratingCount,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private formatRating(row: typeof templateRatings.$inferSelect): RatingRecord {
    return {
      id: row.id,
      templateId: row.templateId,
      userId: row.userId,
      rating: row.rating,
      review: row.review ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  // ─── TASK-076: Template submission ─────────────────────────────────────────

  /**
   * Submit a new template for marketplace review.
   * Creates the template with status `pending_review`.
   *
   * @param userId - UUID of the submitting user.
   * @param data - Template submission payload.
   * @returns The created template record.
   */
  async submitTemplate(userId: string, data: SubmitTemplateDto): Promise<TemplateRecord> {
    const baseSlug = this.generateSlug(data.name);
    const slug = await this.makeUniqueSlug(baseSlug);

    const [template] = await this.db
      .insert(marketplaceTemplates)
      .values({
        authorId: userId,
        name: data.name,
        slug,
        description: data.description,
        category: data.category,
        tags: data.tags ?? [],
        config: data.config as Record<string, unknown>,
        sampleConversations: data.sampleConversations ?? [],
        status: 'pending_review',
      })
      .returning();

    this.logger.log(`User ${userId} submitted template "${data.name}" (${template.id})`);

    return this.formatTemplate(template);
  }

  /**
   * Update an existing template.
   * Only the author can update, and only when the template is in an editable
   * state (draft, pending_review, or rejected).
   *
   * @param templateId - Template UUID.
   * @param userId - UUID of the requesting user.
   * @param data - Partial update payload.
   * @returns The updated template record.
   * @throws NotFoundException if the template does not exist.
   * @throws ForbiddenException if the user is not the author.
   * @throws BadRequestException if the template is published.
   */
  async updateTemplate(
    templateId: string,
    userId: string,
    data: UpdateTemplateDto,
  ): Promise<TemplateRecord> {
    const [existing] = await this.db
      .select()
      .from(marketplaceTemplates)
      .where(eq(marketplaceTemplates.id, templateId))
      .limit(1);

    if (!existing) {
      throw new NotFoundException(`Template ${templateId} not found`);
    }

    if (existing.authorId !== userId) {
      throw new ForbiddenException('Only the template author can update it');
    }

    if (!EDITABLE_STATUSES.includes(existing.status)) {
      throw new BadRequestException(
        `Cannot update a template with status "${existing.status}". Only draft, pending_review, or rejected templates can be edited.`,
      );
    }

    const updateValues: Partial<typeof marketplaceTemplates.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (data.name !== undefined) {
      updateValues.name = data.name;
      const newSlug = await this.makeUniqueSlug(this.generateSlug(data.name), templateId);
      updateValues.slug = newSlug;
    }
    if (data.description !== undefined) updateValues.description = data.description;
    if (data.category !== undefined) updateValues.category = data.category;
    if (data.tags !== undefined) updateValues.tags = data.tags;
    if (data.config !== undefined) updateValues.config = data.config as Record<string, unknown>;
    if (data.sampleConversations !== undefined)
      updateValues.sampleConversations = data.sampleConversations;

    const [updated] = await this.db
      .update(marketplaceTemplates)
      .set(updateValues)
      .where(eq(marketplaceTemplates.id, templateId))
      .returning();

    this.logger.log(`User ${userId} updated template ${templateId}`);

    return this.formatTemplate(updated);
  }

  /**
   * List all templates submitted by a specific user (any status).
   *
   * @param userId - UUID of the template author.
   * @returns Array of template records.
   */
  async getMyTemplates(userId: string): Promise<TemplateRecord[]> {
    const rows = await this.db
      .select()
      .from(marketplaceTemplates)
      .where(eq(marketplaceTemplates.authorId, userId))
      .orderBy(desc(marketplaceTemplates.createdAt));

    return rows.map((row) => this.formatTemplate(row));
  }

  /**
   * Withdraw (hard-delete) an unpublished template.
   * Only the author can withdraw, and the template must not be published.
   *
   * @param templateId - Template UUID.
   * @param userId - UUID of the requesting user.
   * @throws NotFoundException if the template does not exist.
   * @throws ForbiddenException if the user is not the author.
   * @throws BadRequestException if the template is already published.
   */
  async withdrawTemplate(templateId: string, userId: string): Promise<void> {
    const [existing] = await this.db
      .select()
      .from(marketplaceTemplates)
      .where(eq(marketplaceTemplates.id, templateId))
      .limit(1);

    if (!existing) {
      throw new NotFoundException(`Template ${templateId} not found`);
    }

    if (existing.authorId !== userId) {
      throw new ForbiddenException('Only the template author can withdraw it');
    }

    if (existing.status === 'published') {
      throw new BadRequestException('Cannot withdraw a published template');
    }

    await this.db
      .delete(marketplaceTemplates)
      .where(eq(marketplaceTemplates.id, templateId));

    this.logger.log(`User ${userId} withdrew template ${templateId}`);
  }

  // ─── TASK-077: Browse and search ───────────────────────────────────────────

  /**
   * List published templates with optional filtering, search, sorting, and pagination.
   *
   * @param filters - Optional filters (category, search, sortBy, page, perPage).
   * @returns Paginated list of published templates.
   */
  async listTemplates(
    filters?: ListTemplatesQueryDto,
  ): Promise<PaginatedResult<TemplateRecord>> {
    const page = filters?.page ?? 1;
    const perPage = filters?.perPage ?? 20;
    const offset = (page - 1) * perPage;

    // Build where conditions — always scope to published only
    const conditions = [eq(marketplaceTemplates.status, 'published')];

    if (filters?.category) {
      conditions.push(eq(marketplaceTemplates.category, filters.category));
    }

    if (filters?.search) {
      const term = `%${filters.search}%`;
      conditions.push(
        or(
          ilike(marketplaceTemplates.name, term),
          ilike(marketplaceTemplates.description, term),
          sql`${marketplaceTemplates.tags}::text ilike ${term}`,
        )!,
      );
    }

    const whereClause = and(...conditions);

    // Count total
    const countResult = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(marketplaceTemplates)
      .where(whereClause);

    const total = Number(countResult[0]?.total ?? 0);

    // Determine sort order
    let orderBy;
    switch (filters?.sortBy) {
      case 'popular':
        orderBy = desc(marketplaceTemplates.installCount);
        break;
      case 'rating':
        orderBy = desc(marketplaceTemplates.rating);
        break;
      case 'newest':
      default:
        orderBy = desc(marketplaceTemplates.createdAt);
        break;
    }

    const rows = await this.db
      .select()
      .from(marketplaceTemplates)
      .where(whereClause)
      .orderBy(orderBy)
      .limit(perPage)
      .offset(offset);

    return {
      data: rows.map((row) => this.formatTemplate(row)),
      meta: {
        page,
        perPage,
        total,
        totalPages: Math.ceil(total / perPage),
      },
    };
  }

  /**
   * Get a single template by ID.
   * Published templates are accessible to all users.
   * Unpublished templates are only accessible to their author.
   *
   * @param templateId - Template UUID.
   * @param requestingUserId - UUID of the requesting user (to allow author access).
   * @returns Template record.
   * @throws NotFoundException if template does not exist or is not accessible.
   */
  async getTemplate(templateId: string, requestingUserId?: string): Promise<TemplateRecord> {
    const [template] = await this.db
      .select()
      .from(marketplaceTemplates)
      .where(eq(marketplaceTemplates.id, templateId))
      .limit(1);

    if (!template) {
      throw new NotFoundException(`Template ${templateId} not found`);
    }

    // Non-published templates are only visible to their author
    if (template.status !== 'published' && template.authorId !== requestingUserId) {
      throw new NotFoundException(`Template ${templateId} not found`);
    }

    return this.formatTemplate(template);
  }

  /**
   * Return all categories that have at least one published template,
   * along with the count of published templates in each category.
   *
   * @returns Array of { category, count } objects.
   */
  async getCategories(): Promise<CategoryCount[]> {
    const rows = await this.db
      .select({
        category: marketplaceTemplates.category,
        count: sql<number>`count(*)`,
      })
      .from(marketplaceTemplates)
      .where(eq(marketplaceTemplates.status, 'published'))
      .groupBy(marketplaceTemplates.category)
      .orderBy(asc(marketplaceTemplates.category));

    return rows.map((row) => ({
      category: row.category,
      count: Number(row.count),
    }));
  }

  // ─── TASK-078: Install template ────────────────────────────────────────────

  /**
   * Install a published template into a workspace by:
   * 1. Fetching the template config.
   * 2. Creating a new agent in the workspace with the template config.
   * 3. Creating an initial agent version.
   * 4. Incrementing the template's install count.
   *
   * @param templateId - UUID of the template to install.
   * @param workspaceId - Target workspace UUID.
   * @param userId - UUID of the user performing the install.
   * @returns Install result with the created agent ID.
   * @throws NotFoundException if the template does not exist or is not published.
   */
  async installTemplate(
    templateId: string,
    workspaceId: string,
    userId: string,
  ): Promise<InstallResult> {
    // 1. Fetch the published template
    const [template] = await this.db
      .select()
      .from(marketplaceTemplates)
      .where(
        and(
          eq(marketplaceTemplates.id, templateId),
          eq(marketplaceTemplates.status, 'published'),
        ),
      )
      .limit(1);

    if (!template) {
      throw new NotFoundException(`Published template ${templateId} not found`);
    }

    const config = template.config as Record<string, unknown>;

    // 2. Generate a unique slug for the new agent within the workspace
    const baseSlug = this.generateSlug(template.name);
    const agentSlug = await this.makeUniqueAgentSlug(baseSlug, workspaceId);

    // 3. Create agent
    const [agent] = await this.db
      .insert(agents)
      .values({
        workspaceId,
        name: template.name,
        slug: agentSlug,
        description: template.description,
        status: 'draft',
      })
      .returning();

    // 4. Create initial version
    await this.db.insert(agentVersions).values({
      agentId: agent.id,
      version: 1,
      config,
      deployedBy: userId,
      commitMessage: `Installed from marketplace template: ${template.name}`,
      status: 'inactive',
    });

    // 5. Increment install count
    await this.db
      .update(marketplaceTemplates)
      .set({
        installCount: sql`${marketplaceTemplates.installCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(marketplaceTemplates.id, templateId));

    this.logger.log(
      `User ${userId} installed template ${templateId} into workspace ${workspaceId}, created agent ${agent.id}`,
    );

    return {
      templateId,
      agentId: agent.id,
      workspaceId,
      installedBy: userId,
      installedAt: new Date().toISOString(),
    };
  }

  /**
   * Ensure an agent slug is unique within a given workspace.
   * Appends a numeric suffix if the base slug is taken.
   */
  private async makeUniqueAgentSlug(baseSlug: string, workspaceId: string): Promise<string> {
    let candidate = baseSlug;
    let attempt = 0;

    while (true) {
      const rows = await this.db
        .select({ id: agents.id })
        .from(agents)
        .where(and(eq(agents.workspaceId, workspaceId), eq(agents.slug, candidate)))
        .limit(1);

      if (!rows[0]) return candidate;

      attempt++;
      candidate = `${baseSlug}-${attempt}`;
    }
  }

  // ─── TASK-079: Ratings and reviews ─────────────────────────────────────────

  /**
   * Rate a template (one rating per user).
   * Creates a new rating if the user hasn't rated yet; otherwise throws
   * a ConflictException suggesting they use updateRating instead.
   *
   * @param templateId - Template UUID.
   * @param userId - UUID of the rating user.
   * @param rating - Integer star rating 1–5.
   * @param review - Optional written review.
   * @returns The created rating record.
   * @throws NotFoundException if the template is not published.
   * @throws ConflictException if the user has already rated this template.
   */
  async rateTemplate(
    templateId: string,
    userId: string,
    rating: number,
    review?: string,
  ): Promise<RatingRecord> {
    // Verify template exists and is published
    const [template] = await this.db
      .select()
      .from(marketplaceTemplates)
      .where(
        and(
          eq(marketplaceTemplates.id, templateId),
          eq(marketplaceTemplates.status, 'published'),
        ),
      )
      .limit(1);

    if (!template) {
      throw new NotFoundException(`Published template ${templateId} not found`);
    }

    // Check for existing rating
    const [existing] = await this.db
      .select()
      .from(templateRatings)
      .where(
        and(
          eq(templateRatings.templateId, templateId),
          eq(templateRatings.userId, userId),
        ),
      )
      .limit(1);

    if (existing) {
      throw new ConflictException(
        'You have already rated this template. Use the update endpoint to change your rating.',
      );
    }

    // Insert new rating
    const [created] = await this.db
      .insert(templateRatings)
      .values({
        templateId,
        userId,
        rating,
        review: review ?? null,
      })
      .returning();

    // Update template aggregate stats
    await this.db
      .update(marketplaceTemplates)
      .set({
        ratingCount: sql`${marketplaceTemplates.ratingCount} + 1`,
        ratingSum: sql`${marketplaceTemplates.ratingSum} + ${rating}`,
        rating: sql`(${marketplaceTemplates.ratingSum} + ${rating})::float / (${marketplaceTemplates.ratingCount} + 1)`,
        updatedAt: new Date(),
      })
      .where(eq(marketplaceTemplates.id, templateId));

    this.logger.log(`User ${userId} rated template ${templateId} with ${rating} stars`);

    return this.formatRating(created);
  }

  /**
   * Update an existing rating for a template.
   *
   * @param templateId - Template UUID.
   * @param userId - UUID of the rating user.
   * @param rating - New integer star rating 1–5.
   * @param review - Optional updated review text.
   * @returns The updated rating record.
   * @throws NotFoundException if the template is not published or no existing rating found.
   */
  async updateRating(
    templateId: string,
    userId: string,
    rating: number,
    review?: string,
  ): Promise<RatingRecord> {
    // Verify template exists and is published
    const [template] = await this.db
      .select()
      .from(marketplaceTemplates)
      .where(
        and(
          eq(marketplaceTemplates.id, templateId),
          eq(marketplaceTemplates.status, 'published'),
        ),
      )
      .limit(1);

    if (!template) {
      throw new NotFoundException(`Published template ${templateId} not found`);
    }

    // Fetch existing rating
    const [existing] = await this.db
      .select()
      .from(templateRatings)
      .where(
        and(
          eq(templateRatings.templateId, templateId),
          eq(templateRatings.userId, userId),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundException('No existing rating found for this user and template');
    }

    const oldRating = existing.rating;

    // Update the rating row
    const [updated] = await this.db
      .update(templateRatings)
      .set({
        rating,
        review: review ?? existing.review,
        updatedAt: new Date(),
      })
      .where(eq(templateRatings.id, existing.id))
      .returning();

    // Recompute aggregate: adjust sum by the delta, keep count the same
    const delta = rating - oldRating;
    await this.db
      .update(marketplaceTemplates)
      .set({
        ratingSum: sql`${marketplaceTemplates.ratingSum} + ${delta}`,
        rating: sql`(${marketplaceTemplates.ratingSum} + ${delta})::float / ${marketplaceTemplates.ratingCount}`,
        updatedAt: new Date(),
      })
      .where(eq(marketplaceTemplates.id, templateId));

    this.logger.log(`User ${userId} updated rating on template ${templateId} to ${rating} stars`);

    return this.formatRating(updated);
  }

  /**
   * List all ratings for a template, ordered by most recent first.
   *
   * @param templateId - Template UUID.
   * @param options - Pagination options.
   * @returns Paginated list of rating records.
   * @throws NotFoundException if the template is not published.
   */
  async getTemplateRatings(
    templateId: string,
    options?: { page?: number; perPage?: number },
  ): Promise<PaginatedResult<RatingRecord>> {
    // Verify template exists and is published
    const [template] = await this.db
      .select({ id: marketplaceTemplates.id })
      .from(marketplaceTemplates)
      .where(
        and(
          eq(marketplaceTemplates.id, templateId),
          eq(marketplaceTemplates.status, 'published'),
        ),
      )
      .limit(1);

    if (!template) {
      throw new NotFoundException(`Published template ${templateId} not found`);
    }

    const page = options?.page ?? 1;
    const perPage = options?.perPage ?? 20;
    const offset = (page - 1) * perPage;

    const countResult = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(templateRatings)
      .where(eq(templateRatings.templateId, templateId));

    const total = Number(countResult[0]?.total ?? 0);

    const rows = await this.db
      .select()
      .from(templateRatings)
      .where(eq(templateRatings.templateId, templateId))
      .orderBy(desc(templateRatings.createdAt))
      .limit(perPage)
      .offset(offset);

    return {
      data: rows.map((row) => this.formatRating(row)),
      meta: {
        page,
        perPage,
        total,
        totalPages: Math.ceil(total / perPage),
      },
    };
  }
}
