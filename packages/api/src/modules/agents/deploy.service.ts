import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { eq, and, desc, sql } from 'drizzle-orm';
import { createDb, agents, agentVersions } from '@zenagent/db';
import type { Database } from '@zenagent/db';
import { AuditService } from '../audit/audit.service.js';

/** Public URL base for deployed agents. */
const AGENT_URL_BASE = 'https://api.zenagent.dev/agents';

/** Result returned after a successful deploy operation. */
export interface DeployResult {
  versionId: string;
  version: number;
  url: string;
}

/** Result returned after a successful rollback operation. */
export interface RollbackResult {
  previousVersion: number;
  rolledBackTo: number;
  versionId: string;
}

/** Current deployment status of an agent. */
export interface DeploymentStatus {
  status: 'deployed' | 'draft' | 'inactive';
  activeVersion?: number;
  lastDeployedAt?: Date;
  lastDeployedBy?: string;
  url?: string;
}

/** A single entry in the deployment history. */
export interface DeploymentHistoryEntry {
  version: number;
  deployedBy: string;
  commitMessage?: string;
  deployedAt: Date;
  status: string;
}

/** Options accepted by the deploy method. */
export interface DeployOptions {
  /** Specific version UUID to deploy; defaults to the latest version when omitted. */
  versionId?: string;
  /** Human-readable description of the deployment. */
  commitMessage?: string;
}

/** Options for paginating the deployment history. */
export interface DeploymentHistoryOptions {
  limit?: number;
  offset?: number;
}

/**
 * Deployment service.
 *
 * Manages the lifecycle of agent deployments: deploy, rollback, status, and
 * history.  Audit events are emitted for every state-changing operation.
 */
@Injectable()
export class DeployService {
  private readonly logger = new Logger(DeployService.name);
  private readonly db: Database = createDb(process.env.DATABASE_URL!);

  constructor(private readonly auditService: AuditService) {}

  // ─── Public URL helper ────────────────────────────────────────────────────

  /**
   * Generate the public chat URL for a deployed agent.
   *
   * @param agentId - Agent UUID.
   * @returns Full HTTPS URL pointing to the agent's chat endpoint.
   */
  getAgentUrl(agentId: string): string {
    return `${AGENT_URL_BASE}/${agentId}/chat`;
  }

  // ─── Deploy ───────────────────────────────────────────────────────────────

