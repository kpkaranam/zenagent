import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { eq, and, count } from 'drizzle-orm';
import { createDb, workspaces, memberships, users } from '@zenagent/db';
import type { Database } from '@zenagent/db';

/**
 * Shape returned for a workspace member listing.
 */
export interface WorkspaceMember {
  userId: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: string;
  joinedAt: string;
}

/**
 * Workspaces service.
 * Manages workspace CRUD and team membership operations.
 */
@Injectable()
export class WorkspacesService {
  private readonly logger = new Logger(WorkspacesService.name);

  private readonly db: Database = createDb(process.env.DATABASE_URL!);

  // ─── Slug helpers ────────────────────────────────────────────────────────────

  /**
   * Generate a URL-safe slug from a workspace name.
   * Lowercases, replaces spaces/special chars with hyphens, de-duplicates hyphens.
   *
   * @param name - Human-readable workspace name.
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
   * Ensure a slug is unique by appending a numeric suffix when necessary.
   *
   * @param baseSlug - Candidate slug without suffix.
   * @param excludeId - Optional workspace ID to exclude from uniqueness check (for updates).
   * @returns A slug guaranteed to be unique in the workspaces table.
   */
  private async makeUniqueSlug(baseSlug: string, excludeId?: string): Promise<string> {
    let candidate = baseSlug;
    let attempt = 0;

    while (true) {
      const rows = await this.db
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.slug, candidate))
        .limit(1);

      const conflict = rows[0];
      if (!conflict || (excludeId && conflict.id === excludeId)) {
        return candidate;
      }

