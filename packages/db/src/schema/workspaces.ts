/**
 * Workspaces and memberships table schemas.
 * A workspace is the multi-tenant boundary for all ZenAgent resources.
 * Memberships link users to workspaces with a role that controls permissions.
 */
import { pgTable, uuid, text, timestamp, unique } from 'drizzle-orm/pg-core';

import { users } from './users.js';

export const workspaces = pgTable('workspaces', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  /** URL-safe unique slug used in routing and API paths. */
  slug: text('slug').notNull().unique(),
  /** Clerk organisation ID — null for personal workspaces. */
  clerkOrgId: text('clerk_org_id').unique(),
  /** Subscription plan: free | pro | team | enterprise */
  plan: text('plan').notNull().default('free'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const memberships = pgTable(
  'memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Role within the workspace: owner | editor | viewer */
    role: text('role').notNull().default('editor'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    /** Each user may only have one membership record per workspace. */
    uniqueMember: unique().on(table.userId, table.workspaceId),
  }),
);

export type Workspace = typeof workspaces.$inferSelect;
export type NewWorkspace = typeof workspaces.$inferInsert;
export type Membership = typeof memberships.$inferSelect;
export type NewMembership = typeof memberships.$inferInsert;
