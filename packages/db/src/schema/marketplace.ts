/**
 * Marketplace templates and ratings table schemas.
 * Templates are pre-built agent configurations that users can install into their workspaces.
 * Publishing goes through a review workflow: draft -> pending_review -> published | rejected.
 */
import { index, integer, jsonb, pgTable, real, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { users } from './users.js';

export const marketplaceTemplates = pgTable(
  'marketplace_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** UUID of the user who authored / submitted this template. */
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id),
    name: text('name').notNull(),
    /** URL-safe unique identifier used in marketplace URLs. */
    slug: text('slug').notNull().unique(),
    /** Short description shown in listing cards. */
    description: text('description').notNull(),
    /**
     * Use-case domain: customer-support | sales | hr | operations |
     * marketing | engineering | custom
     */
    category: text('category').notNull(),
    /** Searchable tag array stored as a JSON array of strings. */
    tags: jsonb('tags').notNull().default([]),
    /** Full AgentConfig that will be cloned on install. */
    config: jsonb('config').notNull(),
    /** Sample conversation turns bundled with the template for preview. */
    sampleConversations: jsonb('sample_conversations').notNull().default([]),
    /** Publishing status: draft | pending_review | published | rejected */
    status: text('status').notNull().default('draft'),
    /** Total number of times this template has been installed. */
    installCount: integer('install_count').notNull().default(0),
    /**
     * Average star rating (1–5). Stored as a computed float average; updated
     * whenever a new TemplateRating row is inserted or updated.
     */
    rating: real('rating'),
    /** Total number of ratings received (used to compute average). */
    ratingCount: integer('rating_count').notNull().default(0),
    /** Running sum of all ratings (used to recompute the average efficiently). */
    ratingSum: integer('rating_sum').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    categoryIdx: index('idx_templates_category').on(table.category),
    statusIdx: index('idx_templates_status').on(table.status),
  }),
);

export type MarketplaceTemplate = typeof marketplaceTemplates.$inferSelect;
export type NewMarketplaceTemplate = typeof marketplaceTemplates.$inferInsert;

// ---------------------------------------------------------------------------
// Template ratings table
// ---------------------------------------------------------------------------

/**
 * One rating (1–5 stars) per user per template.
 * When a rating is inserted or updated, the template's `rating` (average)
 * and `ratingCount`/`ratingSum` columns are updated in the same transaction.
 */
export const templateRatings = pgTable(
  'template_ratings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** UUID of the rated template. */
    templateId: uuid('template_id')
      .notNull()
      .references(() => marketplaceTemplates.id, { onDelete: 'cascade' }),
    /** UUID of the user who left the rating. */
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    /** Star rating from 1 (worst) to 5 (best). */
    rating: integer('rating').notNull(),
    /** Optional written review. */
    review: text('review'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    /** One rating per user per template. */
    uniqueUserTemplate: unique().on(table.userId, table.templateId),
    templateIdx: index('idx_template_ratings_template').on(table.templateId),
    userIdx: index('idx_template_ratings_user').on(table.userId),
  }),
);

export type TemplateRating = typeof templateRatings.$inferSelect;
export type NewTemplateRating = typeof templateRatings.$inferInsert;