      attempt++;
      candidate = `${baseSlug}-${attempt}`;
    }
  }

  // ─── Membership guard ────────────────────────────────────────────────────────

  /**
   * Assert that a user is a member of the given workspace.
   * Throws ForbiddenException if not.
   *
   * @param workspaceId - Target workspace UUID.
   * @param userId - User UUID to verify.
   * @returns The membership record.
   */
  async assertMembership(
    workspaceId: string,
    userId: string,
  ): Promise<typeof memberships.$inferSelect> {
    const [membership] = await this.db
      .select()
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
      .limit(1);

    if (!membership) {
      throw new ForbiddenException('You are not a member of this workspace');
    }

    return membership;
  }

  /**
   * Assert that a user has one of the given roles in the workspace.
   * Throws ForbiddenException if the role is insufficient.
   *
   * @param workspaceId - Target workspace UUID.
   * @param userId - User UUID to verify.
   * @param roles - Accepted roles (e.g. ['owner', 'editor']).
   */
  async assertRole(workspaceId: string, userId: string, roles: string[]): Promise<void> {
    const membership = await this.assertMembership(workspaceId, userId);
    if (!roles.includes(membership.role)) {
      throw new ForbiddenException(
        `This action requires one of the following roles: ${roles.join(', ')}`,
      );
    }
  }

  // ─── Workspace CRUD ──────────────────────────────────────────────────────────

  /**
   * Create a new workspace and assign the creating user as owner.
   * Auto-generates a URL-safe slug from the name when none is provided.
   *
   * @param userId - Internal user UUID (will become owner).
   * @param data - Required name; optional slug override.
   * @returns The newly created workspace record.
   */
  async createWorkspace(
    userId: string,
    data: { name: string; slug?: string },
  ): Promise<typeof workspaces.$inferSelect> {
    if (!data.name?.trim()) {
      throw new BadRequestException('Workspace name is required');
    }

    const baseSlug = data.slug?.trim()
      ? this.generateSlug(data.slug.trim())
      : this.generateSlug(data.name.trim());

    if (!baseSlug) {
      throw new BadRequestException('Could not generate a valid slug from the provided name');
    }

    const slug = await this.makeUniqueSlug(baseSlug);

    const [workspace] = await this.db
      .insert(workspaces)
      .values({ name: data.name.trim(), slug })
      .returning();

    await this.db.insert(memberships).values({
      userId,
      workspaceId: workspace.id,
      role: 'owner',
    });

    this.logger.log(`Created workspace ${workspace.id} ("${workspace.name}") by user ${userId}`);
    return workspace;
  }

  /**
   * Get a workspace by its ID.
   * Throws NotFoundException if no such workspace exists.
   *
   * @param workspaceId - Target workspace UUID.
   * @returns The workspace record.
   */
  async getWorkspace(workspaceId: string): Promise<typeof workspaces.$inferSelect> {
    const [workspace] = await this.db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);

    if (!workspace) {
      throw new NotFoundException(`Workspace ${workspaceId} not found`);
    }

    return workspace;
  }

  /**
   * List all workspaces the given user belongs to.
   *
   * @param userId - Internal user UUID.
   * @returns Array of workspace records (may be empty).
   */
  async listWorkspaces(userId: string): Promise<typeof workspaces.$inferSelect[]> {
    const rows = await this.db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        clerkOrgId: workspaces.clerkOrgId,
        plan: workspaces.plan,
        createdAt: workspaces.createdAt,
        updatedAt: workspaces.updatedAt,
      })
      .from(workspaces)
      .innerJoin(memberships, eq(memberships.workspaceId, workspaces.id))
      .where(eq(memberships.userId, userId));

    return rows;
  }

  /**
   * Update mutable workspace fields (name and/or slug).
   * Throws NotFoundException when the workspace does not exist.
   *
   * @param workspaceId - Target workspace UUID.
   * @param data - Partial update payload; at least one field required.
   * @returns The updated workspace record.
   */
  async updateWorkspace(
    workspaceId: string,
    data: { name?: string; slug?: string },
  ): Promise<typeof workspaces.$inferSelect> {
    const existing = await this.getWorkspace(workspaceId);

    const updateValues: Partial<typeof workspaces.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (data.name !== undefined) {
      if (!data.name.trim()) {
        throw new BadRequestException('Workspace name cannot be empty');
      }
      updateValues.name = data.name.trim();
    }

    if (data.slug !== undefined) {
      const baseSlug = this.generateSlug(data.slug.trim());
      if (!baseSlug) {
        throw new BadRequestException('Invalid slug value');
      }
      updateValues.slug = await this.makeUniqueSlug(baseSlug, workspaceId);
    }

    if (!data.name && !data.slug) {
      // Nothing to update — return existing
      return existing;
    }

    const [updated] = await this.db
      .update(workspaces)
      .set(updateValues)
      .where(eq(workspaces.id, workspaceId))
      .returning();

    this.logger.log(`Updated workspace ${workspaceId}`);
    return updated;
  }

  // ─── Membership management ───────────────────────────────────────────────────

  /**
   * List all members of a workspace with their user details and roles.
   *
   * @param workspaceId - Target workspace UUID.
   * @returns Array of WorkspaceMember objects.
   */
  async getMembers(workspaceId: string): Promise<WorkspaceMember[]> {
    const rows = await this.db
      .select({
        userId: memberships.userId,
        email: users.email,
        name: users.name,
        avatarUrl: users.avatarUrl,
        role: memberships.role,
        joinedAt: memberships.createdAt,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.workspaceId, workspaceId));

    return rows.map((r) => ({
      userId: r.userId,
      email: r.email,
      name: r.name,
      avatarUrl: r.avatarUrl,
      role: r.role,
      joinedAt: r.joinedAt.toISOString(),
    }));
  }

  /**
   * Invite an existing user to a workspace by email.
   * The user must already have a local user record (synced from Clerk).
   * Throws ConflictException when the user is already a member.
   * Throws NotFoundException when no user with that email exists.
   *
   * @param workspaceId - Target workspace UUID.
   * @param email - Email address of the user to invite.
   * @param role - Role to assign: 'owner' | 'editor' | 'viewer'.
   * @returns The new membership record.
   */
  async inviteMember(
    workspaceId: string,
    email: string,
    role: string,
  ): Promise<typeof memberships.$inferSelect> {
    const validRoles = ['owner', 'editor', 'viewer'];
    if (!validRoles.includes(role)) {
      throw new BadRequestException(`Role must be one of: ${validRoles.join(', ')}`);
    }

    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase().trim()))
      .limit(1);

    if (!user) {
      throw new NotFoundException(`No user found with email ${email}`);
    }

    // Check for existing membership
    const [existing] = await this.db
      .select()
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, user.id)))
      .limit(1);

    if (existing) {
      throw new ConflictException(`User ${email} is already a member of this workspace`);
    }

    const [membership] = await this.db
      .insert(memberships)
      .values({ workspaceId, userId: user.id, role })
      .returning();

    this.logger.log(`Invited user ${user.id} (${email}) to workspace ${workspaceId} as ${role}`);
    return membership;
  }

  /**
   * Change an existing member's role within a workspace.
   * Throws NotFoundException if the user is not a member.
   *
   * @param workspaceId - Target workspace UUID.
   * @param userId - Internal UUID of the member to update.
   * @param role - New role: 'owner' | 'editor' | 'viewer'.
   */
  async updateMemberRole(workspaceId: string, userId: string, role: string): Promise<void> {
    const validRoles = ['owner', 'editor', 'viewer'];
    if (!validRoles.includes(role)) {
      throw new BadRequestException(`Role must be one of: ${validRoles.join(', ')}`);
    }

    const [existing] = await this.db
      .select()
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
      .limit(1);

    if (!existing) {
      throw new NotFoundException(`User ${userId} is not a member of workspace ${workspaceId}`);
    }

    await this.db
      .update(memberships)
      .set({ role })
      .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)));

    this.logger.log(`Updated role of user ${userId} in workspace ${workspaceId} to ${role}`);
  }

  /**
   * Remove a member from a workspace.
   * Cannot remove the last owner — at least one owner must remain.
   * Throws NotFoundException when the membership does not exist.
   * Throws ForbiddenException when attempting to remove the last owner.
   *
   * @param workspaceId - Target workspace UUID.
   * @param userId - Internal UUID of the member to remove.
   */
  async removeMember(workspaceId: string, userId: string): Promise<void> {
    const [membership] = await this.db
      .select()
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
      .limit(1);

    if (!membership) {
      throw new NotFoundException(`User ${userId} is not a member of workspace ${workspaceId}`);
    }

    // Guard: cannot remove the last owner
    if (membership.role === 'owner') {
      const [{ ownerCount }] = await this.db
        .select({ ownerCount: count() })
        .from(memberships)
        .where(
          and(eq(memberships.workspaceId, workspaceId), eq(memberships.role, 'owner')),
        );

      if (Number(ownerCount) <= 1) {
        throw new ForbiddenException(
          'Cannot remove the last owner of a workspace. Assign another owner first.',
        );
      }
    }

    await this.db
      .delete(memberships)
      .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)));

    this.logger.log(`Removed user ${userId} from workspace ${workspaceId}`);
  }
}
