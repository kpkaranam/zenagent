import { Injectable } from '@nestjs/common';

/**
 * Workspaces service.
 * Manages workspace CRUD and team membership.
 *
 * TODO: Inject Drizzle DB client.
 * TODO: Integrate Clerk Organizations API for workspace/org synchronisation.
 */
@Injectable()
export class WorkspacesService {
  /** List all workspaces where a user is a member. */
  async listForUser(_userId: string): Promise<Record<string, unknown>[]> {
    // TODO: implement
    return [];
  }

  /** Create a new workspace and assign the creator as owner. */
  async createWorkspace(
    _ownerId: string,
    _data: { name: string; slug?: string },
  ): Promise<Record<string, unknown>> {
    // TODO: implement
    return {};
  }

  /** Get a workspace by ID (verifying the requesting user is a member). */
  async getById(_id: string, _userId: string): Promise<Record<string, unknown>> {
    // TODO: implement
    return {};
  }

  /** Update mutable workspace fields (name, etc.). */
  async updateWorkspace(
    _id: string,
    _data: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    // TODO: implement
    return {};
  }

  /** Invite a new member by email. */
  async inviteMember(
    _workspaceId: string,
    _email: string,
    _role: string,
  ): Promise<void> {
    // TODO: implement — send invite, create pending membership record
  }

  /** Change an existing member's role. */
  async updateMemberRole(
    _workspaceId: string,
    _userId: string,
    _role: string,
  ): Promise<void> {
    // TODO: implement
  }

  /** Remove a member from a workspace. */
  async removeMember(_workspaceId: string, _userId: string): Promise<void> {
    // TODO: implement
  }

  /** Store an encrypted LLM provider API key for a workspace. */
  async storeLlmKey(
    _workspaceId: string,
    _provider: string,
    _plainKey: string,
  ): Promise<void> {
    // TODO: implement — encrypt with AES-256, upsert into llm_provider_keys
  }

  /** List configured LLM provider names for a workspace (no keys returned). */
  async listLlmKeys(_workspaceId: string): Promise<string[]> {
    // TODO: implement
    return [];
  }

  /** Remove a provider's key from the workspace. */
  async removeLlmKey(_workspaceId: string, _provider: string): Promise<void> {
    // TODO: implement
  }
}
