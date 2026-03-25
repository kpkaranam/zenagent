/**
 * Audit logs table schema.
 * Immutable append-only log of all significant actions within a workspace.
 * Used for compliance, debugging, and the activity feed in the dashboard.
 */
import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './users.js';
import { workspaces } from './workspaces.js';

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** The user who performed the action. Null for system-initiated actions. */
    userId: uuid('user_id').references(() => users.id),
    /**
     * Dot-namespaced action identifier.
     * Examples: "agent.created", "agent.deployed", "member.invited", "api_key.revoked"
     */
    action: text('action').notNull(),
    /** Type of the resource the action was performed on (agent, workspace, api_key, etc.). */
    resourceType: text('resource_type').notNull(),
    /** UUID of the affected resource — may be null for bulk or workspace-level actions. */
    resourceId: uuid('resource_id'),
    /** Action-specific detail bag (diff, previous value, etc.). */
    metadata: jsonb('metadata').default({}),
    /** Source IP address of the request, for security auditing. */
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    workspaceIdx: index('idx_audit_logs_workspace').on(table.workspaceId),
    createdAtIdx: index('idx_audit_logs_created_at').on(table.createdAt),
  }),
);

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;
