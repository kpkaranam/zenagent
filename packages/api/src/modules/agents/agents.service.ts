import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { eq, and, ilike, sql } from 'drizzle-orm';
import { createDb, agents, agentVersions } from '@zenagent/db';
import type { Database } from '@zenagent/db';
import type { AgentConfig } from '@zenagent/shared';
import type { CreateAgentDto, UpdateAgentDto, ListAgentsQueryDto } from './agents.dto.js';
import type { PaginationMeta } from '@zenagent/shared';

/** Full agent record with optional active version config. */
export interface AgentWithVersion {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  description: string | null;
  status: string;
  activeVersionId: string | null;
  createdAt: string;
  updatedAt: string;
  activeVersion?: {
    id: string;
    version: number;
    config: AgentConfig;
    status: string;
    deployedBy: string | null;
    commitMessage: string | null;
    createdAt: string;
  } | null;
}

/** Paginated result for list operations. */
export interface PaginatedResult<T> {
  data: T[];
  meta: PaginationMeta;
}

/**
 * Agents service.
 * Business logic for agent CRUD and versioning.
 */
@Injectable()
export class AgentsService {
  private readonly logger = new Logger(AgentsService.name);
  private readonly db: Database = createDb(process.env.DATABASE_URL!);

  // ─── Slug helpers ──────────────────────────────────────────────────────────

  /**
   * Generate a URL-safe slug from an agent name.
   * Lowercases, replaces spaces and special characters with hyphens,
   * de-duplicates hyphens and trims leading/trailing hyphens.
   *
   * @param name - Human-readable agent name.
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
   * Ensure a slug is unique within the given workspace by appending a numeric
   * suffix when necessary.
   *
   * @param baseSlug - Candidate slug without suffix.
   * @param workspaceId - Workspace to scope the uniqueness check to.
   * @param excludeId - Optional agent ID to exclude (for updates).
   * @returns A slug guaranteed to be unique within the workspace.
   */
  private async makeUniqueSlug(
    baseSlug: string,
    workspaceId: string,
    excludeId?: string,
  ): Promise<string> {
    let candidate = baseSlug;
    let attempt = 0;

    while (true) {
      const rows = await this.db
        .select({ id: agents.id })
        .from(agents)
        .where(and(eq(agents.workspaceId, workspaceId), eq(agents.slug, candidate)))
        .limit(1);

      const conflict = rows[0];
      if (!conflict || (excludeId && conflict.id === excludeId)) {
        return candidate;
      }

      attempt++;
      candidate = `${baseSlug}-${attempt}`;
    }
  }

  // ─── Agent CRUD ────────────────────────────────────────────────────────────

  /**
   * Create a new agent and its initial draft version.
   * Auto-generates a workspace-unique slug from the name.
   *
   * @param workspaceId - Target workspace UUID.
   * @param userId - Creating user UUID (recorded as version author).
   * @param data - Name, optional description, and full AgentConfig.
   * @returns The created agent record with active version info.
   * @throws ConflictException if a duplicate slug cannot be resolved.
   */
  async createAgent(
    workspaceId: string,
    userId: string,
    data: CreateAgentDto,
  ): Promise<AgentWithVersion> {
    const baseSlug = this.generateSlug(data.name);
    const slug = await this.makeUniqueSlug(baseSlug, workspaceId);

    // Insert the agent record
    const [agent] = await this.db
      .insert(agents)
      .values({
        workspaceId,
        name: data.name,
        slug,
        description: data.description ?? null,
        status: 'draft',
      })
      .returning();

    // Insert the initial version (version 1, inactive — not active yet)
    const [version] = await this.db
      .insert(agentVersions)
      .values({
        agentId: agent.id,
        version: 1,
        config: data.config as Record<string, unknown>,
        deployedBy: userId,
        commitMessage: 'Initial version',
        status: 'inactive',
      })
      .returning();

    this.logger.log(
      `Created agent ${agent.id} ("${agent.name}") in workspace ${workspaceId}`,
    );

    return this.formatAgent(agent, version);
  }

  /**
   * Get a single agent by ID, scoped to the workspace.
   * Includes the active version config if one is set.
   *
   * @param agentId - Agent UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @returns Agent record with active version details.
   * @throws NotFoundException if the agent does not exist in this workspace.
   */
  async getAgent(agentId: string, workspaceId: string): Promise<AgentWithVersion> {
    const [agent] = await this.db
      .select()
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .limit(1);

    if (!agent) {
      throw new NotFoundException(`Agent ${agentId} not found`);
    }

    let activeVersion = null;
    if (agent.activeVersionId) {
      const [version] = await this.db
        .select()
        .from(agentVersions)
        .where(eq(agentVersions.id, agent.activeVersionId))
        .limit(1);
      activeVersion = version ?? null;
    }

    return this.formatAgent(agent, activeVersion);
  }

