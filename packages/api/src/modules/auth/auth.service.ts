import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createClerkClient } from '@clerk/backend';
import { eq, and, isNull, or, gt } from 'drizzle-orm';
import { createDb, apiKeys, users, workspaces, memberships } from '@zenagent/db';
import type { Database } from '@zenagent/db';

/**
 * Stub record type for an API key response.
 */
export interface ApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  scope: string;
  workspaceId: string;
  createdAt: string;
  lastUsedAt?: string;
  expiresAt?: string;
}

/**
 * Result returned by validateApiKey on success.
 */
export interface ValidatedApiKey {
  workspaceId: string;
  scope: string;
  apiKeyId: string;
}

/**
 * Auth service.
 * Handles API key creation, listing, revocation, and Clerk user sync.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  private readonly clerk = createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
  });

  private readonly db: Database = createDb(process.env.DATABASE_URL!);

  // ─── Clerk Sync ─────────────────────────────────────────────────────────────

  /**
   * Create or update a local user record from a Clerk webhook event.
   * Called by the webhook handler when user.created or user.updated fires.
   *
   * @param clerkUserId - The Clerk user ID (e.g. "user_2abc...")
   * @returns The internal user record (created or updated).
   */
  async syncUserFromClerk(clerkUserId: string): Promise<typeof users.$inferSelect> {
    const clerkUser = await this.clerk.users.getUser(clerkUserId);

    const email =
      clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId)
        ?.emailAddress ?? clerkUser.emailAddresses[0]?.emailAddress ?? '';

    const name = [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ') || null;
    const avatarUrl = clerkUser.imageUrl ?? null;

    const [existing] = await this.db
      .select()
      .from(users)
      .where(eq(users.clerkId, clerkUserId))
      .limit(1);

    if (existing) {
      const [updated] = await this.db
        .update(users)
        .set({ email, name, avatarUrl, updatedAt: new Date() })
        .where(eq(users.clerkId, clerkUserId))
        .returning();
      this.logger.log(`Updated user ${updated.id} from Clerk (${clerkUserId})`);
      return updated;
    }

    const [created] = await this.db
      .insert(users)
      .values({ clerkId: clerkUserId, email, name, avatarUrl })
      .returning();
    this.logger.log(`Created user ${created.id} from Clerk (${clerkUserId})`);
    return created;
  }

  /**
   * Get an existing local user by Clerk ID, or fetch from Clerk and create one.
   * Use this in request handlers to resolve the internal user from a JWT claim.
   *
   * @param clerkId - The Clerk user ID extracted from JWT sub claim.
   * @returns The internal user record.
   */
  async getOrCreateUser(clerkId: string): Promise<typeof users.$inferSelect> {
    const [existing] = await this.db
      .select()
      .from(users)
      .where(eq(users.clerkId, clerkId))
      .limit(1);

    if (existing) return existing;

    return this.syncUserFromClerk(clerkId);
  }

  /**
   * Create or update a local workspace from a Clerk organization.
   * Called by the webhook handler when organization.created fires.
   *
   * @param clerkOrgId - The Clerk organisation ID.
   */
  async syncWorkspaceFromClerkOrg(clerkOrgId: string): Promise<typeof workspaces.$inferSelect> {
    const org = await this.clerk.organizations.getOrganization({ organizationId: clerkOrgId });

    const slug = org.slug ?? org.id;
    const name = org.name;

    const [existing] = await this.db
      .select()
      .from(workspaces)
      .where(eq(workspaces.clerkOrgId, clerkOrgId))
      .limit(1);

    if (existing) {
      const [updated] = await this.db
        .update(workspaces)
        .set({ name, updatedAt: new Date() })
        .where(eq(workspaces.clerkOrgId, clerkOrgId))
        .returning();
      this.logger.log(`Updated workspace ${updated.id} from Clerk org (${clerkOrgId})`);
      return updated;
    }

    const [created] = await this.db
      .insert(workspaces)
      .values({ name, slug, clerkOrgId })
      .returning();
    this.logger.log(`Created workspace ${created.id} from Clerk org (${clerkOrgId})`);
    return created;
  }

  // ─── API Key Validation ──────────────────────────────────────────────────────

  /**
   * Validate a hashed API key against the database.
   * Returns workspace context on success, null on failure.
   * Also updates lastUsedAt for tracking purposes.
   *
   * @param keyHash - SHA-256 hex digest of the raw API key.
   */
  async validateApiKey(keyHash: string): Promise<ValidatedApiKey | null> {
    const now = new Date();

    const [record] = await this.db
      .select()
      .from(apiKeys)
      .where(
        and(
          eq(apiKeys.keyHash, keyHash),
          or(isNull(apiKeys.expiresAt), gt(apiKeys.expiresAt, now)),
        ),
      )
      .limit(1);

    if (!record) return null;

    // Fire-and-forget lastUsedAt update — don't block the request
    void this.db
      .update(apiKeys)
      .set({ lastUsedAt: now })
      .where(eq(apiKeys.id, record.id))
      .catch((err: unknown) => {
        this.logger.warn(`Failed to update lastUsedAt for key ${record.id}: ${String(err)}`);
      });

    return {
      workspaceId: record.workspaceId,
      scope: record.scope,
      apiKeyId: record.id,
    };
  }

  // ─── API Key Lifecycle ───────────────────────────────────────────────────────

  /**
   * Create a new API key for the given workspace.
   * Returns the plain-text key — it will not be recoverable after this call.
   */
  async createApiKey(
    workspaceId: string,
    _createdBy: string,
    name: string,
    scope: string,
    expiresAt?: Date,
  ): Promise<{ record: ApiKeyRecord; plainKey: string }> {
    const { randomBytes, createHash } = await import('crypto');
    const raw = `za_live_${randomBytes(32).toString('hex')}`;
    const keyHash = createHash('sha256').update(raw).digest('hex');
    const keyPrefix = raw.slice(0, 8);

    const [record] = await this.db
      .insert(apiKeys)
      .values({
        workspaceId,
        name,
        keyHash,
        keyPrefix,
        scope,
        expiresAt: expiresAt ?? null,
      })
      .returning();

    return {
      record: {
        id: record.id,
        name: record.name,
        keyPrefix: record.keyPrefix,
        scope: record.scope,
        workspaceId: record.workspaceId,
        createdAt: record.createdAt.toISOString(),
        expiresAt: record.expiresAt?.toISOString(),
      },
      plainKey: raw,
    };
  }

  /**
   * List all active (non-revoked, non-expired) API keys for a workspace.
   */
  async listApiKeys(workspaceId: string): Promise<ApiKeyRecord[]> {
    const now = new Date();
    const rows = await this.db
      .select()
      .from(apiKeys)
      .where(
        and(
          eq(apiKeys.workspaceId, workspaceId),
          or(isNull(apiKeys.expiresAt), gt(apiKeys.expiresAt, now)),
        ),
      );

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      keyPrefix: r.keyPrefix,
      scope: r.scope,
      workspaceId: r.workspaceId,
      createdAt: r.createdAt.toISOString(),
      lastUsedAt: r.lastUsedAt?.toISOString(),
      expiresAt: r.expiresAt?.toISOString(),
    }));
  }

  /**
   * Revoke an API key by deleting it from the table.
   * Throws NotFoundException if the key does not belong to the workspace.
   */
  async revokeApiKey(id: string, workspaceId: string): Promise<void> {
    const [deleted] = await this.db
      .delete(apiKeys)
      .where(and(eq(apiKeys.id, id), eq(apiKeys.workspaceId, workspaceId)))
      .returning({ id: apiKeys.id });

    if (!deleted) {
      throw new NotFoundException(`API key ${id} not found in workspace ${workspaceId}`);
    }
  }

  /**
   * Resolve a workspace membership for a user, returning the first workspace they belong to.
   * Used by the auth controller to enrich the request context after JWT validation.
   */
  async getUserWorkspace(
    userId: string,
  ): Promise<{ workspaceId: string; role: string } | null> {
    const [membership] = await this.db
      .select({ workspaceId: memberships.workspaceId, role: memberships.role })
      .from(memberships)
      .where(eq(memberships.userId, userId))
      .limit(1);

    return membership ?? null;
  }
}
