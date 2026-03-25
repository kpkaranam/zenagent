# Project Context — ZenAgent

## Overview
Build ZenAgent — an AI agent platform similar to heylua.ai where users can build, deploy, and manage enterprise-grade AI agents. Features: TypeScript-based agent builder, multi-channel deployment (web, Slack, email, WhatsApp), event-driven automation, scheduled tasks, built-in security/compliance, no-code builder for non-technical users, and a marketplace for pre-built agent templates

## Type
greenfield

## Tech Stack
- Language: TBD
- Framework: TBD

## Key Decisions
_None yet. Decisions will be logged as the project progresses._

## Current State
Phase: init
Sprint: 0

## Agent Memory
Each agent has personal persistent memory at `.fishi/memory/agents/{agent-name}.md`.
Agents should read their personal memory at session start and save important context during work.
Use `node .fishi/scripts/memory-manager.mjs` to read/write agent memories programmatically.
