/**
 * Agents and agent versions table schemas.
 * An agent is a persistent entity; each deployment creates an immutable version
 * snapshot so rollbacks are fully reproducible.
 */
import { index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { users } from './users.js';
import { workspaces } from './workspaces.js';

export const agents = pgTable(
  'agents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** URL-safe identifier unique within the workspace. */
    slug: text('slug').notNull(),
    description: text('description'),
    /** Lifecycle status: draft | active | inactive | archived */
    status: text('status').notNull().default('draft'),
    /**
     * FK to the currently deployed agent_versions row.
     * Declared without a DB-level FK constraint to avoid a circular dependency
     * between agents and agent_versions; enforced at the application layer.
     */
    activeVersionId: uuid('active_version_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    /** Slug must be unique within a workspace. */
    uniqueSlug: unique().on(table.workspaceId, table.slug),
    workspaceIdx: index('idx_agents_workspace').on(table.workspaceId),
  }),
);

export const agentVersions = pgTable(
  'agent_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    /** Monotonically increasing version number scoped to the agent. */
    version: integer('version').notNull(),
    /** Full AgentConfig snapshot captured at deployment time. */
    config: jsonb('config').notNull(),
    /** Tool definitions bundled with this version. */
    toolDefinitions: jsonb('tool_definitions').notNull().default([]),
    /** Channel-specific configuration (widget, Slack, etc.). */
    channelConfig: jsonb('channel_config').notNull().default({}),
    /** Snapshot of knowledge base references at deploy time. */
    knowledgeBaseSnapshot: jsonb('knowledge_base_snapshot'),
    deployedBy: uuid('deployed_by').references(() => users.id),
    commitMessage: text('commit_message'),
    /** Deployment status: active | inactive | rolling_back */
    status: text('status').notNull().default('inactive'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    uniqueVersion: unique().on(table.agentId, table.version),
    agentIdx: index('idx_agent_versions_agent').on(table.agentId),
  }),
);

export type Agent = typeof agents.$inferSelect;
export type NewAgent = typeof agents.$inferInsert;
export type AgentVersion = typeof agentVersions.$inferSelect;
export type NewAgentVersion = typeof agentVersions.$inferInsert;
