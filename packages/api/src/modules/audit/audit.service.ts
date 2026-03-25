import { Injectable, Logger } from '@nestjs/common';

/**
 * Shape of a single audit log entry returned from queries.
 * Mirrors the `auditLogs` Drizzle schema's inferred select type.
 */
export interface AuditLog {
  id: string;
  workspaceId: string;
  userId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: Date;
}

/**
 * Input payload for creating an audit log entry.
 */
export interface AuditLogEvent {
  workspaceId: string;
  userId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}

/**
 * Filter options accepted by `AuditService.query`.
 */
export interface AuditQueryFilters {
  userId?: string;
  action?: string;
  resourceType?: string;
  startDate?: Date;
  endDate?: Date;
  limit?: number;
  offset?: number;
}

/**
 * Audit logging service.
 *
 * Writes immutable audit log entries and provides query / recent-activity
 * helpers for the compliance dashboard.
 *
 * The in-memory store (`this.store`) is used until a real Drizzle DB client
 * is injected.  TODO: replace `this.store` with Drizzle inserts/selects once
 * the DB token is wired up in the module.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  /**
   * In-memory store used until the Drizzle DB client is available.
   * Entries are appended by `log()` and read by `query()` / `getRecentActivity()`.
   */
  private readonly store: AuditLog[] = [];

  /**
   * Append an audit event to the store (and eventually the DB).
   *
   * Errors are caught and logged rather than propagated so that audit logging
   * never interrupts normal request handling.
   *
   * @param event - The audit event to persist.
   */
  async log(event: AuditLogEvent): Promise<void> {
    try {
      const entry: AuditLog = {
        id: crypto.randomUUID(),
        workspaceId: event.workspaceId,
        userId: event.userId,
        action: event.action,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        metadata: event.metadata ?? {},
        ipAddress: event.ipAddress ?? null,
        createdAt: new Date(),
      };

      // TODO: replace with Drizzle insert into `auditLogs` table.
      this.store.push(entry);

      this.logger.debug(
        `Audit: [${entry.workspaceId}] ${entry.userId} → ${entry.action} on ${entry.resourceType}:${entry.resourceId}`,
      );
    } catch (err) {
      // Audit failures must never crash the application.
      this.logger.error('Failed to write audit log entry', err);
    }
  }

  /**
   * Query audit logs for a workspace with optional filters and pagination.
   *
   * @param workspaceId - Restrict results to this workspace.
   * @param filters     - Optional predicates and pagination controls.
   * @returns Matching log entries and the total count before pagination.
   */
  async query(
    workspaceId: string,
    filters: AuditQueryFilters = {},
  ): Promise<{ logs: AuditLog[]; total: number }> {
    // TODO: replace with Drizzle select with .where() clauses.
    let results = this.store.filter((e) => e.workspaceId === workspaceId);

    if (filters.userId) {
      results = results.filter((e) => e.userId === filters.userId);
    }
    if (filters.action) {
      results = results.filter((e) => e.action === filters.action);
    }
    if (filters.resourceType) {
      results = results.filter((e) => e.resourceType === filters.resourceType);
    }
    if (filters.startDate) {
      results = results.filter((e) => e.createdAt >= filters.startDate!);
    }
    if (filters.endDate) {
      results = results.filter((e) => e.createdAt <= filters.endDate!);
    }

    // Sort newest first before pagination.
    results = results.slice().sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const total = results.length;

    const offset = filters.offset ?? 0;
    const limit = filters.limit ?? 50;
    const paginated = results.slice(offset, offset + limit);

    return { logs: paginated, total };
  }

  /**
   * Return the most recent audit log entries for a workspace, newest first.
   *
   * @param workspaceId - The workspace to fetch activity for.
   * @param limit       - Maximum number of entries to return (default 20).
   */
  async getRecentActivity(workspaceId: string, limit = 20): Promise<AuditLog[]> {
    const { logs } = await this.query(workspaceId, { limit });
    return logs;
  }
}