  /**
   * Deploy an agent version, making it the active version.
   *
   * When no `versionId` is supplied the latest version (highest version number)
   * is selected automatically.  All other versions are set to `inactive` before
   * the target version is promoted to `active`.
   *
   * @param agentId     - Agent UUID.
   * @param workspaceId - Workspace UUID (used for isolation and audit).
   * @param userId      - User performing the deployment.
   * @param options     - Optional specific versionId and commitMessage.
   * @returns Deploy result with the activated version details and public URL.
   * @throws NotFoundException   if the agent or specified version does not exist.
   * @throws BadRequestException if the agent is archived.
   */
  async deploy(
    agentId: string,
    workspaceId: string,
    userId: string,
    options?: DeployOptions,
  ): Promise<DeployResult> {
    // Verify agent exists in this workspace
    const [agent] = await this.db
      .select()
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .limit(1);

    if (!agent) {
      throw new NotFoundException(`Agent ${agentId} not found`);
    }

    if (agent.status === 'archived') {
      throw new BadRequestException(`Cannot deploy an archived agent`);
    }

    let targetVersion: typeof agentVersions.$inferSelect;

    if (options?.versionId) {
      // Deploy a specific version
      const [found] = await this.db
        .select()
        .from(agentVersions)
        .where(
          and(
            eq(agentVersions.id, options.versionId),
            eq(agentVersions.agentId, agentId),
          ),
        )
        .limit(1);

      if (!found) {
        throw new NotFoundException(
          `Version ${options.versionId} not found for agent ${agentId}`,
        );
      }

      targetVersion = found;
    } else {
      // Deploy the latest version by version number
      const versions = await this.db
        .select()
        .from(agentVersions)
        .where(eq(agentVersions.agentId, agentId))
        .orderBy(desc(agentVersions.version))
        .limit(1);

      if (versions.length === 0) {
        throw new NotFoundException(`No versions found for agent ${agentId}`);
      }

      targetVersion = versions[0];
    }

    // Deactivate all existing versions
    await this.db
      .update(agentVersions)
      .set({ status: 'inactive' })
      .where(eq(agentVersions.agentId, agentId));

    // Build the update payload for the target version
    const versionUpdate: Partial<typeof agentVersions.$inferInsert> = {
      status: 'active',
      deployedBy: userId,
    };
    if (options?.commitMessage !== undefined) {
      versionUpdate.commitMessage = options.commitMessage;
    }

    // Activate the target version
    const [activated] = await this.db
      .update(agentVersions)
      .set(versionUpdate)
      .where(eq(agentVersions.id, targetVersion.id))
      .returning();

    // Promote agent status to 'active' and record the active version
    await this.db
      .update(agents)
      .set({
        status: 'active',
        activeVersionId: activated.id,
        updatedAt: new Date(),
      })
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)));

    // Emit audit event — errors must never propagate
    await this.auditService.log({
      workspaceId,
      userId,
      action: 'agent.deployed',
      resourceType: 'agent',
      resourceId: agentId,
      metadata: {
        versionId: activated.id,
        version: activated.version,
        commitMessage: activated.commitMessage ?? undefined,
      },
    });

    this.logger.log(
      `Deployed agent ${agentId} version ${activated.version} by user ${userId}`,
    );

    return {
      versionId: activated.id,
      version: activated.version,
      url: this.getAgentUrl(agentId),
    };
  }

  // ─── Rollback ─────────────────────────────────────────────────────────────

  /**
   * Roll back an agent to a previously deployed version number.
   *
   * The currently active version is set to `inactive` and the target version
   * is promoted to `active`.
   *
   * @param agentId       - Agent UUID.
   * @param workspaceId   - Workspace UUID for isolation.
   * @param userId        - User performing the rollback.
   * @param targetVersion - Version number (integer) to roll back to.
   * @returns Previous and new version numbers along with the activated version UUID.
   * @throws NotFoundException   if the agent or target version does not exist.
   * @throws BadRequestException if the agent is archived.
   */
  async rollback(
    agentId: string,
    workspaceId: string,
    userId: string,
    targetVersion: number,
  ): Promise<RollbackResult> {
    // Verify agent exists in this workspace
    const [agent] = await this.db
      .select()
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .limit(1);

    if (!agent) {
      throw new NotFoundException(`Agent ${agentId} not found`);
    }

    if (agent.status === 'archived') {
      throw new BadRequestException(`Cannot rollback an archived agent`);
    }

    // Resolve the current active version number (may be undefined for a draft agent)
    let previousVersionNumber = 0;
    if (agent.activeVersionId) {
      const [current] = await this.db
        .select({ version: agentVersions.version })
        .from(agentVersions)
        .where(eq(agentVersions.id, agent.activeVersionId))
        .limit(1);
      previousVersionNumber = current?.version ?? 0;
    }

    // Find the target version by version number
    const [target] = await this.db
      .select()
      .from(agentVersions)
      .where(
        and(
          eq(agentVersions.agentId, agentId),
          eq(agentVersions.version, targetVersion),
        ),
      )
      .limit(1);

    if (!target) {
      throw new NotFoundException(
        `Version ${targetVersion} not found for agent ${agentId}`,
      );
    }

    // Deactivate all versions then activate the target
    await this.db
      .update(agentVersions)
      .set({ status: 'inactive' })
      .where(eq(agentVersions.agentId, agentId));

    const [activated] = await this.db
      .update(agentVersions)
      .set({ status: 'active', deployedBy: userId })
      .where(eq(agentVersions.id, target.id))
      .returning();

    // Update agent record
    await this.db
      .update(agents)
      .set({
        status: 'active',
        activeVersionId: activated.id,
        updatedAt: new Date(),
      })
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)));

    // Emit audit event
    await this.auditService.log({
      workspaceId,
      userId,
      action: 'agent.rolled_back',
      resourceType: 'agent',
      resourceId: agentId,
      metadata: {
        previousVersion: previousVersionNumber,
        rolledBackTo: activated.version,
        versionId: activated.id,
      },
    });

    this.logger.log(
      `Rolled back agent ${agentId} from version ${previousVersionNumber} to version ${activated.version} by user ${userId}`,
    );

    return {
      previousVersion: previousVersionNumber,
      rolledBackTo: activated.version,
      versionId: activated.id,
    };
  }

  // ─── Deployment status ────────────────────────────────────────────────────

  /**
   * Get the current deployment status of an agent.
   *
   * @param agentId     - Agent UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @returns Deployment status with optional active version details and URL.
   * @throws NotFoundException if the agent does not exist.
   */
  async getDeploymentStatus(
    agentId: string,
    workspaceId: string,
  ): Promise<DeploymentStatus> {
    const [agent] = await this.db
      .select()
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .limit(1);

    if (!agent) {
      throw new NotFoundException(`Agent ${agentId} not found`);
    }

    // Map agent status to deployment status vocabulary
    let deployStatus: DeploymentStatus['status'];
    if (agent.status === 'active') {
      deployStatus = 'deployed';
    } else if (agent.status === 'inactive') {
      deployStatus = 'inactive';
    } else {
      // draft or archived both map to 'draft' in deployment terms
      deployStatus = 'draft';
    }

    if (!agent.activeVersionId) {
      return { status: deployStatus };
    }

    // Fetch active version details
    const [activeVersion] = await this.db
      .select()
      .from(agentVersions)
      .where(eq(agentVersions.id, agent.activeVersionId))
      .limit(1);

    if (!activeVersion) {
      return { status: deployStatus };
    }

    return {
      status: deployStatus,
      activeVersion: activeVersion.version,
      lastDeployedAt: activeVersion.createdAt,
      lastDeployedBy: activeVersion.deployedBy ?? undefined,
      url: this.getAgentUrl(agentId),
    };
  }

  // ─── Deployment history ───────────────────────────────────────────────────

  /**
   * Get the deployment history for an agent.
   *
   * Returns all versions that have been deployed (have a `deployedBy` value),
   * ordered by version number descending (newest first).
   *
   * @param agentId     - Agent UUID.
   * @param workspaceId - Workspace UUID for isolation.
   * @param options     - Optional limit and offset for pagination.
   * @returns Array of deployment history entries, newest first.
   * @throws NotFoundException if the agent does not exist.
   */
  async getDeploymentHistory(
    agentId: string,
    workspaceId: string,
    options?: DeploymentHistoryOptions,
  ): Promise<DeploymentHistoryEntry[]> {
    // Verify agent ownership
    const [agent] = await this.db
      .select({ id: agents.id })
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .limit(1);

    if (!agent) {
      throw new NotFoundException(`Agent ${agentId} not found`);
    }

    const limit = options?.limit ?? 20;
    const offset = options?.offset ?? 0;

    // Fetch all versions that have a deployedBy (i.e. have been deployed at least once)
    const rows = await this.db
      .select()
      .from(agentVersions)
      .where(
        and(
          eq(agentVersions.agentId, agentId),
          sql`${agentVersions.deployedBy} IS NOT NULL`,
        ),
      )
      .orderBy(desc(agentVersions.version))
      .limit(limit)
      .offset(offset);

    return rows.map((row) => ({
      version: row.version,
      deployedBy: row.deployedBy!,
      commitMessage: row.commitMessage ?? undefined,
      deployedAt: row.createdAt,
      status: row.status,
    }));
  }
}
