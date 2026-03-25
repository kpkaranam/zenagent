import { Injectable } from '@nestjs/common';

/**
 * Agents service.
 * Business logic for agent CRUD, versioning, and deployment.
 *
 * TODO: Inject Drizzle DB client and implement all methods against the database.
 */
@Injectable()
export class AgentsService {
  /**
   * Create a new agent in the given workspace.
   */
  async createAgent(
    _workspaceId: string,
    _data: {
      name: string;
      description?: string;
      config?: Record<string, unknown>;
    },
  ): Promise<Record<string, unknown>> {
    // TODO: implement
    return {};
  }

  /**
   * List agents belonging to a workspace, with optional pagination.
   */
  async listAgents(
    _workspaceId: string,
    _opts?: { limit?: number; offset?: number },
  ): Promise<Record<string, unknown>[]> {
    // TODO: implement
    return [];
  }

  /**
   * Get a single agent by ID.
   * Throws NotFoundException if not found or not in the expected workspace.
   */
  async getAgentById(
    _id: string,
    _workspaceId: string,
  ): Promise<Record<string, unknown>> {
    // TODO: implement
    return {};
  }

  /**
   * Update mutable agent fields (name, description, config).
   */
  async updateAgent(
    _id: string,
    _workspaceId: string,
    _data: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    // TODO: implement
    return {};
  }

  /**
   * Soft-delete an agent by setting its status to 'archived'.
   */
  async archiveAgent(_id: string, _workspaceId: string): Promise<void> {
    // TODO: implement
  }

  /**
   * Create a new version snapshot and set it as the active version.
   */
  async deployAgent(
    _id: string,
    _workspaceId: string,
    _deployedBy: string,
    _data: { commitMessage?: string; config: Record<string, unknown> },
  ): Promise<Record<string, unknown>> {
    // TODO: implement
    return {};
  }

  /**
   * List all versions for an agent, ordered by version number descending.
   */
  async listVersions(
    _agentId: string,
    _workspaceId: string,
  ): Promise<Record<string, unknown>[]> {
    // TODO: implement
    return [];
  }

  /**
   * Roll back to a specific version number.
   * Sets the agent's activeVersionId to the target version's ID.
   */
  async rollback(
    _agentId: string,
    _workspaceId: string,
    _targetVersion: number,
  ): Promise<Record<string, unknown>> {
    // TODO: implement
    return {};
  }
}
