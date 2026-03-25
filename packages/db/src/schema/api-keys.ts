/**
 * API keys table schema.
 * API keys provide programmatic access to the ZenAgent platform API.
 * The raw key is returned only once at creation; thereafter only the prefix
 * and SHA-256 hash are stored.
 */
import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './users.js';
import { workspaces } from './workspaces.js';

export const apiKeys = pgTable(
  'api_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** User who created this key — retained for audit purposes. */
    name: text('name').notNull(),
    /**
     * SHA-256 hash of the full raw key.
     * Unique across the table; used for O(1) key lookup on inbound requests.
     */
    keyHash: text('key_hash').notNull().unique(),
    /**
     * First 8 characters of the raw key shown in the UI for identification
     * (e.g. "za_live_").  Never sufficient to authenticate.
     */
    keyPrefix: text('key_prefix').notNull(),
    /** Permission scope: readonly | deploy | admin */
    scope: text('scope').notNull().default('deploy'),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    /** Optional expiry — null means the key never expires. */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    workspaceIdx: index('idx_api_keys_workspace').on(table.workspaceId),
    /** Fast lookup by hash on every authenticated API request. */
    keyHashIdx: index('idx_api_keys_hash').on(table.keyHash),
  }),
);

export type ApiKey = typeof apiKeys.$inferSelect;
export type NewApiKey = typeof apiKeys.$inferInsert;
