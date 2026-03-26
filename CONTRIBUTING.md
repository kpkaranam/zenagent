# Contributing to ZenAgent

Thank you for your interest in contributing to ZenAgent! This guide will help you get started.

## Code of Conduct

By participating in this project, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md).

## How to Contribute

### Reporting Bugs

1. Check [existing issues](https://github.com/kpkaranam/zenagent/issues) to avoid duplicates
2. Create a new issue using the **Bug Report** template
3. Include:
   - Steps to reproduce
   - Expected behavior
   - Actual behavior
   - Environment (Node.js version, OS, browser)
   - Screenshots or logs if applicable

### Suggesting Features

1. Check [existing issues](https://github.com/kpkaranam/zenagent/issues) and the [Roadmap](README.md#roadmap)
2. Create a new issue using the **Feature Request** template
3. Describe the use case, not just the solution

### Submitting Code

#### Setup

```bash
# Fork and clone
git clone https://github.com/<your-username>/zenagent.git
cd zenagent

# Install dependencies
pnpm install

# Start infrastructure
docker compose up -d

# Set up database
cp .env.example .env
pnpm --filter @zenagent/db db:push
pnpm --filter @zenagent/db db:seed

# Verify everything works
pnpm test
pnpm build
```

#### Development Workflow

1. **Create a branch** from `main`:
   ```bash
   git checkout -b feat/my-feature
   # or: fix/bug-description, docs/update-guide, test/add-coverage
   ```

2. **Write tests first** (TDD is our standard):
   ```bash
   # Run tests in watch mode
   pnpm --filter @zenagent/api test -- --watch
   ```

3. **Implement your changes** following the existing code patterns

4. **Verify everything passes**:
   ```bash
   pnpm test        # All tests pass
   pnpm lint        # No lint errors
   pnpm typecheck   # No type errors
   pnpm build       # Build succeeds
   ```

5. **Commit with conventional commits**:
   ```bash
   git commit -m "feat(agents): add batch deployment support"
   ```

6. **Push and open a PR**:
   ```bash
   git push origin feat/my-feature
   ```

#### Commit Convention

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <description>

[optional body]
```

| Type | Description |
|------|-------------|
| `feat` | New feature |
| `fix` | Bug fix |
| `docs` | Documentation only |
| `test` | Adding or updating tests |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `perf` | Performance improvement |
| `chore` | Build process, dependency updates |
| `security` | Security improvements |

**Scopes**: `sdk`, `api`, `web`, `widget`, `db`, `shared`, `config`, `infra`, `ci`

#### Pull Request Guidelines

- Keep PRs focused — one feature or fix per PR
- Include tests for new functionality
- Update documentation if your change affects the public API
- Fill out the PR template completely
- Link to the relevant issue(s)
- Ensure CI passes before requesting review

### Working with the Monorepo

```bash
# Run a command in a specific package
pnpm --filter @zenagent/api <command>
pnpm --filter @zenagent/sdk <command>

# Run across all packages (respects dependency order)
pnpm turbo run build
pnpm turbo run test

# Add a dependency to a specific package
pnpm --filter @zenagent/api add <package>

# Add a workspace dependency
pnpm --filter @zenagent/api add @zenagent/shared --workspace
```

### Package-Specific Guidelines

#### @zenagent/api (Backend)

- Follow NestJS module/controller/service pattern
- All endpoints must validate input with Zod
- All queries must scope by `workspaceId` (tenant isolation)
- Use the `AuditService` for write operations
- Write both unit tests (`.spec.ts`) and E2E tests (`test/e2e/`)

#### @zenagent/sdk (SDK)

- Zero native dependencies — must work in Node.js, Bun, and Deno
- All public API must be typed and documented
- Use Zod for runtime validation
- CLI commands use only Node.js built-ins (no heavy CLI frameworks)

#### @zenagent/web (Dashboard)

- Use shadcn/ui components from `components/ui/`
- Follow the App Router patterns (server components by default)
- Use `lib/api-client.ts` for API calls
- Dark mode must work for all new components

#### @zenagent/widget (Chat Widget)

- Bundle size budget: <50KB gzipped
- Use Shadow DOM for style isolation
- No external dependencies except React
- Must work on all modern browsers

## Getting Help

- Open a [Discussion](https://github.com/kpkaranam/zenagent/discussions) for questions
- Join the conversation in [Issues](https://github.com/kpkaranam/zenagent/issues)
- Tag maintainers for PR reviews

## Recognition

Contributors are recognized in our release notes. Significant contributions may be highlighted in the README.

Thank you for helping make ZenAgent better!
