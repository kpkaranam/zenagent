<p align="center">
  <h1 align="center">ZenAgent</h1>
  <p align="center">
    <strong>Build, deploy, and manage enterprise-grade AI agents</strong>
  </p>
  <p align="center">
    TypeScript SDK &bull; Visual Builder &bull; Multi-Channel &bull; RAG &bull; Marketplace
  </p>
  <p align="center">
    <a href="#quickstart">Quickstart</a> &bull;
    <a href="#features">Features</a> &bull;
    <a href="docs/getting-started.md">Documentation</a> &bull;
    <a href="CONTRIBUTING.md">Contributing</a> &bull;
    <a href="#license">License</a>
  </p>
</p>

---

ZenAgent is an open-source AI agent platform that lets developers and business users build, deploy, and manage AI agents through a **TypeScript-first SDK** or a **no-code visual builder**. Deploy agents to web widgets, Slack, email, WhatsApp, and webhooks from a single configuration.

## Why ZenAgent?

- **TypeScript-native**: Build agents in the language your team already knows
- **Visual Builder with Code Export**: Business users build visually, developers get clean TypeScript
- **Multi-channel from day one**: Web widget, Slack, webhooks — one agent, every channel
- **Built-in RAG**: Upload documents, automatic chunking and embedding, vector search
- **LLM Gateway**: Multi-provider routing (OpenAI, Anthropic, Google) with automatic failover
- **Agent Marketplace**: Discover and share pre-built agent templates
- **Enterprise-ready**: Auth, RBAC, audit logging, rate limiting, encryption

## Features

### For Developers (SDK + CLI)

```typescript
import { defineAgent, defineTool } from '@zenagent/sdk';
import { z } from 'zod';

const searchTool = defineTool({
  name: 'search-docs',
  description: 'Search the knowledge base',
  parameters: z.object({ query: z.string() }),
  handler: async ({ query }) => {
    // Your search logic here
    return results;
  },
});

export default defineAgent({
  name: 'support-bot',
  systemPrompt: 'You are a helpful customer support agent...',
  llm: {
    provider: 'anthropic',
    model: 'claude-sonnet-4-20250514',
    fallback: [{ provider: 'openai', model: 'gpt-4o' }],
  },
  tools: [searchTool],
  memory: { strategy: 'sliding-window', maxMessages: 20 },
});
```

```bash
# Create a new agent project
zen init my-agent

# Run locally with hot reload + chat UI
zen dev

# Deploy to ZenAgent cloud
zen deploy --message "v1.0: initial release"

# Tail production logs
zen logs --follow

# Publish to marketplace
zen marketplace publish
```

### For Business Users (Visual Builder)

Build agents without code using the drag-and-drop visual builder:

- Configure system prompts with variable injection
- Select LLM providers with cost indicators
- Add tools from a pre-built library or create custom ones
- Set up memory strategies and behavior settings
- Test with live preview
- Export as TypeScript or deploy directly

### Platform Features

| Feature | Description |
|---------|-------------|
| **Agent CRUD** | Create, version, deploy, rollback agents via API or dashboard |
| **Conversations** | Full conversation management with SSE streaming |
| **Knowledge Base / RAG** | Upload docs (PDF, TXT, MD, DOCX, CSV, JSON), auto-chunk, embed with pgvector |
| **Web Widget** | Embeddable chat widget with Shadow DOM isolation (<50KB gzipped) |
| **Slack Integration** | Bot responses, thread support, Block Kit formatting, slash commands |
| **Webhooks** | HMAC-signed endpoints for event-driven automation |
| **Analytics** | Conversations, response times, error tracking, channel breakdown |
| **Marketplace** | Browse, install, rate, and publish agent templates |
| **Security** | Clerk auth, API keys, LLM key encryption (AES-256-GCM), rate limiting |
| **Audit Logging** | Full audit trail with auto-logging interceptor |

## Architecture

```
zenagent/
  packages/
    shared/    # @zenagent/shared  — Types, constants, validation schemas
    db/        # @zenagent/db      — Drizzle ORM schema, migrations, seeds
    sdk/       # @zenagent/sdk     — TypeScript SDK + CLI (published to npm)
    api/       # @zenagent/api     — NestJS backend (Fastify adapter)
    web/       # @zenagent/web     — Next.js 15 dashboard + visual builder
    widget/    # @zenagent/widget  — Embeddable chat widget
    config/    # @zenagent/config  — Shared ESLint, TypeScript, Vitest config
```

### Tech Stack

