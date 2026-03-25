/**
 * LLM provider key service.
 * Handles encrypted storage, retrieval, listing, deletion, and default management
 * of workspace-scoped LLM provider API keys.
 *
 * Security invariants:
 * - workspaceId always comes from the authenticated session, never from request body.
 * - Encrypted keys are stored using AES-256-GCM with per-encryption random salt.
 * - Only the key mask is exposed in listing/response DTOs.
 * - All key lifecycle events write an immutable audit log entry.
 * - setDefault runs inside a database transaction to prevent partial updates.
 */
import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import {
  createDb,
  llmProviderKeys,
  auditLogs,
  type NewLlmProviderKey,
} from '@zenagent/db';
import type { Database } from '@zenagent/db';
import type { LlmProviderEnum } from '@zenagent/db';
import { encryptApiKey, decryptApiKey, maskApiKey } from './crypto.js';

/** Shape returned when listing keys (never includes the raw or encrypted key). */
export interface LlmKeyRecord {
  id: string;
  workspaceId: string;
  provider: LlmProviderEnum;
  keyMask: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * LLM provider key management service.
 */
@Injectable()
export class LlmKeysService {
  private readonly logger = new Logger(LlmKeysService.name);

  /** Lazy-initialised DB connection — identical pattern used by AuthService. */
  private readonly db: Database = createDb(process.env.DATABASE_URL!);

  /** Application-level master secret read at construction time. */
  private readonly masterKey: string = process.env.LLM_KEY_ENCRYPTION_SECRET!;

  // ─── Store ───────────────────────────────────────────────────────────────────

  /**
   * Encrypt and store a new LLM provider API key for the given workspace.
   *
   * @param workspaceId - Extracted from session; never trusted from user input.
   * @param userId      - Clerk/internal user ID used for audit log attribution.
   * @param provider    - Validated enum value ('openai' | 'anthropic' | 'google').
   * @param plainKey    - The raw API key to encrypt and store.
   * @returns           The masked public record (no raw or encrypted key).
   */
  async storeKey(
    workspaceId: string,
    userId: string,
    provider: LlmProviderEnum,
    plainKey: string,
  ): Promise<LlmKeyRecord> {
    const encryptedKey = encryptApiKey(plainKey, this.masterKey);
    const keyMask = maskApiKey(plainKey);

    const values: NewLlmProviderKey = {
      workspaceId,
      provider,
      encryptedKey,
      keyMask,
      isDefault: false,
    };

    const [record] = await this.db
      .insert(llmProviderKeys)
      .values(values)
      .returning();

    this.logger.log(
      `Stored LLM key for provider=${provider} workspace=${workspaceId} id=${record.id}`,
    );

    // Audit log — fire and forget so a logging failure cannot block the response.
    void this.writeAuditLog({
      workspaceId,
      userId,
      action: 'llm_key.created',
      resourceId: record.id,
      metadata: { provider, keyMask },
    });

    return this.toRecord(record);
  }

  // ─── Retrieve (internal) ────────────────────────────────────────────────────

  /**
   * Retrieve and decrypt the API key for a given workspace + provider.
   * Returns null when no key is configured for that provider.
   *
   * @param workspaceId - Workspace scope.
   * @param provider    - Target provider.
   * @returns           Plain-text API key or null.
   */
  async getKey(
    workspaceId: string,
    provider: LlmProviderEnum,
  ): Promise<string | null> {
    const [record] = await this.db
      .select()
      .from(llmProviderKeys)
      .where(
        and(
          eq(llmProviderKeys.workspaceId, workspaceId),
          eq(llmProviderKeys.provider, provider),
          eq(llmProviderKeys.isDefault, true),
        ),
      )
      .limit(1);

    if (!record) return null;

    return decryptApiKey(record.encryptedKey, this.masterKey);
  }

  // ─── List ────────────────────────────────────────────────────────────────────

  /**
   * List all configured LLM provider keys for a workspace.
   * Returns masked records; the raw or encrypted key is never included.
   *
   * @param workspaceId - Workspace scope from session.
   */
  async listKeys(workspaceId: string): Promise<LlmKeyRecord[]> {
    const rows = await this.db
      .select()
      .from(llmProviderKeys)
      .where(eq(llmProviderKeys.workspaceId, workspaceId));

    return rows.map((r) => this.toRecord(r));
  }