  /**
   * List agents in a workspace with optional pagination, status filter, and
   * name search.
   *
   * @param workspaceId - Workspace UUID.
   * @param filters - Optional status filter, name search, page, and perPage.
   * @returns Paginated array of agent records.
   */
  async listAgents(
    workspaceId: string,
    filters?: ListAgentsQueryDto,
  ): Promise<PaginatedResult<AgentWithVersion>> {
    const page = filters?.page ?? 1;
    const perPage = filters?.perPage ?? 20;
    const offset = (page - 1) * perPage;

    // Build the where conditions array
    const conditions = [eq(agents.workspaceId, workspaceId)];

    if (filters?.status) {
      conditions.push(eq(agents.status, filters.status));
    }

    if (filters?.search) {
      conditions.push(ilike(agents.name, `%${filters.search}%`));
    }

    const whereClause = and(...conditions);

    // Count total matching records
    const countResult = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(agents)
      .where(whereClause);

    const total = Number(countResult[0]?.total ?? 0);

    // Fetch paginated rows
    const rows = await this.db
      .select()
      .from(agents)
      .where(whereClause)
      .orderBy(agents.createdAt)
      .limit(perPage)
      .offset(offset);

    const totalPages = Math.ceil(total / perPage);

    return {
      data: rows.map((row) => this.formatAgent(row, null)),
      meta: { page, perPage, total, totalPages },
    };
  }

  /**
   * Update agent metadata and/or config.
   * When config changes, a new version is created (auto-incrementing version number).
   * Metadata-only changes (name/description) do not create a new version.
   *
   * @param agentId - Agent UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @param data - Partial update payload.
   * @returns Updated agent record with active version details.
   * @throws NotFoundException if the agent does not exist.
   */
  async updateAgent(
    agentId: string,
    workspaceId: string,
    data: UpdateAgentDto,
  ): Promise<AgentWithVersion> {
    const [existing] = await this.db
      .select()
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .limit(1);

    if (!existing) {
      throw new NotFoundException(`Agent ${agentId} not found`);
    }

    const updateValues: Partial<typeof agents.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (data.name !== undefined) {
      updateValues.name = data.name;
      // Update slug when name changes (only if not already taken by same agent)
      const newSlug = await this.makeUniqueSlug(
        this.generateSlug(data.name),
        workspaceId,
        agentId,
      );
      updateValues.slug = newSlug;
    }

    if (data.description !== undefined) {
      updateValues.description = data.description;
    }

    let newVersion = null;

    // If config is provided, create a new version
    if (data.config !== undefined) {
      // Determine next version number
      const versionCountResult = await this.db
        .select({ maxVersion: sql<number>`coalesce(max(version), 0)` })
        .from(agentVersions)
        .where(eq(agentVersions.agentId, agentId));

      const nextVersionNumber = Number(versionCountResult[0]?.maxVersion ?? 0) + 1;

      const [createdVersion] = await this.db
        .insert(agentVersions)
        .values({
          agentId,
          version: nextVersionNumber,
          config: data.config as Record<string, unknown>,
          status: 'inactive',
        })
        .returning();

      newVersion = createdVersion;
    }

    // Apply updates to the agent record
    const [updated] = await this.db
      .update(agents)
      .set(updateValues)
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .returning();

    this.logger.log(`Updated agent ${agentId} in workspace ${workspaceId}`);

    // Return with current active version info (not the newly created version unless activated)
    let activeVersion = null;
    if (updated.activeVersionId) {
      const [version] = await this.db
        .select()
        .from(agentVersions)
        .where(eq(agentVersions.id, updated.activeVersionId))
        .limit(1);
      activeVersion = version ?? null;
    }

    return this.formatAgent(updated, activeVersion, newVersion ?? undefined);
  }