| Layer | Technology |
|-------|-----------|
| **Language** | TypeScript 5.5+ (full-stack) |
| **Frontend** | Next.js 15 (App Router), shadcn/ui, Tailwind CSS |
| **Backend** | NestJS 11 (Fastify adapter) |
| **Database** | PostgreSQL 16 + pgvector (Drizzle ORM) |
| **Cache/Queue** | Redis 7 |
| **Auth** | Clerk |
| **LLM Providers** | OpenAI, Anthropic, Google AI |
| **Monorepo** | Turborepo + pnpm |
| **Testing** | Vitest, Playwright, k6 |
| **CI/CD** | GitHub Actions |
| **Infrastructure** | Docker, AWS (ECS Fargate, RDS, ElastiCache) |

## Quickstart

### Prerequisites

- **Node.js** 20+
- **pnpm** 9+
- **Docker** and Docker Compose
- API keys for at least one LLM provider (OpenAI, Anthropic, or Google)

### 1. Clone and Install

```bash
git clone https://github.com/kpkaranam/zenagent.git
cd zenagent
pnpm install
```

### 2. Set Up Environment

```bash
cp .env.example .env
# Edit .env with your API keys and Clerk credentials
```

### 3. Start Infrastructure

```bash
docker compose up -d
```

This starts PostgreSQL 16 (with pgvector) and Redis 7.

### 4. Set Up Database

```bash
pnpm --filter @zenagent/db db:push    # Apply schema
pnpm --filter @zenagent/db db:seed    # Seed sample data
```

### 5. Start Development

```bash
pnpm dev
```

- **Dashboard**: http://localhost:3000
- **API**: http://localhost:3001
- **API Health**: http://localhost:3001/v1/health

### Using the SDK

```bash
# Install the SDK globally
npm install -g @zenagent/sdk

# Create a new agent project
zen init my-first-agent
cd my-first-agent

# Start local dev server with chat UI
zen dev
# Open http://localhost:3737
```

## Project Structure

```
zenagent/
  packages/
    api/                    # NestJS backend
      src/
        modules/
          agents/           # Agent CRUD, versions, deployment
          conversations/    # Conversation management, SSE streaming
          knowledge-base/   # RAG pipeline (parse, chunk, embed, retrieve)
          channels/         # Web, Slack, webhook adapters
          marketplace/      # Template submission, browse, install, rate
          analytics/        # Data aggregation, time-series, errors
          workspaces/       # Workspace and team management
          auth/             # Clerk JWT, API keys
          llm-gateway/      # Multi-provider routing, key encryption
          webhooks/         # Webhook management and receiver
          audit/            # Audit logging service
        runtime/            # Server-side agent executor (ReAct loop)
        common/             # Guards, interceptors, filters, decorators
      test/
        e2e/                # End-to-end test suites
        load/               # k6 load testing scripts
        security/           # Security test suites

    sdk/                    # TypeScript SDK
      src/
        core/               # Agent, AgentConfig, Tool, Memory
        providers/          # OpenAI, Anthropic, Google, LLM Gateway
        streaming/          # SSE parser and transport
        client/             # Platform API client
        cli/                # zen init, dev, deploy, logs, rollback

    web/                    # Next.js dashboard
      src/
        app/(dashboard)/    # Dashboard pages (agents, marketplace, analytics, settings)
        components/
          builder/          # Visual builder panels
          agents/           # Agent-specific components
          analytics/        # SVG chart components
          ui/               # shadcn/ui design system
          onboarding/       # First-time user wizard

    widget/                 # Embeddable chat widget
      src/
        components/         # ChatBubble, ChatWindow, MessageList, InputBar
        core/               # Connection manager, state store, embed script

    db/                     # Database layer
      src/
        schema/             # 16 Drizzle table definitions
        seed/               # Development seed data + 12 marketplace templates

    shared/                 # Shared types and constants
    config/                 # Shared tooling configuration

  docs/                     # Platform documentation
  infrastructure/           # Terraform IaC stubs
  scripts/                  # Deployment and smoke test scripts
```

## Documentation

| Document | Description |
|----------|-------------|
| [Getting Started](docs/getting-started.md) | Platform onboarding guide |
| [Visual Builder Guide](docs/visual-builder.md) | No-code builder walkthrough |
| [Channels Guide](docs/channels.md) | Web widget, Slack, webhook setup |
| [Marketplace Guide](docs/marketplace.md) | Browse, install, publish templates |
| [Security Overview](docs/security.md) | Auth, encryption, compliance |
| [API Reference](packages/api/docs/api-reference.md) | Complete REST API documentation |
| [SDK Quickstart](packages/sdk/docs/quickstart.md) | 5-minute SDK tutorial |
| [SDK Guide](packages/sdk/docs/guide.md) | Comprehensive SDK documentation |
| [SDK API Reference](packages/sdk/docs/api.md) | SDK class and function reference |