  // ─── Delete ──────────────────────────────────────────────────────────────────

  /**
   * Delete an LLM provider key by ID, scoped to the workspace.
   * Throws NotFoundException if the key does not exist in the workspace.
   *
   * @param id          - UUID of the key record to delete.
   * @param workspaceId - Workspace scope from session — prevents cross-workspace deletion.
   * @param userId      - Clerk/internal user ID for audit attribution.
   */
  async deleteKey(
    id: string,
    workspaceId: string,
    userId: string,
  ): Promise<void> {
    const [deleted] = await this.db
      .delete(llmProviderKeys)
      .where(
        and(
          eq(llmProviderKeys.id, id),
          eq(llmProviderKeys.workspaceId, workspaceId),
        ),
      )
      .returning({ id: llmProviderKeys.id, provider: llmProviderKeys.provider });

    if (!deleted) {
      throw new NotFoundException(
        `LLM key ${id} not found in workspace ${workspaceId}`,
      );
    }

    this.logger.log(
      `Deleted LLM key id=${id} provider=${deleted.provider} workspace=${workspaceId}`,
    );

    void this.writeAuditLog({
      workspaceId,
      userId,
      action: 'llm_key.deleted',
      resourceId: id,
      metadata: { provider: deleted.provider },
    });
  }

  // ─── Set Default ────────────────────────────────────────────────────────────

  /**
   * Mark a specific key as the default for its provider within the workspace.
   * Runs inside a transaction:
   *   1. Verify the target key belongs to this workspace.
   *   2. Clear isDefault on all other keys for the same provider.
   *   3. Set isDefault on the target key.
   *
   * @param id          - UUID of the key to promote.
   * @param workspaceId - Workspace scope from session.
   * @param userId      - Clerk/internal user ID for audit attribution.
   * @throws NotFoundException if the key does not exist in the workspace.
   */
  async setDefault(
    id: string,
    workspaceId: string,
    userId: string,
  ): Promise<LlmKeyRecord> {
    // Look up the target key first so we know its provider.
    const [target] = await this.db
      .select()
      .from(llmProviderKeys)
      .where(
        and(
          eq(llmProviderKeys.id, id),
          eq(llmProviderKeys.workspaceId, workspaceId),
        ),
      )
      .limit(1);

    if (!target) {
      throw new NotFoundException(
        `LLM key ${id} not found in workspace ${workspaceId}`,
      );
    }

    // Run the default swap in a transaction to prevent partial state.
    const [updated] = await this.db.transaction(async (tx) => {
      // 1. Clear isDefault on all keys for this provider in the workspace.
      await tx
        .update(llmProviderKeys)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(
          and(
            eq(llmProviderKeys.workspaceId, workspaceId),
            eq(llmProviderKeys.provider, target.provider),
          ),
        );

      // 2. Set isDefault on the target key.
      return tx
        .update(llmProviderKeys)
        .set({ isDefault: true, updatedAt: new Date() })
        .where(eq(llmProviderKeys.id, id))
        .returning();
    });

    this.logger.log(
      `Set default LLM key id=${id} provider=${target.provider} workspace=${workspaceId}`,
    );

    void this.writeAuditLog({
      workspaceId,
      userId,
      action: 'llm_key.set_default',
      resourceId: id,
      metadata: { provider: target.provider },
    });

    return this.toRecord(updated);
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────────

  /** Map a DB row to the public-safe DTO. */
  private toRecord(
    row: typeof llmProviderKeys.$inferSelect,
  ): LlmKeyRecord {
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      provider: row.provider as LlmProviderEnum,
      keyMask: row.keyMask,
      isDefault: row.isDefault,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /**
   * Write an audit log entry.
   * Non-blocking — callers use `void` to avoid blocking request handlers.
   */
  private async writeAuditLog(params: {
    workspaceId: string;
    userId: string;
    action: string;
    resourceId: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.db.insert(auditLogs).values({
        workspaceId: params.workspaceId,
        action: params.action,
        resourceType: 'llm_key',
        resourceId: params.resourceId,
        metadata: params.metadata ?? {},
      });
    } catch (err: unknown) {
      this.logger.warn(
        `Failed to write audit log for action=${params.action} resource=${params.resourceId}: ${String(err)}`,
      );
    }
  }
}
