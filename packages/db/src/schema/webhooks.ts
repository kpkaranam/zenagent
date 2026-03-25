/**
 * Webhook endpoints and webhook events table schemas.
 * Endpoints receive inbound HTTP requests that trigger agent conversations.
 * Events track delivery state and support automatic retry with backoff.
 */
import { boolean, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { agents } from './agents.js';
import { workspaces } from './workspaces.js';

export const webhookEndpoints = pgTable(
  'webhook_endpoints',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Human-readable label for this endpoint. */
    name: text('name').notNull(),
    /**
     * Slug used in the generated URL: /webhooks/<agentId>/<triggerName>.
     * Unique per agent.
     */
    triggerName: text('trigger_name').notNull(),
    /**
     * HMAC signing secret used to verify inbound request authenticity.
     * Stored as a bcrypt hash; raw value returned only at creation time.
     */
    secret: text('secret').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    /** Maximum inbound requests allowed per minute before rate-limiting. */
    rateLimit: integer('rate_limit').notNull().default(100),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    /** Trigger name must be unique per agent. */
    uniqueAgentTrigger: unique().on(table.agentId, table.triggerName),
  }),
);

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    endpointId: uuid('endpoint_id')
      .notNull()
      .references(() => webhookEndpoints.id, { onDelete: 'cascade' }),
    /** Type/source identifier of the inbound event (e.g. "order.created"). */
    eventType: text('event_type'),
    /** Raw JSON payload as received in the HTTP request body. */
    payload: jsonb('payload').notNull(),
    /** Processing status: pending | processing | delivered | failed | dead_letter */
    status: text('status').notNull().default('pending'),
    /** Total number of processing attempts made. */
    attempts: integer('attempts').notNull().default(0),
    lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),
    /** Scheduled time for the next retry attempt. */
    nextRetryAt: timestamp('next_retry_at', { withTimezone: true }),
    /** Error message from the most recent failed attempt. */
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    endpointIdx: index('idx_webhook_events_endpoint').on(table.endpointId),
    statusIdx: index('idx_webhook_events_status').on(table.status),
  }),
);

export type WebhookEndpoint = typeof webhookEndpoints.$inferSelect;
export type NewWebhookEndpoint = typeof webhookEndpoints.$inferInsert;
export type WebhookEvent = typeof webhookEvents.$inferSelect;
export type NewWebhookEvent = typeof webhookEvents.$inferInsert;
