/**
 * Conversations and messages table schemas.
 * A conversation is a session between an end-user and an agent over a channel.
 * Messages are the individual turns (user, assistant, system, tool) within a conversation.
 */
import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { agents } from './agents.js';
import { workspaces } from './workspaces.js';

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Channel surface: web | slack | webhook | email | whatsapp */
    channel: text('channel').notNull(),
    /** External conversation identifier in the source channel (e.g. Slack thread ts). */
    channelConversationId: text('channel_conversation_id'),
    /** Anonymous or identified end-user identifier. */
    endUserId: text('end_user_id'),
    /** Lifecycle status: active | completed | failed | abandoned */
    status: text('status').notNull().default('active'),
    /** Arbitrary metadata bag (UTM parameters, locale, custom attributes, etc.). */
    metadata: jsonb('metadata').default({}),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    agentIdx: index('idx_conversations_agent').on(table.agentId),
    workspaceIdx: index('idx_conversations_workspace').on(table.workspaceId),
    channelIdx: index('idx_conversations_channel').on(table.channel),
    startedAtIdx: index('idx_conversations_started_at').on(table.startedAt),
  }),
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    /** Author role: user | assistant | system | tool */
    role: text('role').notNull(),
    content: text('content').notNull(),
    /** Array of ToolCall objects requested by the assistant in this message. */
    toolCalls: jsonb('tool_calls'),
    /** Array of ToolResult objects for previously requested tool calls. */
    toolResults: jsonb('tool_results'),
    /** Token counts, latency, provider used, and other analytics metadata. */
    metadata: jsonb('metadata').default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    conversationIdx: index('idx_messages_conversation').on(table.conversationId),
    createdAtIdx: index('idx_messages_created_at').on(table.createdAt),
  }),
);

export type Conversation = typeof conversations.$inferSelect;
export type NewConversation = typeof conversations.$inferInsert;
export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;