  /**
   * Soft-delete an agent by setting its status to 'archived'.
   * The agent and its versions remain in the database for audit purposes.
   *
   * @param agentId - Agent UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @throws NotFoundException if the agent does not exist in this workspace.
   */
  async deleteAgent(agentId: string, workspaceId: string): Promise<void> {
    const [existing] = await this.db
      .select({ id: agents.id })
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .limit(1);

    if (!existing) {
      throw new NotFoundException(`Agent ${agentId} not found`);
    }

    await this.db
      .update(agents)
      .set({ status: 'archived', updatedAt: new Date() })
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)));

    this.logger.log(`Archived agent ${agentId} in workspace ${workspaceId}`);
  }

  // ─── Version management ────────────────────────────────────────────────────

  /**
   * List all versions for an agent, ordered by version number ascending.
   *
   * @param agentId - Agent UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @returns Array of version records.
   * @throws NotFoundException if the agent does not exist.
   */
  async getAgentVersions(
    agentId: string,
    workspaceId: string,
  ): Promise<typeof agentVersions.$inferSelect[]> {
    // Verify agent ownership first
    const [agent] = await this.db
      .select({ id: agents.id })
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .limit(1);

    if (!agent) {
      throw new NotFoundException(`Agent ${agentId} not found`);
    }

    const versions = await this.db
      .select()
      .from(agentVersions)
      .where(eq(agentVersions.agentId, agentId))
      .orderBy(agentVersions.version);

    return versions;
  }

  /**
   * Get a specific version of an agent.
   *
   * @param agentId - Agent UUID.
   * @param versionId - Version UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @returns The version record.
   * @throws NotFoundException if the agent or version does not exist.
   */
  async getAgentVersion(
    agentId: string,
    versionId: string,
    workspaceId: string,
  ): Promise<typeof agentVersions.$inferSelect> {
    // Verify agent ownership first
    const [agent] = await this.db
      .select({ id: agents.id })
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .limit(1);

    if (!agent) {
      throw new NotFoundException(`Agent ${agentId} not found`);
    }

    const [version] = await this.db
      .select()
      .from(agentVersions)
      .where(and(eq(agentVersions.id, versionId), eq(agentVersions.agentId, agentId)))
      .limit(1);

    if (!version) {
      throw new NotFoundException(`Version ${versionId} not found for agent ${agentId}`);
    }

    return version;
  }

  /**
   * Set a specific version as the active version for an agent.
   * Deactivates all other versions and sets the agent status to 'active'.
   *
   * @param agentId - Agent UUID.
   * @param versionId - Version UUID to activate.
   * @param workspaceId - Workspace UUID for isolation.
   * @param userId - User performing the activation (for audit).
   * @returns The updated agent record with the newly active version.
   * @throws NotFoundException if the agent or version does not exist.
   */
  async activateVersion(
    agentId: string,
    versionId: string,
    workspaceId: string,
    userId: string,
  ): Promise<AgentWithVersion> {
    // Verify agent ownership
    const [agent] = await this.db
      .select()
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .limit(1);

    if (!agent) {
      throw new NotFoundException(`Agent ${agentId} not found`);
    }

    // Verify the version belongs to this agent
    const [version] = await this.db
      .select()
      .from(agentVersions)
      .where(and(eq(agentVersions.id, versionId), eq(agentVersions.agentId, agentId)))
      .limit(1);

    if (!version) {
      throw new NotFoundException(`Version ${versionId} not found for agent ${agentId}`);
    }

    // Set all versions to inactive
    await this.db
      .update(agentVersions)
      .set({ status: 'inactive' })
      .where(eq(agentVersions.agentId, agentId));

    // Activate the target version and record who deployed it
    const [activatedVersion] = await this.db
      .update(agentVersions)
      .set({ status: 'active', deployedBy: userId })
      .where(eq(agentVersions.id, versionId))
      .returning();

    // Update agent's activeVersionId and set status to 'active'
    const [updatedAgent] = await this.db
      .update(agents)
      .set({
        activeVersionId: versionId,
        status: 'active',
        updatedAt: new Date(),
      })
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .returning();

    this.logger.log(
      `Activated version ${versionId} for agent ${agentId} by user ${userId}`,
    );

    return this.formatAgent(updatedAgent, activatedVersion);
  }

  // ─── Formatting helpers ────────────────────────────────────────────────────

  /**
   * Convert a raw database agent row (and optional version row) into the
   * AgentWithVersion response shape.
   */
  private formatAgent(
    agent: typeof agents.$inferSelect,
    activeVersion: typeof agentVersions.$inferSelect | null | undefined,
    newVersion?: typeof agentVersions.$inferSelect,
  ): AgentWithVersion {
    return {
      id: agent.id,
      workspaceId: agent.workspaceId,
      name: agent.name,
      slug: agent.slug,
      description: agent.description ?? null,
      status: agent.status,
      activeVersionId: agent.activeVersionId ?? null,
      createdAt: agent.createdAt.toISOString(),
      updatedAt: agent.updatedAt.toISOString(),
      activeVersion: activeVersion
        ? {
            id: activeVersion.id,
            version: activeVersion.version,
            config: activeVersion.config as AgentConfig,
            status: activeVersion.status,
            deployedBy: activeVersion.deployedBy ?? null,
            commitMessage: activeVersion.commitMessage ?? null,
            createdAt: activeVersion.createdAt.toISOString(),
          }
        : newVersion
          ? {
              id: newVersion.id,
              version: newVersion.version,
              config: newVersion.config as AgentConfig,
              status: newVersion.status,
              deployedBy: newVersion.deployedBy ?? null,
              commitMessage: newVersion.commitMessage ?? null,
              createdAt: newVersion.createdAt.toISOString(),
            }
          : null,
    };
  }
}