## Development

### Commands

```bash
# Install dependencies
pnpm install

# Start all services in development mode
pnpm dev

# Build all packages
pnpm build

# Run all tests
pnpm test

# Lint all packages
pnpm lint

# Type check all packages
pnpm typecheck

# Database commands
pnpm --filter @zenagent/db db:generate   # Generate migrations
pnpm --filter @zenagent/db db:migrate    # Run migrations
pnpm --filter @zenagent/db db:seed       # Seed development data
pnpm --filter @zenagent/db db:reset      # Reset database
pnpm --filter @zenagent/db db:studio     # Open Drizzle Studio

# Run specific package
pnpm --filter @zenagent/api dev          # API only
pnpm --filter @zenagent/web dev          # Dashboard only
pnpm --filter @zenagent/widget dev       # Widget only

# Load testing
pnpm --filter @zenagent/api test:load

# Widget CDN build + size check
pnpm --filter @zenagent/widget build:cdn
pnpm --filter @zenagent/widget check-size
```

### Running Tests

```bash
# All tests
pnpm test

# Specific package
pnpm --filter @zenagent/sdk test
pnpm --filter @zenagent/api test

# Watch mode
pnpm --filter @zenagent/sdk test -- --watch

# Coverage
pnpm --filter @zenagent/api test -- --coverage
```

## Deployment

### Docker

```bash
# Build images
docker build -f Dockerfile.api -t zenagent-api .
docker build -f Dockerfile.web -t zenagent-web .

# Run with staging config
docker compose -f docker-compose.staging.yml up -d
```

### Production

See the [deployment guide](scripts/deploy.sh) and [Terraform stubs](infrastructure/terraform/) for AWS ECS deployment.

The GitHub Actions workflows handle:
- **CI** (`.github/workflows/ci.yml`): Lint, test, build on every PR
- **Staging** (`.github/workflows/deploy-staging.yml`): Auto-deploy to staging on merge to main
- **Production** (`.github/workflows/deploy-production.yml`): Manual deploy with approval gate

## Contributing

We welcome contributions! See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

### Quick Start for Contributors

1. Fork the repository
2. Create a feature branch: `git checkout -b feat/my-feature`
3. Make your changes following our [conventions](#conventions)
4. Write tests for new functionality
5. Run `pnpm test && pnpm lint && pnpm typecheck`
6. Commit with conventional commits: `git commit -m "feat(scope): description"`
7. Push and open a PR

### Conventions

- **Commits**: [Conventional Commits](https://www.conventionalcommits.org/) — `feat(scope):`, `fix(scope):`, `docs:`, `test:`, `chore:`
- **TDD**: Write tests first, then implementation
- **TypeScript**: Strict mode, no `any` without justification
- **Code style**: Prettier (auto-formatted), ESLint rules enforced in CI

## Roadmap

### Phase 2 (In Progress)
- [ ] 2-way sync (code ↔ visual builder)
- [ ] Email channel deployment
- [ ] WhatsApp channel deployment
- [ ] Scheduled tasks (cron)
- [ ] Advanced observability (cost tracking, traces)
- [ ] RBAC and SSO/SAML
- [ ] Marketplace revenue sharing

### Phase 3 (Planned)
- [ ] Microsoft Teams + SMS channels
- [ ] Multi-agent orchestration
- [ ] Self-hosted / on-premises edition
- [ ] SOC 2 Type II certification
- [ ] Custom / local LLM support
- [ ] A/B testing for agents
- [ ] White-label / embeddable

## License

This project is licensed under the [MIT License](LICENSE).

## Acknowledgements

Built with these excellent open-source projects:

- [NestJS](https://nestjs.com/) — Backend framework
- [Next.js](https://nextjs.org/) — Frontend framework
- [Drizzle ORM](https://orm.drizzle.team/) — TypeScript ORM
- [shadcn/ui](https://ui.shadcn.com/) — UI components
- [Turborepo](https://turbo.build/) — Monorepo tooling
- [pgvector](https://github.com/pgvector/pgvector) — Vector similarity search
- [Clerk](https://clerk.com/) — Authentication
- [Vitest](https://vitest.dev/) — Testing framework
