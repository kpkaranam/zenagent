# ZenAgent
> Build ZenAgent — an AI agent platform similar to heylua.ai where users can build, deploy, and manage enterprise-grade AI agents. Features: TypeScript-based agent builder, multi-channel deployment (web, Slack, email, WhatsApp), event-driven automation, scheduled tasks, built-in security/compliance, no-code builder for non-technical users, and a marketplace for pre-built agent templates
Type: greenfield | Stack: Not specified

## Build & Test Commands
```bash
# Fill in your project's exact commands:
# npm install        # install dependencies
# npm run build      # build the project
# npm test           # run all tests
# npm run lint       # lint the codebase
```

## Agent Routing
- Research/brainstorming → deep-research-agent
- PRD/planning → planning-lead
- System design → architect-agent
- Code tasks → dev-lead (dispatches backend/frontend/fullstack agents)
- Quality/security → quality-lead
- Deployment/docs → ops-lead

## Critical Boundaries
- NEVER write application code directly — dispatch worker agents
- NEVER skip pipeline phases or advance without gate approval
- NEVER push to main/production without gate approval
- NEVER delete files — archive to .fishi/archive/ instead
- Read SOUL.md at session start for absolute boundaries

## Pipeline State
Read `.fishi/state/project.yaml` for current phase.
Use `/fishi-init` to start or resume the pipeline.
Detailed rules: `.claude/rules/pipeline.md`
Delegation guide: `.claude/rules/delegation.md`
Safety rules: `.claude/rules/safety.md`

## Conventions
- TDD is mandatory: write the test first, then the implementation.
- Conventional commits: `feat(scope): description`, `fix(scope): description`
- Run the full test suite before marking any task complete.
- Never add dependencies without documenting rationale in the PR description.
- Keep functions small, names descriptive, errors explicit — never swallow exceptions.
