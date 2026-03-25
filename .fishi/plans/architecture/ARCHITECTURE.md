# ZenAgent System Architecture

**Version:** 1.0
**Date:** 2026-03-25
**Author:** architect-agent
**Status:** Draft
**Approved by:** Pending

---

## Table of Contents

1. [System Overview](#1-system-overview)
2. [Tech Stack](#2-tech-stack)
3. [Monorepo Structure](#3-monorepo-structure)
4. [Database Schema](#4-database-schema)
5. [API Design](#5-api-design)
6. [Component Architecture (Frontend)](#6-component-architecture-frontend)
7. [Agent Runtime Architecture](#7-agent-runtime-architecture)
8. [SDK Architecture](#8-sdk-architecture)
9. [Channel Architecture](#9-channel-architecture)
10. [Knowledge Base / RAG Pipeline](#10-knowledge-base--rag-pipeline)
11. [Security Architecture](#11-security-architecture)
12. [Deployment Architecture](#12-deployment-architecture)
13. [Key Architecture Decision Records (ADRs)](#13-key-architecture-decision-records-adrs)

---

## 1. System Overview

### 1.1 High-Level Architecture Diagram

```
+------------------------------------------------------------------+
|                        CLIENT LAYER                               |
|                                                                   |
|  +-------------+  +-------------+  +-----------+  +------------+ |
|  | Dashboard   |  | Visual      |  | Web Chat  |  | CLI (zen)  | |
|  | (Next.js)   |  | Builder     |  | Widget    |  |            | |
|  +------+------+  +------+------+  +-----+-----+  +-----+------+ |
+---------|-----------------|--------------|--------------|---------+
          |                 |              |              |
          v                 v              v              v
+------------------------------------------------------------------+
|                      API GATEWAY / EDGE                           |
|  +------------------------------------------------------------+  |
|  | Cloudflare (CDN, WAF, DDoS, Rate Limiting, Edge Caching)   |  |
|  +------------------------------------------------------------+  |
+------------------------------------------------------------------+
          |                                           |
          v                                           v
+----------------------------+      +----------------------------------+
|     PLATFORM API           |      |     AGENT RUNTIME                |
|     (NestJS on Node.js)    |      |     (Serverless / Long-running)  |
|                            |      |                                  |
|  +----------------------+  |      |  +----------------------------+  |
|  | Auth Module          |  |      |  | Agent Executor             |  |
|  | Agent CRUD           |  |      |  | LLM Gateway                |  |
|  | Knowledge Base Mgmt  |  |      |  | Tool Executor              |  |
|  | Workspace Mgmt       |  |      |  | Memory Manager             |  |
|  | Analytics Module     |  |      |  | Streaming (SSE/WS)         |  |
|  | Marketplace Module   |  |      |  +----------------------------+  |
|  | Webhook Mgmt         |  |      |                                  |
|  | Deployment Pipeline  |  |      |  +----------------------------+  |
|  +----------------------+  |      |  | Channel Adapters            |  |
|                            |      |  |   Web Widget Adapter        |  |
+-------------+--------------+      |  |   Slack Adapter             |  |
              |                     |  +----------------------------+  |
              v                     +----------------+-----------------+
+------------------------------------------------------------------+
|                       DATA LAYER                                  |
|                                                                   |
|  +------------+  +------------+  +----------+  +---------------+ |
|  | PostgreSQL |  | Redis      |  | S3       |  | pgvector      | |
|  | (Primary)  |  | (Cache +   |  | (Files + |  | (Embeddings)  | |
|  |            |  |  Queue)    |  |  Assets) |  |               | |
|  +------------+  +------------+  +----------+  +---------------+ |
+------------------------------------------------------------------+
          |
          v
+------------------------------------------------------------------+
|                    EXTERNAL SERVICES                               |
|                                                                   |
|  +----------+  +-----------+  +--------+  +-------+  +---------+ |
|  | OpenAI   |  | Anthropic |  | Google |  | Slack |  | Clerk   | |
|  | API      |  | API       |  | AI API |  | API   |  | (Auth)  | |
|  +----------+  +-----------+  +--------+  +-------+  +---------+ |
+------------------------------------------------------------------+
```

### 1.2 Key Architectural Decisions

1. **Modular monolith, not microservices.** A single deployable API server with well-defined internal modules. This avoids the operational complexity of microservices while preserving clean separation of concerns. The module boundaries are designed so extraction to separate services is straightforward when scale demands it.

2. **Serverless agent runtime for MVP.** Agent executions run as stateless invocations backed by a long-running process (not Lambda). The API server itself hosts the agent runtime in-process for MVP simplicity. Agent execution is isolated per-request with timeouts and resource limits.

3. **PostgreSQL for everything relational, including vectors.** Using pgvector for embeddings avoids a separate vector database service, reducing operational complexity and cost for MVP. The schema supports migration to a dedicated vector DB later.

4. **Edge-first with Cloudflare.** CDN, WAF, DDoS protection, and rate limiting at the edge before traffic reaches the origin server.

5. **Event-driven internals.** Redis Streams for async job processing (document ingestion, webhook delivery, analytics aggregation). This decouples time-sensitive request handling from background processing.

### 1.3 Architecture Style

**Modular monolith** with clear domain boundaries, evolving toward service extraction as needed. The monorepo enforces package boundaries at build time. Each module owns its database tables and exposes functionality through typed internal interfaces (not HTTP between modules).

Rationale: The team is building a greenfield product under a 14-week timeline. Microservices would add deployment, observability, and debugging overhead that slows iteration. The module structure ensures we can extract services later without rewriting business logic.

---

## 2. Tech Stack

### 2.1 Language: TypeScript 5.5+ (full-stack)

**Why:** Core product differentiator. The SDK is TypeScript-native, so the entire stack must be TypeScript for shared types, consistent tooling, and a single language across frontend, backend, SDK, and widget. TypeScript 5.5 brings improved inference and the `isolatedDeclarations` flag for faster builds in monorepos.

### 2.2 Frontend Framework: Next.js 15 (App Router)

**Chosen over:** Remix, Vite + React

**Why Next.js:**
- **Server Components** reduce client bundle size for the dashboard (heavy data tables, analytics charts).
- **Server Actions** simplify form handling in the visual builder without dedicated API routes.
- **Built-in Image optimization, font loading, and metadata API** reduce boilerplate.
- **Vercel deployment** is trivial for the dashboard, though we remain deployable to any Node.js host.
- **Ecosystem**: largest React meta-framework ecosystem; most third-party component libraries test against Next.js first.

**Why not Remix:** Remix's data loading model is excellent, but its ecosystem is smaller. Server Components give Next.js a meaningful edge for data-heavy dashboards where we want to avoid shipping heavy JS to the client.

**Why not Vite + React:** No SSR out of the box. The dashboard benefits from server-side rendering for SEO (marketplace pages, documentation) and initial load performance. Building SSR from scratch with Vite is unnecessary overhead.

### 2.3 Backend Framework: NestJS 11

**Chosen over:** Fastify (standalone), Hono, Express

**Why NestJS:**
- **Modular architecture** maps directly to our domain modules (auth, agents, knowledge-base, marketplace, analytics, webhooks). Each NestJS module encapsulates its controllers, services, and repositories.
- **Dependency injection** makes testing straightforward -- mock any service boundary.
- **Built-in support for WebSockets, SSE, guards, interceptors, pipes.** We need all of these for auth, streaming, validation, and rate limiting.
- **OpenAPI generation** from decorators produces accurate API documentation automatically.
- **Fastify adapter** -- NestJS runs on Fastify under the hood (not Express), giving us Fastify's performance while retaining NestJS's architectural patterns.

**Why not standalone Fastify:** Fastify is fast but unopinionated. For a platform this complex (12+ route groups, WebSockets, background jobs, multiple auth strategies), we would end up building NestJS's module system from scratch.

**Why not Hono:** Hono excels for edge/serverless APIs but lacks NestJS's DI system, module boundaries, and WebSocket support. Better suited for the widget API endpoint if we ever need edge deployment.

**Why not Express:** Slower than Fastify, no TypeScript decorators, and the ecosystem has largely moved past it.

### 2.4 Database: PostgreSQL 16 with Drizzle ORM

**Chosen ORM over:** Prisma, raw SQL

**Why Drizzle:**
- **SQL-like syntax** -- queries read like SQL, not a custom DSL. The team can reason about query performance by reading the code.
- **Zero runtime overhead** -- Drizzle generates SQL at build time; no query engine running in production (unlike Prisma's Rust-based engine).
- **Full TypeScript inference** -- schema is defined in TypeScript; all queries are type-safe with zero code generation step.
- **Migrations** -- `drizzle-kit` generates SQL migration files that are reviewable, editable, and version-controlled.
- **Relational queries** -- Drizzle's relational query API handles joins without manual SQL for common patterns.
- **pgvector support** -- Drizzle has first-class pgvector column types and operators.

**Why not Prisma:** Prisma's runtime engine adds ~15ms to cold starts. Its DSL (Prisma schema language) is a separate language from TypeScript, requiring code generation on every schema change. Prisma struggles with advanced PostgreSQL features (custom types, partial indexes) that we will need.

**Why not raw SQL:** Unacceptable for a TypeScript-first team. Type safety, migration management, and query composition would all need to be built from scratch.

### 2.5 Vector Database: pgvector (PostgreSQL extension)

**Chosen over:** Pinecone, Qdrant

**Why pgvector for MVP:**
- **Single database** -- no additional service to deploy, monitor, secure, and pay for.
- **Transactional consistency** -- embeddings live in the same database as the documents they reference. No cross-service consistency issues.
- **HNSW indexing** -- pgvector 0.7+ supports HNSW indexes with comparable recall to dedicated vector DBs for collections under 10M vectors.
- **Cost** -- zero additional cost; included in the PostgreSQL instance.
- **Migration path** -- if we outgrow pgvector (>10M vectors, need for hybrid search), we add Qdrant behind the same repository interface.

**Why not Pinecone:** Managed service with per-vector pricing. Adds operational dependency and cost for MVP-scale data (likely <1M vectors in first year). Vendor lock-in with proprietary API.

**Why not Qdrant:** Excellent open-source vector DB, but running a separate Qdrant cluster adds operational complexity. For MVP, pgvector within PostgreSQL is sufficient and simpler.

**Migration plan:** The knowledge base module accesses vectors through a `VectorStore` interface. Swapping pgvector for Qdrant requires implementing one interface -- no business logic changes.

### 2.6 Cache / Queue: Redis 7 (via Upstash or ElastiCache)

**Purpose:**
- **Caching:** API response caching, session data, rate limit counters.
- **Queue:** Redis Streams for background job processing (document ingestion, webhook delivery, analytics writes).
- **Pub/Sub:** Real-time event distribution for WebSocket scaling across multiple server instances.

**Why Redis over SQS/RabbitMQ for queues:** Redis Streams provide persistent, consumer-group-based message processing. One service (Redis) handles caching, queuing, and pub/sub, reducing infrastructure surface area.

### 2.7 Authentication: Clerk

**Chosen over:** Auth0, Lucia, custom

**Why Clerk:**
- **Pre-built UI components** (sign-in, sign-up, user profile, organization management) that match our React/Next.js stack. Saves 2-3 weeks of auth UI development.
- **Organizations** (workspaces) are a first-class concept, mapping directly to our workspace model.
- **Multi-factor auth, OAuth (Google, GitHub), magic links** out of the box -- all required by the PRD.
- **JWT + session management** with short-lived tokens (matches our 15-min access token requirement).
- **Backend middleware** for NestJS via `@clerk/backend`.
- **Pricing:** Free tier covers MVP needs (10K MAU). Paid tiers are predictable.
- **Webhook events** for user/org lifecycle events that sync with our database.

**Why not Auth0:** More expensive at scale, more complex configuration, enterprise-focused UI that is harder to customize. Clerk's developer experience is materially better for a product team shipping fast.

**Why not Lucia:** Lucia is a library, not a service. It provides session management primitives but requires building every auth flow (OAuth, email verification, password reset, MFA) from scratch. The PRD timeline does not allow this.

**Why not custom:** Building auth from scratch is a 4-6 week project that adds zero product differentiation. Auth is infrastructure, not a feature.

### 2.8 Real-time: Native WebSocket (via NestJS Gateway) + Server-Sent Events

**Approach:**
- **WebSocket** for bidirectional real-time communication in the chat widget and visual builder live preview.
- **SSE (Server-Sent Events)** for streaming LLM token responses from the API. SSE is simpler for unidirectional streams and works through CDNs/proxies without special configuration.
- **Redis Pub/Sub** for distributing WebSocket messages across multiple API server instances (horizontal scaling).

**Why not Socket.IO:** Socket.IO adds 40KB to the client bundle and includes features (automatic reconnection, multiplexing, rooms) that we can implement more efficiently with native WebSocket + a thin wrapper. The widget must be as small as possible (<50KB total).

### 2.9 Hosting: AWS (ECS Fargate + RDS + ElastiCache + S3 + CloudFront)

**Primary region:** us-east-1 (MVP is US-only per PRD)

**Why AWS:**
- **Broadest service catalog** for future needs (SQS, Lambda, SES, CloudWatch, IAM).
- **RDS PostgreSQL** with automated backups, failover, and pgvector support.
- **ECS Fargate** for the API server -- containerized without managing EC2 instances. Auto-scaling based on CPU/memory.
- **S3** for file storage (knowledge base documents, widget assets).
- **CloudFront** as CDN for the widget script and static assets.
- **ElastiCache Redis** or **Upstash** (serverless Redis) for cache/queue.

**Frontend hosting:** Vercel for the Next.js dashboard. Vercel's preview deployments, edge caching, and Next.js optimization are worth the cost. The API remains on AWS.

**Why not fully serverless (Lambda):** The API server manages WebSocket connections, background job processing, and in-memory caches. Lambda's cold start latency (1-3s) and 15-minute execution limit make it unsuitable for the primary API. We use Fargate for always-on containers with serverless operational simplicity.

**Why not GCP/Azure:** AWS has the largest ecosystem of managed services and the team has existing AWS expertise. Cloud-agnostic design (via Terraform) preserves the option to migrate.

### 2.10 Monorepo Tool: Turborepo

**Chosen over:** Nx, pnpm workspaces only

**Why Turborepo:**
- **Remote caching** -- build artifacts are cached and shared across CI and developer machines. On a team of 5+, this saves 30-60% of CI time.
- **Task orchestration** -- `turbo run build` respects dependency graph (build `shared` before `api` and `web`).
- **Minimal configuration** -- a single `turbo.json` defines the pipeline. No plugins, no generators, no custom DSL.
- **pnpm workspaces underneath** -- Turborepo uses pnpm for package management, getting pnpm's strict dependency resolution and disk-efficient storage.

**Why not Nx:** Nx is more powerful (code generation, project graph visualization, module boundaries) but also more complex. For a team building a new product, Turborepo's simplicity gets us moving faster. We can migrate to Nx later if we need its features.

**Why not pnpm workspaces only:** pnpm workspaces lack task orchestration and caching. Running `pnpm -r run build` rebuilds everything every time. On a monorepo with 7+ packages, this becomes slow quickly.

### 2.11 Testing Frameworks

| Layer | Framework | Rationale |
|-------|-----------|-----------|
| Unit tests | **Vitest** | Faster than Jest, native ESM and TypeScript support, compatible API. |
| API integration tests | **Vitest + Supertest** | Test NestJS controllers with real HTTP requests against test database. |
| Frontend component tests | **Vitest + React Testing Library** | Test components in jsdom; avoid Playwright overhead for component logic. |
| E2E tests | **Playwright** | Cross-browser testing for the dashboard and widget. Visual regression testing. |
| SDK tests | **Vitest** | Unit tests for SDK internals. Integration tests against mock LLM server. |
| Load tests | **k6** | JavaScript-based load testing scripts. Test WebSocket and HTTP under load. |

### 2.12 CI/CD: GitHub Actions

**Pipeline stages:**
1. **Lint + Type Check** -- `turbo run lint typecheck` (parallel across packages)
2. **Unit + Integration Tests** -- `turbo run test` (parallel, with PostgreSQL and Redis service containers)
3. **Build** -- `turbo run build` (with remote cache)
4. **E2E Tests** -- Playwright against preview deployment
5. **Deploy** -- push to ECR, update ECS task definition (staging auto-deploy, production manual gate)

---

## 3. Monorepo Structure

```
zenagent/
  turbo.json                    # Turborepo pipeline configuration
  pnpm-workspace.yaml           # Workspace definitions
  package.json                  # Root scripts, shared devDependencies
  .github/
    workflows/
      ci.yml                    # CI pipeline
      deploy-staging.yml        # Staging deploy
      deploy-production.yml     # Production deploy (manual trigger)
  packages/
    shared/                     # @zenagent/shared
      src/
        types/                  # Shared TypeScript interfaces and types
          agent.ts              # AgentConfig, AgentVersion, etc.
          conversation.ts       # Conversation, Message types
          channel.ts            # ChannelConfig, ChannelType
          knowledge-base.ts     # KnowledgeBase, Document, Chunk
          marketplace.ts        # Template, TemplateCategory
          user.ts               # User, Workspace, Membership
          api.ts                # API request/response types
        constants/              # Shared constants (roles, statuses, limits)
        utils/                  # Pure utility functions
        validation/             # Zod schemas shared between client and server
      package.json
      tsconfig.json

    db/                         # @zenagent/db
      src/
        schema/                 # Drizzle schema definitions
          users.ts
          workspaces.ts
          agents.ts
          conversations.ts
          knowledge-bases.ts
          webhooks.ts
          marketplace.ts
          audit-logs.ts
          api-keys.ts
        migrations/             # SQL migration files (generated by drizzle-kit)
        seed/                   # Seed data for development and testing
        index.ts                # Drizzle client export
      drizzle.config.ts         # Drizzle Kit configuration
      package.json

    sdk/                        # @zenagent/sdk (published to npm)
      src/
        core/
          agent.ts              # Agent class and execution logic
          config.ts             # AgentConfig type and validation
          tool.ts               # Tool definition and execution
          memory.ts             # Memory strategies (sliding-window, summary, full)
        providers/
          base.ts               # LLMProvider interface
          openai.ts             # OpenAI adapter
          anthropic.ts          # Anthropic adapter
          google.ts             # Google AI adapter
          gateway.ts            # Multi-provider gateway with fallback
        streaming/
          sse.ts                # SSE transport
          websocket.ts          # WebSocket transport
        client/
          api-client.ts         # Platform API client for deploy, logs, etc.
        cli/
          index.ts              # CLI entry point
          commands/
            init.ts             # zen init
            dev.ts              # zen dev
            deploy.ts           # zen deploy
            logs.ts             # zen logs
            rollback.ts         # zen rollback
            marketplace.ts      # zen marketplace publish
        index.ts                # Public API exports
      bin/
        zen.ts                  # CLI binary entry
      package.json
      tsconfig.json

    api/                        # @zenagent/api (NestJS backend)
      src/
        main.ts                 # Application bootstrap
        app.module.ts           # Root module
        modules/
          auth/                 # Clerk integration, guards, decorators
          agents/               # Agent CRUD, versions, deployment
          conversations/        # Conversation management, message handling
          knowledge-base/       # Document ingestion, chunking, retrieval
          channels/             # Channel adapters (web, Slack)
          webhooks/             # Webhook endpoint management
          marketplace/          # Template catalog, submission, install
          analytics/            # Metrics aggregation, conversation explorer
          workspaces/           # Workspace and team management
          llm-gateway/          # LLM provider routing, fallback, health
        runtime/
          agent-executor.ts     # Agent execution engine
          tool-executor.ts      # Tool invocation pipeline
          memory-manager.ts     # Server-side memory management
          streaming.ts          # SSE/WebSocket streaming manager
        common/
          guards/               # Auth guard, rate limit guard, workspace guard
          interceptors/         # Logging, timing, error transformation
          pipes/                # Validation pipes (Zod integration)
          filters/              # Exception filters
          decorators/           # Custom decorators (@CurrentUser, @Workspace)
        jobs/
          document-ingestion.ts # Background document processing
          webhook-delivery.ts   # Webhook event dispatch
          analytics-writer.ts   # Async analytics aggregation
        config/                 # Environment and app configuration
      test/
        e2e/                    # API integration tests
      package.json

    web/                        # @zenagent/web (Next.js dashboard)
      src/
        app/                    # Next.js App Router
          (auth)/               # Auth pages (sign-in, sign-up)
          (dashboard)/          # Authenticated dashboard layout
            agents/             # Agent list, detail, builder
            marketplace/        # Marketplace browse, detail
            analytics/          # Analytics dashboard, conversations
            settings/           # Workspace, team, API keys, billing
          api/                  # Next.js API routes (BFF pattern for some calls)
        components/
          ui/                   # Design system primitives (shadcn/ui based)
          agents/               # Agent-specific components
          builder/              # Visual builder components
          analytics/            # Chart and metric components
          marketplace/          # Template cards, detail views
          layout/               # Shell, sidebar, header
        hooks/                  # Custom React hooks
        lib/                    # Client utilities (API client, formatters)
        stores/                 # Zustand stores for client state
      public/                   # Static assets
      package.json

    widget/                     # @zenagent/widget (embeddable chat)
      src/
        components/
          ChatBubble.tsx        # Floating chat button
          ChatWindow.tsx        # Chat conversation panel
          MessageList.tsx       # Message rendering
          InputBar.tsx          # User input with file upload
        core/
          connection.ts         # WebSocket/SSE connection manager
          state.ts              # Widget state machine
          config.ts             # Widget configuration
          embed.ts              # Embed script entry point
        styles/
          widget.css            # Scoped CSS (shadow DOM or CSS modules)
      package.json              # Builds to a single JS bundle (<50KB gzipped)

    config/                     # @zenagent/config
      src/
        eslint/                 # Shared ESLint configuration
        typescript/             # Shared tsconfig bases
        vitest/                 # Shared Vitest configuration
      package.json
```

### Package Dependency Graph

```
shared  <----  db  <----  api
  ^             ^          |
  |             |          +----> runtime (agent execution)
  |             |
  +---  sdk     +---  web
  |
  +---  widget
```

- **shared** has zero dependencies on other packages; it is the foundation.
- **db** depends on shared (for types) and exports the Drizzle client and schema.
- **api** depends on shared and db; contains all server-side business logic.
- **sdk** depends on shared (for types); it is published independently to npm.
- **web** depends on shared (for types) and db (for Drizzle types in server components).
- **widget** depends on shared (minimal -- only message types); builds to a standalone script.
- **config** provides shared tooling configuration; all packages depend on it as a devDependency.

---

## 4. Database Schema

All tables use UUID primary keys, `created_at` and `updated_at` timestamps, and soft-delete where appropriate.

### 4.1 Drizzle Schema

```typescript
// packages/db/src/schema/users.ts
import { pgTable, uuid, text, timestamp, boolean } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  clerkId: text('clerk_id').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name'),
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// packages/db/src/schema/workspaces.ts
export const workspaces = pgTable('workspaces', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  clerkOrgId: text('clerk_org_id').unique(),
  plan: text('plan').notNull().default('free'), // free, pro, team, enterprise
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const memberships = pgTable('memberships', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  role: text('role').notNull().default('editor'), // owner, editor, viewer
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  uniqueMember: unique().on(table.userId, table.workspaceId),
}));

// packages/db/src/schema/agents.ts
import { pgTable, uuid, text, timestamp, jsonb, integer, boolean } from 'drizzle-orm/pg-core';

export const agents = pgTable('agents', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description'),
  status: text('status').notNull().default('draft'), // draft, active, inactive, archived
  activeVersionId: uuid('active_version_id'), // FK added after agent_versions table
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  uniqueSlug: unique().on(table.workspaceId, table.slug),
  workspaceIdx: index('idx_agents_workspace').on(table.workspaceId),
}));

export const agentVersions = pgTable('agent_versions', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  config: jsonb('config').notNull(), // Full AgentConfig snapshot
  toolDefinitions: jsonb('tool_definitions').notNull().default([]),
  channelConfig: jsonb('channel_config').notNull().default({}),
  knowledgeBaseSnapshot: jsonb('knowledge_base_snapshot'), // Reference to KB state
  deployedBy: uuid('deployed_by').references(() => users.id),
  commitMessage: text('commit_message'),
  status: text('status').notNull().default('inactive'), // active, inactive, rolling_back
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  uniqueVersion: unique().on(table.agentId, table.version),
  agentIdx: index('idx_agent_versions_agent').on(table.agentId),
}));

// packages/db/src/schema/conversations.ts
export const conversations = pgTable('conversations', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  channel: text('channel').notNull(), // web, slack, webhook
  channelConversationId: text('channel_conversation_id'), // External ID (e.g., Slack thread ts)
  endUserId: text('end_user_id'), // Anonymous or identified end user
  status: text('status').notNull().default('active'), // active, completed, failed, abandoned
  metadata: jsonb('metadata').default({}),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  agentIdx: index('idx_conversations_agent').on(table.agentId),
  workspaceIdx: index('idx_conversations_workspace').on(table.workspaceId),
  channelIdx: index('idx_conversations_channel').on(table.channel),
  startedAtIdx: index('idx_conversations_started_at').on(table.startedAt),
}));

export const messages = pgTable('messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  role: text('role').notNull(), // user, assistant, system, tool
  content: text('content').notNull(),
  toolCalls: jsonb('tool_calls'), // Array of tool call objects
  toolResults: jsonb('tool_results'), // Array of tool result objects
  metadata: jsonb('metadata').default({}), // Token counts, latency, provider used
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  conversationIdx: index('idx_messages_conversation').on(table.conversationId),
  createdAtIdx: index('idx_messages_created_at').on(table.createdAt),
}));

// packages/db/src/schema/knowledge-bases.ts
import { vector } from 'drizzle-orm/pg-core'; // pgvector support

export const knowledgeBases = pgTable('knowledge_bases', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  embeddingModel: text('embedding_model').notNull().default('text-embedding-3-small'),
  embeddingDimensions: integer('embedding_dimensions').notNull().default(1536),
  chunkSize: integer('chunk_size').notNull().default(1000),
  chunkOverlap: integer('chunk_overlap').notNull().default(200),
  totalDocuments: integer('total_documents').notNull().default(0),
  totalChunks: integer('total_chunks').notNull().default(0),
  totalSizeBytes: integer('total_size_bytes').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const documents = pgTable('documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  knowledgeBaseId: uuid('knowledge_base_id').notNull().references(() => knowledgeBases.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  storageKey: text('storage_key').notNull(), // S3 key
  status: text('status').notNull().default('pending'), // pending, processing, indexed, failed
  errorMessage: text('error_message'),
  chunkCount: integer('chunk_count').default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  kbIdx: index('idx_documents_kb').on(table.knowledgeBaseId),
}));

export const chunks = pgTable('chunks', {
  id: uuid('id').primaryKey().defaultRandom(),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  knowledgeBaseId: uuid('knowledge_base_id').notNull().references(() => knowledgeBases.id, { onDelete: 'cascade' }),
  content: text('content').notNull(),
  embedding: vector('embedding', { dimensions: 1536 }), // pgvector
  chunkIndex: integer('chunk_index').notNull(),
  metadata: jsonb('metadata').default({}), // page number, section, etc.
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  kbIdx: index('idx_chunks_kb').on(table.knowledgeBaseId),
  documentIdx: index('idx_chunks_document').on(table.documentId),
  // HNSW index for vector similarity search
  embeddingIdx: index('idx_chunks_embedding').using('hnsw', table.embedding.op('vector_cosine_ops')),
}));

// packages/db/src/schema/webhooks.ts
export const webhookEndpoints = pgTable('webhook_endpoints', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  triggerName: text('trigger_name').notNull(),
  url: text('url').notNull(), // Generated: /webhooks/<agent-id>/<trigger-name>
  secret: text('secret').notNull(), // HMAC signing secret (hashed)
  isActive: boolean('is_active').notNull().default(true),
  rateLimitPerMinute: integer('rate_limit_per_minute').notNull().default(100),
  ipAllowlist: jsonb('ip_allowlist').default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  agentTrigger: unique().on(table.agentId, table.triggerName),
}));

export const webhookEvents = pgTable('webhook_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  endpointId: uuid('endpoint_id').notNull().references(() => webhookEndpoints.id, { onDelete: 'cascade' }),
  payload: jsonb('payload').notNull(),
  headers: jsonb('headers').default({}),
  status: text('status').notNull().default('pending'), // pending, processing, success, failed, dead_letter
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  processedAt: timestamp('processed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  endpointIdx: index('idx_webhook_events_endpoint').on(table.endpointId),
  statusIdx: index('idx_webhook_events_status').on(table.status),
}));

// packages/db/src/schema/marketplace.ts
export const marketplaceTemplates = pgTable('marketplace_templates', {
  id: uuid('id').primaryKey().defaultRandom(),
  authorId: uuid('author_id').notNull().references(() => users.id),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description').notNull(),
  longDescription: text('long_description'), // Markdown
  category: text('category').notNull(), // support, sales, hr, ops, custom
  tags: jsonb('tags').notNull().default([]),
  config: jsonb('config').notNull(), // AgentConfig template
  toolDefinitions: jsonb('tool_definitions').notNull().default([]),
  sampleConversations: jsonb('sample_conversations').default([]),
  requiredIntegrations: jsonb('required_integrations').default([]),
  llmRequirements: jsonb('llm_requirements').default({}),
  iconUrl: text('icon_url'),
  installCount: integer('install_count').notNull().default(0),
  ratingSum: integer('rating_sum').notNull().default(0),
  ratingCount: integer('rating_count').notNull().default(0),
  status: text('status').notNull().default('pending'), // pending, approved, rejected, archived
  reviewNotes: text('review_notes'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  categoryIdx: index('idx_templates_category').on(table.category),
  statusIdx: index('idx_templates_status').on(table.status),
}));

export const templateInstalls = pgTable('template_installs', {
  id: uuid('id').primaryKey().defaultRandom(),
  templateId: uuid('template_id').notNull().references(() => marketplaceTemplates.id),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
  agentId: uuid('agent_id').notNull().references(() => agents.id), // The created agent
  installedBy: uuid('installed_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const templateRatings = pgTable('template_ratings', {
  id: uuid('id').primaryKey().defaultRandom(),
  templateId: uuid('template_id').notNull().references(() => marketplaceTemplates.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id),
  rating: integer('rating').notNull(), // 1-5
  review: text('review'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  uniqueRating: unique().on(table.templateId, table.userId),
}));

// packages/db/src/schema/api-keys.ts
export const apiKeys = pgTable('api_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  name: text('name').notNull(),
  keyHash: text('key_hash').notNull().unique(), // SHA-256 hash of the key
  keyPrefix: text('key_prefix').notNull(), // First 8 chars for identification (e.g., "za_live_")
  scope: text('scope').notNull().default('deploy'), // readonly, deploy, admin
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  workspaceIdx: index('idx_api_keys_workspace').on(table.workspaceId),
  keyHashIdx: index('idx_api_keys_hash').on(table.keyHash),
}));

// packages/db/src/schema/audit-logs.ts
export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  actorId: uuid('actor_id').references(() => users.id), // null for system actions
  actorType: text('actor_type').notNull().default('user'), // user, system, api_key
  action: text('action').notNull(), // e.g., agent.created, agent.deployed, member.invited
  resourceType: text('resource_type').notNull(), // agent, workspace, api_key, etc.
  resourceId: uuid('resource_id'),
  metadata: jsonb('metadata').default({}), // Action-specific details
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  workspaceIdx: index('idx_audit_logs_workspace').on(table.workspaceId),
  actionIdx: index('idx_audit_logs_action').on(table.action),
  createdAtIdx: index('idx_audit_logs_created_at').on(table.createdAt),
  resourceIdx: index('idx_audit_logs_resource').on(table.resourceType, table.resourceId),
}));

// packages/db/src/schema/llm-provider-keys.ts
export const llmProviderKeys = pgTable('llm_provider_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(), // openai, anthropic, google
  encryptedKey: text('encrypted_key').notNull(), // AES-256 encrypted
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  uniqueProvider: unique().on(table.workspaceId, table.provider),
}));
```

### 4.2 Entity Relationship Summary

```
users 1---* memberships *---1 workspaces
workspaces 1---* agents
workspaces 1---* api_keys
workspaces 1---* audit_logs
workspaces 1---* llm_provider_keys
agents 1---* agent_versions
agents 1---* conversations
agents 1---* webhook_endpoints
agents 1---1 knowledge_bases (1 KB per agent in MVP)
conversations 1---* messages
knowledge_bases 1---* documents
documents 1---* chunks (with pgvector embeddings)
webhook_endpoints 1---* webhook_events
marketplace_templates 1---* template_installs
marketplace_templates 1---* template_ratings
users 1---* marketplace_templates (as author)
```

---

## 5. API Design

Base URL: `https://api.zenagent.dev/v1`

All endpoints require authentication unless noted otherwise. Authentication is via Bearer token (Clerk JWT) or API key (`X-API-Key` header).

### 5.1 Authentication

Handled by Clerk. The API server validates Clerk JWTs and resolves workspace context.

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| POST | `/v1/auth/api-keys` | Create a new API key | JWT (owner/editor) |
| GET | `/v1/auth/api-keys` | List API keys for workspace | JWT (any role) |
| DELETE | `/v1/auth/api-keys/:id` | Revoke an API key | JWT (owner) |

### 5.2 Agents

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| POST | `/v1/agents` | Create a new agent | JWT/API-key (editor+) |
| GET | `/v1/agents` | List agents in workspace | JWT/API-key (viewer+) |
| GET | `/v1/agents/:id` | Get agent detail | JWT/API-key (viewer+) |
| PATCH | `/v1/agents/:id` | Update agent metadata | JWT/API-key (editor+) |
| DELETE | `/v1/agents/:id` | Archive agent (soft delete) | JWT/API-key (owner) |

**Request: POST /v1/agents**
```json
{
  "name": "Support Bot",
  "description": "Customer support agent",
  "config": {
    "systemPrompt": "You are a helpful support agent...",
    "llm": {
      "provider": "openai",
      "model": "gpt-4o",
      "temperature": 0.7,
      "maxTokens": 2048
    },
    "fallbackChain": [
      { "provider": "anthropic", "model": "claude-sonnet-4-20250514" },
      { "provider": "google", "model": "gemini-2.0-flash" }
    ],
    "memory": {
      "strategy": "sliding-window",
      "windowSize": 20
    },
    "tools": [
      {
        "name": "lookupOrder",
        "description": "Look up an order by ID",
        "parameters": {
          "type": "object",
          "properties": {
            "orderId": { "type": "string" }
          },
          "required": ["orderId"]
        },
        "endpoint": "https://api.example.com/orders/{orderId}"
      }
    ]
  }
}
```

**Response: 201 Created**
```json
{
  "id": "uuid",
  "name": "Support Bot",
  "slug": "support-bot",
  "description": "Customer support agent",
  "status": "draft",
  "activeVersionId": null,
  "workspaceId": "uuid",
  "createdAt": "2026-03-25T10:00:00Z",
  "updatedAt": "2026-03-25T10:00:00Z"
}
```

### 5.3 Agent Deployment and Versions

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| POST | `/v1/agents/:id/deploy` | Deploy agent (creates new version) | JWT/API-key (editor+) |
| GET | `/v1/agents/:id/versions` | List all versions | JWT/API-key (viewer+) |
| GET | `/v1/agents/:id/versions/:version` | Get specific version | JWT/API-key (viewer+) |
| POST | `/v1/agents/:id/rollback` | Rollback to a specific version | JWT/API-key (editor+) |

**Request: POST /v1/agents/:id/deploy**
```json
{
  "commitMessage": "Added order lookup tool",
  "config": { "...full AgentConfig..." }
}
```

**Response: 201 Created**
```json
{
  "id": "uuid",
  "agentId": "uuid",
  "version": 3,
  "status": "active",
  "commitMessage": "Added order lookup tool",
  "deployedBy": "uuid",
  "createdAt": "2026-03-25T10:05:00Z"
}
```

**Request: POST /v1/agents/:id/rollback**
```json
{
  "targetVersion": 2
}
```

### 5.4 Conversations

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| POST | `/v1/agents/:id/conversations` | Start a new conversation | JWT/API-key/Widget-token |
| POST | `/v1/conversations/:id/messages` | Send a message (returns streaming response) | JWT/API-key/Widget-token |
| GET | `/v1/conversations` | List conversations (filterable) | JWT/API-key (viewer+) |
| GET | `/v1/conversations/:id` | Get conversation with messages | JWT/API-key (viewer+) |
| PATCH | `/v1/conversations/:id` | Update conversation status | JWT/API-key (editor+) |

**Request: POST /v1/conversations/:id/messages**
```json
{
  "content": "What is the status of order #12345?",
  "stream": true
}
```

**Response: SSE stream**
```
event: token
data: {"content": "Let", "type": "text"}

event: token
data: {"content": " me", "type": "text"}

event: tool_call
data: {"name": "lookupOrder", "arguments": {"orderId": "12345"}}

event: tool_result
data: {"name": "lookupOrder", "result": {"status": "shipped", "tracking": "1Z999..."}}

event: token
data: {"content": "Your order", "type": "text"}

event: done
data: {"messageId": "uuid", "tokenUsage": {"input": 450, "output": 120}}
```

### 5.5 Knowledge Base

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| POST | `/v1/agents/:agentId/knowledge-base` | Create knowledge base | JWT/API-key (editor+) |
| GET | `/v1/agents/:agentId/knowledge-base` | Get knowledge base details | JWT/API-key (viewer+) |
| POST | `/v1/knowledge-bases/:id/documents` | Upload document (multipart) | JWT/API-key (editor+) |
| GET | `/v1/knowledge-bases/:id/documents` | List documents | JWT/API-key (viewer+) |
| DELETE | `/v1/knowledge-bases/:id/documents/:docId` | Delete document and chunks | JWT/API-key (editor+) |
| POST | `/v1/knowledge-bases/:id/documents/:docId/reindex` | Re-index a document | JWT/API-key (editor+) |
| POST | `/v1/knowledge-bases/:id/query` | Search knowledge base | JWT/API-key (viewer+) |

**Request: POST /v1/knowledge-bases/:id/documents**
```
Content-Type: multipart/form-data
file: <binary>
```

**Response: 202 Accepted** (processing happens async)
```json
{
  "id": "uuid",
  "name": "product-manual.pdf",
  "mimeType": "application/pdf",
  "sizeBytes": 2048000,
  "status": "processing",
  "createdAt": "2026-03-25T10:10:00Z"
}
```

### 5.6 Webhooks

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| POST | `/v1/agents/:id/webhooks` | Create webhook endpoint | JWT/API-key (editor+) |
| GET | `/v1/agents/:id/webhooks` | List webhooks for agent | JWT/API-key (viewer+) |
| PATCH | `/v1/agents/:id/webhooks/:whId` | Update webhook | JWT/API-key (editor+) |
| DELETE | `/v1/agents/:id/webhooks/:whId` | Delete webhook | JWT/API-key (editor+) |
| GET | `/v1/agents/:id/webhooks/:whId/events` | List recent events | JWT/API-key (viewer+) |
| POST | `/webhooks/:agentId/:triggerName` | Receive webhook (public) | HMAC signature |

### 5.7 Marketplace

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| GET | `/v1/marketplace/templates` | Browse templates (paginated, filterable) | JWT (any) |
| GET | `/v1/marketplace/templates/:slug` | Get template detail | JWT (any) |
| POST | `/v1/marketplace/templates/:id/install` | Install template to workspace | JWT (editor+) |
| POST | `/v1/marketplace/templates` | Submit a template | JWT (editor+) |
| POST | `/v1/marketplace/templates/:id/rate` | Rate a template | JWT (any) |

**Query params for GET /v1/marketplace/templates:**
```
?category=support&search=customer&sort=popular&page=1&limit=20
```

### 5.8 Analytics

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| GET | `/v1/analytics/overview` | Aggregate metrics | JWT/API-key (viewer+) |
| GET | `/v1/analytics/conversations` | Conversation time-series | JWT/API-key (viewer+) |
| GET | `/v1/analytics/errors` | Error log | JWT/API-key (viewer+) |

**Query params:**
```
?from=2026-03-01&to=2026-03-25&agentId=uuid&channel=web
```

**Response: GET /v1/analytics/overview**
```json
{
  "period": { "from": "2026-03-01", "to": "2026-03-25" },
  "totalConversations": 1250,
  "totalMessages": 8430,
  "uniqueUsers": 340,
  "avgMessagesPerConversation": 6.7,
  "avgResponseTimeMs": 890,
  "successRate": 0.94,
  "errorRate": 0.06,
  "byChannel": {
    "web": { "conversations": 800, "messages": 5200 },
    "slack": { "conversations": 450, "messages": 3230 }
  }
}
```

### 5.9 Workspaces

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| GET | `/v1/workspaces` | List user's workspaces | JWT |
| POST | `/v1/workspaces` | Create workspace | JWT |
| GET | `/v1/workspaces/:id` | Get workspace details | JWT (member) |
| PATCH | `/v1/workspaces/:id` | Update workspace | JWT (owner) |
| POST | `/v1/workspaces/:id/members` | Invite member | JWT (owner) |
| PATCH | `/v1/workspaces/:id/members/:userId` | Update member role | JWT (owner) |
| DELETE | `/v1/workspaces/:id/members/:userId` | Remove member | JWT (owner) |

### 5.10 LLM Provider Keys

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| POST | `/v1/settings/llm-keys` | Store LLM provider API key | JWT (owner) |
| GET | `/v1/settings/llm-keys` | List configured providers | JWT (editor+) |
| DELETE | `/v1/settings/llm-keys/:provider` | Remove provider key | JWT (owner) |

---

## 6. Component Architecture (Frontend)

### 6.1 Key Pages and Component Trees

```
<RootLayout>
  <ClerkProvider>
    <ThemeProvider>

      // Auth pages
      <SignInPage />
      <SignUpPage />

      // Dashboard layout
      <DashboardLayout>
        <Sidebar>
          <WorkspaceSwitcher />
          <NavItems />
        </Sidebar>
        <Header>
          <Breadcrumbs />
          <UserMenu />
        </Header>
        <Main>
          // Routes:

          <DashboardHome>
            <MetricCards />           // Total agents, conversations, users, error rate
            <QuickActions />          // Create Agent, View Marketplace, Invite
            <RecentActivity />        // Activity feed
          </DashboardHome>

          <AgentListPage>
            <AgentListHeader />       // Title, Create button, view toggle
            <AgentFilters />          // Status, channel filter
            <AgentGrid | AgentTable>  // Card or table view
              <AgentCard />           // Name, status, channels, stats
            </AgentGrid>
          </AgentListPage>

          <AgentDetailPage>
            <AgentDetailHeader />     // Name, status badge, deploy button
            <AgentTabs>
              <VisualBuilderTab>
                <BuilderSidebar />    // Config sections
                <BuilderCanvas />     // Active form
                <ChatPreview />       // Live preview
              </VisualBuilderTab>
              <CodeViewTab>
                <CodeEditor />        // Monaco editor, read-only generated code
              </CodeViewTab>
              <KnowledgeBaseTab>
                <UploadArea />        // Drag-drop upload
                <DocumentList />      // File list with status
              </KnowledgeBaseTab>
              <ChannelsTab>
                <ChannelList />       // Toggle switches per channel
                <ChannelConfigForm /> // Per-channel settings
              </ChannelsTab>
              <VersionsTab>
                <VersionTimeline />   // Version history with rollback
              </VersionsTab>
              <SettingsTab>
                <AgentSettings />     // Name, description, danger zone
              </SettingsTab>
            </AgentTabs>
          </AgentDetailPage>

          <MarketplacePage>
            <MarketplaceHeader />     // Search bar
            <CategoryNav />          // Category sidebar or tabs
            <TemplateGrid>
              <TemplateCard />        // Name, author, rating, installs
            </TemplateGrid>
          </MarketplacePage>

          <TemplateDetailPage>
            <TemplateHeader />        // Name, author, install button
            <TemplateDescription />   // Markdown
            <SampleConversation />    // Demo chat
            <TemplateReviews />       // Ratings and reviews
          </TemplateDetailPage>

          <AnalyticsPage>
            <DateRangePicker />
            <MetricCards />           // Conversations, messages, users, etc.
            <TimeSeriesCharts />      // Recharts line/bar charts
            <ConversationExplorer />  // Searchable conversation list
          </AnalyticsPage>

          <SettingsPage>
            <WorkspaceSettings />
            <TeamMembers />
            <ApiKeysManager />
            <LlmProviderKeys />
            <BillingSettings />       // Placeholder for MVP
          </SettingsPage>
        </Main>
      </DashboardLayout>
    </ThemeProvider>
  </ClerkProvider>
</RootLayout>
```

### 6.2 State Management

**Server state:** **TanStack Query (React Query) v5** for all API data fetching, caching, and mutations. This handles loading states, optimistic updates, cache invalidation, and background refetching.

**Client state:** **Zustand** for UI-only state (sidebar open/closed, theme preference, visual builder undo/redo stack, modal states). Zustand is chosen for its minimal API, lack of boilerplate, and TypeScript support. No Redux -- the complexity is not justified.

**Form state:** **React Hook Form + Zod** for the visual builder and settings forms. Zod schemas are shared with the backend (from `@zenagent/shared`) for consistent validation.

**URL state:** Next.js searchParams for filters, pagination, and date ranges. This makes analytics views shareable via URL.

### 6.3 Data Fetching Strategy

- **Server Components** for initial data loading on dashboard pages (agent list, analytics overview, marketplace browse). Data is fetched server-side and streamed to the client.
- **Client Components with TanStack Query** for interactive data (conversation explorer, real-time updates, paginated lists).
- **Optimistic updates** for agent CRUD operations (create, update, delete show immediately in UI, roll back on error).
- **WebSocket** for real-time updates in the chat preview and conversation explorer.

### 6.4 Design System

**shadcn/ui** as the component library foundation.

**Why shadcn/ui:**
- Copy-paste components (not a dependency) -- we own and customize every component.
- Built on Radix UI primitives -- accessible by default (WCAG 2.1 AA).
- Tailwind CSS styling -- consistent with our utility-first CSS approach.
- Dark mode built-in via CSS variables.
- Active community with regular updates.

**Additional UI libraries:**
- **Recharts** for analytics charts (time-series, bar charts, pie charts).
- **Monaco Editor** (via `@monaco-editor/react`) for the code view tab.
- **React Flow** for the visual builder canvas (Phase 2 node-based editor; Phase 1 uses form-based builder).
- **Sonner** for toast notifications.
- **cmdk** for command palette (Cmd+K).

---

## 7. Agent Runtime Architecture

### 7.1 Execution Model

For MVP, agents execute **in-process** within the NestJS API server. Each message request spawns an async execution context with configurable timeouts (default 60s) and memory limits.

```
Client Request (message)
        |
        v
+------------------+
| API Controller   |  Validates auth, resolves agent + conversation
+--------+---------+
         |
         v
+------------------+
| Agent Executor   |  Orchestrates the execution loop
+--------+---------+
         |
    +----+----+
    |         |
    v         v
+--------+ +--------+
| Memory | | LLM    |   Memory loads context; LLM Gateway routes request
| Manager| | Gateway|
+--------+ +---+----+
               |
          +----+----+
          |         |
          v         v
     +--------+ +--------+
     | OpenAI | |Anthropic|  Provider adapters normalize request/response
     +--------+ +--------+
               |
               v
        +------+------+
        | Tool        |  If LLM returns tool calls
        | Executor    |
        +------+------+
               |
               v (loop back to LLM with tool results)
```

**Execution loop (ReAct pattern):**
1. Load conversation memory (per configured strategy).
2. If knowledge base is attached, retrieve relevant chunks (RAG).
3. Build LLM request: system prompt + memory + RAG context + user message.
4. Send to LLM Gateway.
5. If response contains tool calls: execute tools, add results, go to step 3.
6. If response is text: stream to client, persist message, update analytics.
7. Max iterations: 10 (configurable). Circuit-break if the agent is stuck in a tool loop.

### 7.2 LLM Gateway

```typescript
// Simplified interface
interface LLMGateway {
  chat(request: ChatRequest, config: GatewayConfig): AsyncIterable<ChatEvent>;
}

interface GatewayConfig {
  primary: ProviderConfig;
  fallbackChain: ProviderConfig[];
  timeout: number;           // Per-request timeout (default 30s)
  retries: number;           // Retries before failover (default 1)
  circuitBreaker: {
    failureThreshold: 5,     // Failures before tripping
    resetTimeout: 30000,     // ms before half-open retry
  };
}
```

**Features:**
- **Provider abstraction:** Unified `ChatRequest`/`ChatEvent` types. Each provider adapter translates to/from provider-specific formats.
- **Streaming:** All providers return `AsyncIterable<ChatEvent>` for consistent streaming.
- **Fallback chain:** On primary failure (error or timeout), try next provider. Log failover events.
- **Circuit breaker:** Per-provider circuit breaker. Trip after N consecutive failures. Half-open after timeout. Prevents cascading failures.
- **Health monitoring:** Background health checks every 30s. Unhealthy providers are skipped in the fallback chain.
- **Token counting:** Pre-request token estimation to avoid exceeding model context limits. Post-response token tracking for analytics and billing.

### 7.3 Tool Execution Pipeline

```
LLM returns tool_call
        |
        v
+-------------------+
| Validate inputs   |  Zod schema validation
| against schema    |
+--------+----------+
         |
         v
+-------------------+
| Resolve endpoint  |  HTTP call, internal function, or SDK-defined tool
+--------+----------+
         |
         v
+-------------------+
| Execute with      |  Timeout: 10s per tool call
| timeout + sandbox |  No filesystem access, no network outside allowlist
+--------+----------+
         |
         v
+-------------------+
| Format result     |  Truncate if >4KB, add to conversation
+--------+----------+
         |
         v
Return to LLM
```

**Tool types:**
- **HTTP tools:** The platform makes an HTTP request to a configured endpoint. Supports path params, query params, headers, and JSON body. Configurable auth (Bearer, API key, custom header).
- **Built-in tools:** Platform-provided tools (e.g., knowledge base search, send email notification). Implemented in the API server.
- **SDK tools:** When deployed via SDK, tools are TypeScript functions bundled with the agent code. They execute in a sandboxed context within the agent runtime.

### 7.4 Memory Management

Three strategies, all operating on the `messages` table:

| Strategy | Behavior | Use Case |
|----------|----------|----------|
| `full` | Load all messages in conversation | Short conversations (<50 messages) |
| `sliding-window` | Load last N messages (default 20) | General-purpose, bounded cost |
| `summary` | Load summary of older messages + last N recent | Long conversations, context-sensitive |

**Summary strategy implementation:**
- When message count exceeds the window size, the oldest messages outside the window are summarized by an LLM call (using the cheapest configured model).
- The summary is stored as a special `system` message at the start of the conversation.
- Summaries are regenerated every N messages (configurable, default 20).

### 7.5 Streaming Architecture

```
Client                    API Server                  LLM Provider
  |                          |                            |
  |-- POST /messages ------->|                            |
  |   (stream: true)         |                            |
  |                          |-- ChatCompletion --------->|
  |                          |   (stream: true)           |
  |<-- SSE: token -----------|<-- chunk ------------------|
  |<-- SSE: token -----------|<-- chunk ------------------|
  |<-- SSE: tool_call -------|<-- tool_call --------------|
  |                          |                            |
  |                          |-- Execute tool             |
  |                          |                            |
  |                          |-- ChatCompletion --------->|
  |<-- SSE: token -----------|<-- chunk ------------------|
  |<-- SSE: done ------------|<-- done -------------------|
  |                          |                            |
  |                          |-- Persist message (async)  |
  |                          |-- Update analytics (async) |
```

SSE is used for the message endpoint because:
- It works over standard HTTP (no WebSocket upgrade needed).
- CDNs and proxies handle it natively.
- The client only needs to read; it does not send data during streaming.

WebSocket is reserved for the widget's bidirectional communication (typing indicators, connection status, multi-turn without new HTTP requests).

---

## 8. SDK Architecture

### 8.1 Package Structure

```
@zenagent/sdk
  src/
    core/
      agent.ts          # Agent class: define, configure, run
      config.ts         # AgentConfig type with Zod validation
      tool.ts           # defineTool() helper with typed params
      memory.ts         # Memory strategy types and helpers
    providers/
      base.ts           # LLMProvider interface
      openai.ts         # OpenAI adapter
      anthropic.ts      # Anthropic adapter
      google.ts         # Google AI adapter
      gateway.ts        # Multi-provider gateway (same code as server)
    streaming/
      sse.ts            # SSE client for consuming platform API streams
      websocket.ts      # WebSocket client
    client/
      api-client.ts     # Typed HTTP client for platform API
      auth.ts           # API key authentication
    cli/
      commands/         # CLI command implementations
    index.ts            # Public API
```

### 8.2 Core Abstractions

```typescript
// Agent definition
import { defineAgent, defineTool } from '@zenagent/sdk';
import { z } from 'zod';

const lookupOrder = defineTool({
  name: 'lookupOrder',
  description: 'Look up an order by its ID',
  parameters: z.object({
    orderId: z.string().describe('The order ID'),
  }),
  execute: async ({ orderId }) => {
    const order = await fetch(`https://api.example.com/orders/${orderId}`);
    return order.json();
  },
});

const agent = defineAgent({
  name: 'support-bot',
  description: 'Customer support agent',
  systemPrompt: 'You are a helpful customer support agent...',
  llm: {
    provider: 'openai',
    model: 'gpt-4o',
    temperature: 0.7,
  },
  fallbackChain: [
    { provider: 'anthropic', model: 'claude-sonnet-4-20250514' },
  ],
  memory: { strategy: 'sliding-window', windowSize: 20 },
  tools: [lookupOrder],
  knowledgeBase: {
    sources: ['./docs/faq.md', './docs/policies.pdf'],
  },
  channels: {
    web: { greeting: 'Hi! How can I help?' },
    slack: { channels: ['#support'] },
  },
});

export default agent;
```

### 8.3 CLI Design

```bash
# Scaffold a new agent project
zen init my-agent
# Creates:
#   my-agent/
#     package.json         # @zenagent/sdk dependency
#     tsconfig.json
#     src/
#       agent.ts           # Agent definition template
#       tools/             # Custom tool definitions
#     .env.example         # API key placeholders
#     zen.config.ts        # Project configuration

# Start local development server
zen dev
# - Starts a local chat UI (http://localhost:3141)
# - Hot-reloads on file changes
# - Connects to real LLM providers (or mock with --mock flag)
# - Logs tool calls, token usage, and errors to terminal

# Deploy to ZenAgent cloud
zen deploy
# - Validates agent config
# - Bundles agent code and tools
# - Uploads to platform API
# - Creates a new version
# - Returns live URL and channel endpoints

# View production logs
zen logs
# - Streams logs from deployed agent in real-time
# - Filter: zen logs --level error --since 1h

# Rollback to a previous version
zen rollback 3
# - Activates version 3
# - Confirms with current vs target diff

# Publish to marketplace
zen marketplace publish
# - Validates template metadata
# - Submits for review
```

### 8.4 SDK-to-Platform Communication

When deployed via `zen deploy`:
1. The CLI bundles the agent's TypeScript source into a serialized `AgentConfig` JSON.
2. Tool function bodies are serialized (for HTTP tools, the endpoint config; for custom tools, the function is preserved as a string and executed in a sandboxed runtime on the platform).
3. The bundle is uploaded to `POST /v1/agents/:id/deploy`.
4. The platform stores the version and activates it.
5. Incoming messages are routed to the agent runtime, which deserializes the config and executes the agent loop.

For local development (`zen dev`):
- The agent runs entirely locally. The SDK's agent executor is the same code that runs on the server.
- LLM calls go directly to providers using the developer's API keys (from `.env`).
- No platform API dependency for local development.

---

## 9. Channel Architecture

### 9.1 Channel Adapter Pattern

```
                    Incoming Message
                          |
         +----------------+----------------+
         |                |                |
    +----v----+     +-----v-----+    +-----v-----+
    | Web     |     | Slack     |    | Webhook   |
    | Adapter |     | Adapter   |    | Adapter   |
    +---------+     +-----------+    +-----------+
         |                |                |
         v                v                v
    +----------------------------------------+
    | Message Normalizer                     |
    | Converts to unified InternalMessage    |
    +-------------------+--------------------+
                        |
                        v
    +-------------------+--------------------+
    | Agent Executor                         |
    | (provider-agnostic processing)         |
    +-------------------+--------------------+
                        |
                        v
    +----------------------------------------+
    | Response Formatter                     |
    | Converts from InternalMessage to       |
    | channel-specific format                |
    +-------------------+--------------------+
         |                |                |
    +----v----+     +-----v-----+    +-----v-----+
    | Web     |     | Slack     |    | Webhook   |
    | Format  |     | Block Kit |    | JSON      |
    +---------+     +-----------+    +-----------+
```

### 9.2 Normalized Message Type

```typescript
interface InternalMessage {
  id: string;
  conversationId: string;
  channel: ChannelType;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  attachments?: Attachment[];
  metadata: {
    channelMessageId?: string; // e.g., Slack message ts
    endUserId?: string;
    endUserName?: string;
    threadId?: string;
  };
  timestamp: Date;
}

type ChannelType = 'web' | 'slack' | 'webhook';
```

### 9.3 Channel Adapter Interface

```typescript
interface ChannelAdapter {
  type: ChannelType;

  // Convert incoming platform-specific message to internal format
  normalizeIncoming(raw: unknown): InternalMessage;

  // Convert internal response to platform-specific format
  formatOutgoing(message: InternalMessage, config: ChannelConfig): unknown;

  // Send the formatted response to the channel
  send(formatted: unknown, context: ChannelContext): Promise<void>;

  // Validate channel configuration
  validateConfig(config: unknown): ChannelConfig;
}
```

### 9.4 Web Widget Adapter

- **Incoming:** WebSocket messages from the embedded widget. Normalized directly.
- **Outgoing:** Streaming SSE/WebSocket events with markdown content, typing indicators.
- **Auth:** Optional JWT for identified users; anonymous session ID for public agents.

### 9.5 Slack Adapter

- **Incoming:** Slack Events API (via HTTP POST to our endpoint). Slack Bolt SDK for event handling.
- **Processing:** Verify Slack request signature, parse event type (message, app_mention, slash command), extract thread context.
- **Outgoing:** Slack Block Kit format. Responses posted via `chat.postMessage` in threads.
- **Rate limiting:** Respect Slack's 1 message/second/channel limit. Queue responses if needed.

---

## 10. Knowledge Base / RAG Pipeline

### 10.1 Document Ingestion Flow

```
User uploads file
        |
        v
+-------------------+
| API Controller    |  Validate file type, size. Store to S3.
| (sync)            |  Create document record (status: pending).
+--------+----------+  Return 202 Accepted.
         |
         v
+-------------------+
| Redis Stream      |  Enqueue ingestion job.
| (async job)       |
+--------+----------+
         |
         v
+-------------------+
| Document Parser   |  Extract text from PDF, DOCX, CSV, etc.
| (per-format)      |  Uses: pdf-parse, mammoth, csv-parse.
+--------+----------+
         |
         v
+-------------------+
| Text Chunker      |  Recursive character splitting.
|                   |  Default: 1000 chars, 200 overlap.
+--------+----------+
         |
         v
+-------------------+
| Embedding Service |  Batch embed chunks via OpenAI API.
|                   |  text-embedding-3-small (1536 dims).
+--------+----------+
         |
         v
+-------------------+
| Vector Store      |  Insert chunks + embeddings into
| (pgvector)        |  chunks table. HNSW index auto-updates.
+--------+----------+
         |
         v
Update document status: "indexed"
Update knowledge base counters.
```

### 10.2 Chunking Strategy

**Default: Recursive character splitting**
- Split on paragraph boundaries (`\n\n`), then sentences (`. `), then words, then characters.
- Target chunk size: 1000 characters.
- Overlap: 200 characters (ensures no information is lost at boundaries).
- Metadata per chunk: document ID, chunk index, page number (for PDFs), section heading (if available).

**Configurable via SDK:**
```typescript
knowledgeBase: {
  chunkSize: 1500,
  chunkOverlap: 300,
  splitters: ['paragraph', 'sentence'], // Custom splitting hierarchy
}
```

### 10.3 Embedding Pipeline

- **Default model:** OpenAI `text-embedding-3-small` (1536 dimensions, $0.02/1M tokens).
- **Batch processing:** Chunks are embedded in batches of 100 to minimize API calls.
- **Rate limiting:** Respect OpenAI rate limits (3000 RPM for embedding endpoint).
- **Retry logic:** Exponential backoff on 429/500 errors.
- **Future:** Support for alternative embedding models (Cohere, local models) via the same provider adapter pattern.

### 10.4 Retrieval and Injection

```
User message arrives
        |
        v
+-------------------+
| Embed user query  |  Same embedding model as indexing.
+--------+----------+
         |
         v
+-------------------+
| Vector search     |  cosine similarity via pgvector.
| (pgvector)        |  SELECT * FROM chunks
|                   |  ORDER BY embedding <=> $query_embedding
|                   |  LIMIT K (default 5)
+--------+----------+
         |
         v
+-------------------+
| Relevance filter  |  Discard chunks below similarity threshold (0.7).
+--------+----------+
         |
         v
+-------------------+
| Context injection |  Prepend retrieved chunks as system message:
|                   |  "Use the following context to answer:
|                   |   [chunk 1 content] (Source: doc.pdf, p.3)
|                   |   [chunk 2 content] (Source: faq.md, s.2)
|                   |   ..."
+--------+----------+
         |
         v
Send to LLM with augmented context
```

**Source citations:** The system prompt instructs the LLM to reference sources using the metadata attached to each chunk. The response formatter detects citation markers and converts them to structured source references in the API response.

---

## 11. Security Architecture

### 11.1 Authentication Flow

```
Browser                    Clerk                    API Server
  |                          |                          |
  |-- Sign in (email/OAuth)->|                          |
  |<-- Session + JWT --------|                          |
  |                          |                          |
  |-- API request + JWT -----|----> Verify JWT -------->|
  |                          |     (Clerk public key)   |
  |                          |<---- User + Org context --|
  |<-- Response -------------|                          |
```

**JWT handling:**
- Access token: 15 minute expiry, stored in httpOnly cookie (web) or Authorization header (API/SDK).
- Refresh token: 7 day expiry, handled by Clerk SDK transparently.
- Token verification: Clerk's JWKS endpoint; public keys are cached in-memory.

**API key authentication:**
- API keys are generated as `za_live_` + 32 random bytes (base62 encoded).
- Only the SHA-256 hash is stored in the database.
- The full key is displayed once at creation and never again.
- Keys are scoped: `readonly` (read APIs only), `deploy` (read + deploy), `admin` (all operations).
- Keys include the workspace ID in their payload (after lookup by hash).

### 11.2 API Key Management

```typescript
// Key generation
const rawKey = `za_live_${generateRandomBase62(32)}`;
const keyHash = sha256(rawKey);
const keyPrefix = rawKey.substring(0, 12); // "za_live_XXXX"

// Storage
await db.insert(apiKeys).values({
  workspaceId,
  createdBy: userId,
  name: "Production deploy key",
  keyHash,
  keyPrefix,
  scope: 'deploy',
});

// Return raw key to user (only time it is shown)
return { key: rawKey, prefix: keyPrefix };

// Verification on request
const incomingHash = sha256(request.headers['x-api-key']);
const apiKey = await db.select().from(apiKeys)
  .where(eq(apiKeys.keyHash, incomingHash))
  .where(isNull(apiKeys.revokedAt));
```

### 11.3 Tenant Isolation

Every database query is scoped to the current workspace. This is enforced at multiple levels:

1. **NestJS Guard:** `WorkspaceGuard` extracts workspace context from the JWT or API key and attaches it to the request.
2. **Repository layer:** All repository methods require `workspaceId` as a parameter. There is no method to query across workspaces.
3. **Database indexes:** Composite indexes on `(workspace_id, ...)` ensure queries are efficient and naturally scoped.
4. **S3 storage:** Files are stored under `s3://zenagent-files/{workspaceId}/...` prefix. IAM policies restrict access by prefix.
5. **Vector search:** Knowledge base queries include `WHERE knowledge_base_id = $kbId` before the vector similarity search, ensuring no cross-tenant retrieval.

### 11.4 Data Encryption

| Data | At Rest | In Transit |
|------|---------|-----------|
| Database | AES-256 (RDS encryption) | TLS 1.3 |
| S3 files | AES-256 (SSE-S3) | TLS 1.3 |
| Redis | At-rest encryption (ElastiCache) | TLS 1.3 |
| LLM provider keys | AES-256-GCM (application-level, per-workspace key) | TLS 1.3 |
| API keys | SHA-256 hash (irreversible) | TLS 1.3 |
| User passwords | Managed by Clerk (bcrypt) | TLS 1.3 |

**LLM key encryption:** User-provided LLM API keys are encrypted using AES-256-GCM with a per-workspace encryption key. The workspace encryption key is derived from a master key stored in AWS Secrets Manager + the workspace ID. This ensures that even with database access, keys cannot be decrypted without the master key.

### 11.5 Rate Limiting Strategy

| Endpoint Category | Limit | Window | Key |
|-------------------|-------|--------|-----|
| Authentication | 10 req | 1 min | IP |
| API (standard) | 100 req | 1 min | API key or user ID |
| API (deploy) | 10 req | 1 min | API key or user ID |
| Chat messages | 30 req | 1 min | Conversation ID |
| Webhook ingress | 100 req | 1 min | Endpoint ID |
| File upload | 10 req | 1 min | User ID |
| Marketplace browse | 60 req | 1 min | User ID |

Implementation: Redis-based sliding window rate limiter. Returns `429 Too Many Requests` with `Retry-After` header. Cloudflare WAF provides the first layer of rate limiting at the edge.

### 11.6 Input Validation

- All API inputs validated with Zod schemas (via NestJS pipes).
- Parameterized queries only (Drizzle ORM enforces this).
- File uploads scanned for malware (ClamAV or AWS-native scanning) before processing.
- HTML/script content in user inputs is sanitized before storage and rendering.
- Webhook payloads validated against HMAC-SHA256 signature before processing.

---

## 12. Deployment Architecture

### 12.1 Infrastructure Diagram

```
                     Internet
                         |
                         v
              +---------------------+
              | Cloudflare          |
              | - CDN               |
              | - WAF               |
              | - DDoS Protection   |
              | - Rate Limiting     |
              +----------+----------+
                         |
            +------------+------------+
            |                         |
            v                         v
   +-----------------+      +------------------+
   | Vercel          |      | AWS ALB          |
   | (Next.js web)   |      | (API routing)    |
   | zenagent.dev    |      | api.zenagent.dev |
   +-----------------+      +--------+---------+
                                     |
                            +--------+---------+
                            |  ECS Fargate     |
                            |  Cluster         |
                            |                  |
                            |  +------------+  |
                            |  | API Service|  |  (2-4 tasks, auto-scaling)
                            |  | (NestJS)   |  |
                            |  +------+-----+  |
                            |         |        |
                            +---------+--------+
                                      |
                   +------------------+------------------+
                   |                  |                  |
                   v                  v                  v
          +--------+------+  +-------+-------+  +------+------+
          | RDS PostgreSQL|  | ElastiCache   |  | S3          |
          | (Multi-AZ)   |  | Redis         |  | (Files)     |
          | + pgvector    |  | (Single node  |  |             |
          |               |  |  MVP, cluster |  |             |
          |               |  |  later)       |  |             |
          +---------------+  +---------------+  +-------------+
```

### 12.2 CI/CD Pipeline

```
GitHub Push
     |
     v
+---------------------------+
| GitHub Actions Workflow   |
|                           |
| 1. Install (pnpm)        |
| 2. Lint + Type Check      |
|    (turbo run lint check)  |
| 3. Unit + Integration     |
|    Tests (turbo run test)  |
|    - PostgreSQL container  |
|    - Redis container       |
| 4. Build                   |
|    (turbo run build)       |
| 5. Docker Build + Push     |
|    (ECR)                   |
+-------------+-------------+
              |
   +----------+----------+
   |                      |
   v                      v
[main branch]        [feature branch]
   |                      |
   v                      v
+----------------+   +------------------+
| Deploy Staging |   | Preview Deploy   |
| (auto)         |   | (Vercel preview) |
+-------+--------+   +------------------+
        |
        v
+-------------------+
| E2E Tests         |
| (Playwright vs    |
|  staging)         |
+--------+----------+
         |
         v (manual approval gate)
+-------------------+
| Deploy Production |
| (ECS rolling)     |
+-------------------+
```

### 12.3 Environment Strategy

| Environment | Purpose | Infrastructure | Deploy Trigger |
|-------------|---------|----------------|----------------|
| **local** | Developer workstation | Docker Compose (PostgreSQL, Redis) | Manual |
| **preview** | PR review | Vercel preview (frontend), shared staging API | On PR |
| **staging** | Pre-production testing | Full AWS stack (smaller instances) | On merge to main |
| **production** | Live users | Full AWS stack (production-sized) | Manual approval |

### 12.4 Monitoring and Alerting

| Layer | Tool | Purpose |
|-------|------|---------|
| Application traces | **OpenTelemetry + Grafana Tempo** | Distributed tracing across API, agent runtime, external calls |
| Application metrics | **OpenTelemetry + Grafana/Prometheus** | Request latency, error rates, queue depth, active connections |
| Application logs | **Structured JSON + CloudWatch Logs** | Centralized log aggregation with PII redaction |
| Infrastructure | **AWS CloudWatch** | CPU, memory, disk, network for ECS, RDS, ElastiCache |
| Uptime | **Better Uptime or Checkly** | External endpoint monitoring, status page |
| Error tracking | **Sentry** | Frontend and backend error tracking with source maps |
| Alerting | **PagerDuty or Grafana Alerting** | On-call rotation, escalation policies |

**Key alerts:**
- API error rate > 5% for 5 minutes
- API p95 latency > 2s for 5 minutes
- LLM provider failure rate > 10%
- Database connection pool > 80% utilization
- Redis memory > 80%
- Queue depth > 1000 for 10 minutes
- Disk usage > 80%

---

## 13. Key Architecture Decision Records (ADRs)

### ADR-001: Modular Monolith over Microservices

**Decision:** Build as a modular monolith with well-defined module boundaries, not as microservices.

**Context:** The team needs to ship MVP in 14 weeks. The system has ~12 domain areas (auth, agents, conversations, knowledge base, channels, webhooks, marketplace, analytics, workspaces, LLM gateway, deployment, SDK API).

**Options considered:**
1. **Microservices from day one** -- separate services per domain, API gateway, service mesh.
2. **Modular monolith** -- single deployable with internal module boundaries.
3. **Serverless (Lambda per function)** -- individual functions for each API endpoint.

**Chosen: Modular monolith.**

**Rationale:**
- Microservices add 3-4 weeks of infrastructure overhead (service discovery, API gateway, distributed tracing, deployment pipelines per service) before any feature work begins.
- The team is small. A monolith reduces cognitive overhead -- one codebase, one deployment, one log stream.
- Module boundaries in NestJS are enforced at compile time. Extracting a module to a separate service later requires changing the transport layer, not the business logic.
- Serverless (Lambda) has cold start issues for WebSocket connections and long-running agent executions.

**Migration path:** When a module becomes a bottleneck (e.g., document ingestion needs independent scaling), extract it to a separate ECS service behind the same API gateway. The NestJS module becomes a NestJS microservice with minimal code changes.

---

### ADR-002: pgvector over Dedicated Vector Database

**Decision:** Use pgvector (PostgreSQL extension) for vector storage and similarity search in MVP.

**Context:** The knowledge base feature requires storing embeddings and performing similarity search. Options range from adding pgvector to our existing PostgreSQL to deploying a dedicated vector database.

**Options considered:**
1. **pgvector** -- PostgreSQL extension, HNSW indexing, co-located with relational data.
2. **Pinecone** -- Managed vector database, serverless, per-vector pricing.
3. **Qdrant** -- Open-source vector database, self-hosted or managed.

**Chosen: pgvector.**

**Rationale:**
- MVP scale is small: likely <1M vectors in the first year. pgvector with HNSW handles this comfortably with <50ms query latency.
- One database to operate, back up, and secure. No cross-service consistency issues between relational data and vector data.
- Zero additional cost.
- The `VectorStore` interface in the knowledge base module abstracts the storage backend. Swapping to Qdrant requires implementing one interface.

**Revisit when:** Vector count exceeds 5M, or advanced features (hybrid search, metadata filtering at scale) are needed.

---

### ADR-003: Drizzle ORM over Prisma

**Decision:** Use Drizzle ORM for database access.

**Context:** Need a TypeScript ORM that provides type safety, migration management, and good performance with PostgreSQL-specific features (pgvector, JSONB, partial indexes).

**Options considered:**
1. **Prisma** -- Most popular TypeScript ORM, code-generation-based, Rust query engine.
2. **Drizzle** -- SQL-like TypeScript ORM, zero runtime overhead, native pgvector support.
3. **Kysely** -- Type-safe SQL query builder (not a full ORM).

**Chosen: Drizzle.**

**Rationale:**
- Zero runtime engine. Prisma's Rust binary adds ~15ms cold start overhead and complicates Docker builds.
- SQL-like API means developers can reason about query performance by reading the code.
- First-class pgvector column types and operators.
- Schema defined in TypeScript (not a separate Prisma schema language), so it participates in the monorepo's type system directly.
- Migration files are plain SQL, reviewable and editable.

---

### ADR-004: Clerk for Authentication

**Decision:** Use Clerk as the authentication provider.

**Context:** The platform needs email/password auth, OAuth (Google, GitHub), magic links, organization management (workspaces), and eventually SSO/SAML. The PRD timeline is 14 weeks.

**Options considered:**
1. **Clerk** -- Managed auth with UI components, organizations, and MFA.
2. **Auth0** -- Enterprise auth provider, mature, expensive at scale.
3. **Lucia** -- Open-source session management library, build-your-own.
4. **Custom auth** -- Build from scratch with bcrypt, JWT, and OAuth libraries.

**Chosen: Clerk.**

**Rationale:**
- Pre-built React components (sign-in, sign-up, user profile, organization switcher) save 2-3 weeks of development.
- Organizations are a first-class concept, mapping directly to our workspace model.
- Webhook events for user/org lifecycle allow syncing with our database.
- Free tier (10K MAU) covers MVP needs.
- Migration path: if we outgrow Clerk, the `@clerk/backend` JWT verification can be replaced with any JWT issuer without changing the API server's auth guard logic.

---

### ADR-005: NestJS over Fastify Standalone

**Decision:** Use NestJS (with Fastify adapter) as the backend framework.

**Context:** The API server has 12+ route groups, WebSocket endpoints, background job processing, multiple auth strategies, and complex middleware chains. We need a framework that provides structure without sacrificing performance.

**Options considered:**
1. **NestJS** -- Opinionated, module-based, DI container, decorator-based.
2. **Fastify** -- Fast, plugin-based, less opinionated.
3. **Hono** -- Ultralight, edge-first, minimal.
4. **Express** -- Industry standard, slow, aging ecosystem.

**Chosen: NestJS with Fastify adapter.**

**Rationale:**
- Module system enforces domain boundaries that align with our modular monolith architecture.
- DI container makes testing straightforward (mock any service).
- Built-in WebSocket gateway, SSE support, guards, interceptors, and pipes cover all our cross-cutting concerns.
- OpenAPI generation from decorators keeps documentation in sync with code.
- Fastify adapter gives us Fastify's performance (2-3x Express) with NestJS's architecture.
- Largest TypeScript backend framework community; extensive documentation and examples.

---

### ADR-006: Next.js App Router for Dashboard

**Decision:** Use Next.js 15 with App Router for the dashboard frontend.

**Context:** The dashboard has data-heavy pages (analytics, conversation explorer, agent list), a visual builder requiring rich client-side interactivity, and public pages (marketplace) that benefit from SSR/SEO.

**Options considered:**
1. **Next.js App Router** -- RSC, Server Actions, SSR, ISR.
2. **Remix** -- Nested routing, progressive enhancement, data loading.
3. **Vite + React SPA** -- Client-only, fastest dev server.

**Chosen: Next.js App Router.**

**Rationale:**
- Server Components reduce JS shipped to client for data-heavy pages (analytics loads data server-side, streams HTML).
- Marketplace pages are server-rendered for SEO.
- Vercel deployment provides instant preview URLs, edge caching, and analytics.
- Largest ecosystem of compatible components and patterns.

**Trade-off:** App Router introduces complexity (server/client boundary management). Mitigated by clear conventions: pages are Server Components, interactive elements are explicitly `'use client'`.

---

### ADR-007: Turborepo for Monorepo Management

**Decision:** Use Turborepo with pnpm workspaces.

**Context:** 7+ packages need coordinated builds, testing, and deployment. CI time must stay under 10 minutes.

**Options considered:**
1. **Turborepo** -- Task orchestration + remote caching, minimal config.
2. **Nx** -- Full monorepo suite with generators, project graph, module boundaries.
3. **pnpm workspaces only** -- Package management without task orchestration.

**Chosen: Turborepo.**

**Rationale:**
- Remote caching reduces CI time by 40-60% after initial builds.
- Single `turbo.json` configuration file vs. Nx's multiple config files and plugins.
- pnpm underneath gives us strict dependency resolution and efficient disk usage.
- Simpler mental model for a new team than Nx's generator/plugin ecosystem.

---

### ADR-008: In-Process Agent Runtime for MVP

**Decision:** Agent execution runs in-process within the NestJS API server, not in separate containers or serverless functions.

**Context:** Agents need to execute tool calls, manage streaming, and maintain conversation state. The runtime must be performant and reliable.

**Options considered:**
1. **In-process** -- Agent executor runs in the API server's Node.js process.
2. **Separate containers** -- Each agent execution spawns a container.
3. **Serverless functions** -- Each agent message triggers a Lambda/Cloud Run invocation.

**Chosen: In-process.**

**Rationale:**
- Simplest deployment model. One service to deploy, monitor, and scale.
- No cold start latency (containers: 2-5s, Lambda: 1-3s).
- Shared connection pools for database, Redis, and LLM providers.
- Per-request timeout and memory limits prevent runaway executions.
- The bottleneck is LLM API latency (1-5s), not compute. Adding container orchestration overhead provides no benefit when the process is mostly waiting on I/O.

**Migration path:** If agent executions need isolation (e.g., customer code execution in Phase 2), extract the `AgentExecutor` to a separate worker service behind a message queue.

---

### ADR-009: SSE for LLM Streaming, WebSocket for Widget

**Decision:** Use SSE for streaming LLM responses from the API, and WebSocket for the chat widget's bidirectional communication.

**Context:** Agents stream token-by-token responses. The chat widget needs real-time bidirectional communication (typing indicators, connection status).

**Options considered:**
1. **SSE everywhere** -- Simple, HTTP-based, unidirectional.
2. **WebSocket everywhere** -- Bidirectional, persistent connection.
3. **Hybrid: SSE for API, WebSocket for widget** -- Best of both.

**Chosen: Hybrid.**

**Rationale:**
- SSE for API streaming works through CDNs and proxies without configuration. It is the standard for LLM streaming (OpenAI, Anthropic, and Google all use SSE).
- WebSocket for the widget enables typing indicators, connection heartbeat, and multi-turn conversations without repeated HTTP handshakes.
- The widget bundle stays small because native WebSocket is built into browsers (no library needed).

---

### ADR-010: Redis Streams for Background Jobs

**Decision:** Use Redis Streams for asynchronous job processing instead of a dedicated message queue.

**Context:** Background jobs include: document ingestion, webhook delivery, analytics aggregation, and notification dispatch. These jobs must be reliable, retryable, and observable.

**Options considered:**
1. **Redis Streams** -- Persistent, consumer groups, built into Redis.
2. **BullMQ** (Redis-based) -- Popular Node.js job queue library.
3. **AWS SQS** -- Managed message queue.
4. **RabbitMQ** -- Dedicated message broker.

**Chosen: BullMQ on Redis Streams.**

**Rationale:**
- BullMQ is the most mature Node.js job queue. It provides: named queues, delayed jobs, retries with backoff, rate limiting, job prioritization, and a dashboard (Bull Board).
- Built on Redis Streams, so it uses our existing Redis instance. No additional infrastructure.
- TypeScript-native with excellent type safety.
- SQS would be a separate service with different monitoring, pricing, and latency characteristics. Unnecessary for MVP scale.
- RabbitMQ is more infrastructure to manage than needed.

---

## Appendix A: Technology Version Matrix

| Technology | Version | Purpose |
|------------|---------|---------|
| TypeScript | 5.5+ | Language |
| Node.js | 22 LTS | Runtime |
| pnpm | 9.x | Package manager |
| Turborepo | 2.x | Monorepo task orchestration |
| Next.js | 15.x | Frontend framework |
| React | 19.x | UI library |
| NestJS | 11.x | Backend framework |
| Fastify | 5.x | HTTP server (NestJS adapter) |
| Drizzle ORM | 0.36+ | Database ORM |
| PostgreSQL | 16 | Database |
| pgvector | 0.7+ | Vector extension |
| Redis | 7.x | Cache, queue, pub/sub |
| BullMQ | 5.x | Job queue |
| Clerk | latest | Authentication |
| Zod | 3.x | Schema validation |
| TanStack Query | 5.x | Data fetching (frontend) |
| Zustand | 5.x | Client state |
| shadcn/ui | latest | UI components |
| Vitest | 2.x | Testing |
| Playwright | 1.x | E2E testing |
| OpenTelemetry | 1.x | Observability |
| Sentry | latest | Error tracking |
| Terraform | 1.x | Infrastructure as Code |
| GitHub Actions | - | CI/CD |

## Appendix B: Open Questions Resolved

| PRD Question | Decision | Rationale |
|-------------|----------|-----------|
| OQ-4: Vector DB | pgvector | See ADR-002 |
| OQ-5: Auth provider | Clerk | See ADR-004 |
| OQ-6: Hosting region | US-only (us-east-1) for MVP | Simplest, lowest cost. Multi-region in Phase 3. |

## Appendix C: Remaining Open Questions for Product

| Question | Impact on Architecture | Needed By |
|----------|----------------------|-----------|
| OQ-1: Pricing model | If usage-based, we need metering infrastructure (token counters, message counters per workspace). The analytics module is designed to support this. | Sprint 3 |
| OQ-3: Open-source SDK | If yes, SDK package moves to a separate public repo. No architecture change. | Sprint 1 |
| OQ-7: LLM key model | The `llm_provider_keys` table supports user-provided keys. Platform-managed keys would use a shared pool with per-workspace metering. Both are architecturally supported. | Sprint 1 |
