# ZenAgent REST API Reference

Complete REST API documentation for the ZenAgent platform. All endpoints require authentication unless explicitly marked as public.

## Table of Contents

1. [Overview](#overview)
2. [Authentication](#authentication)
3. [Auth & API Keys](#auth--api-keys)
4. [Workspaces](#workspaces)
5. [Agents](#agents)
6. [Conversations](#conversations)
7. [Knowledge Bases](#knowledge-bases)
8. [Webhooks](#webhooks)
9. [Marketplace](#marketplace)
10. [Analytics](#analytics)
11. [LLM Keys](#llm-keys)
12. [Error Codes](#error-codes)

## Overview

**Base URL:** `https://api.zenagent.ai/v1`

**Content-Type:** `application/json`

**API Version:** 1.0

All timestamps are ISO-8601 formatted. All IDs are UUIDs unless otherwise stated.

## Authentication

The API supports two authentication methods:

### JWT (User Sessions)

For web dashboard and user-initiated requests, use JWT tokens issued by Clerk:

```http
Authorization: Bearer <jwt_token>
```

### API Keys (Server-to-Server)

For programmatic access, create an API key in your workspace settings:

```http
Authorization: Bearer <api_key>
```

Authentication is required for all endpoints except those marked `[Public]`.

---

## Auth & API Keys

### Clerk Webhook (Public)

Receives and syncs Clerk user and organization events.

**POST** `/auth/webhooks/clerk` [Public]

The endpoint receives Svix-signed webhook events from Clerk. Signature verification is performed automatically.

**Request Headers:**
- `svix-id`: Unique event ID
- `svix-timestamp`: ISO timestamp of event
- `svix-signature`: HMAC-SHA256 signature

**Request Body:** Raw webhook payload (varies by event type)

**Supported Events:**
- `user.created` — User account created in Clerk
- `user.updated` — User profile updated
- `organization.created` — Workspace/organization created

**Response:**
- `204 No Content` — Event processed successfully

**Example:**

```bash
curl -X POST https://api.zenagent.ai/v1/auth/webhooks/clerk \
  -H "svix-id: msg_xxx" \
  -H "svix-timestamp: 1234567890" \
  -H "svix-signature: v1,xxx" \
  -d '{"type":"user.created","data":{"id":"user_xxx",...}}'
```

---

### Create API Key

Create a new workspace API key for programmatic access.

**POST** `/auth/api-keys`

**Request Body:**

```json
{
  "name": "Production Deployment Key",
  "scope": "deploy",
  "expiresAt": "2025-12-31T23:59:59Z"
}
```

**Parameters:**
- `name` (string, required): Descriptive name for the key
- `scope` (string, default: "deploy"): Permission scope
- `expiresAt` (ISO-8601 string, optional): Expiration date

**Response:** `201 Created`

```json
{
  "id": "apikey_xyz123",
  "name": "Production Deployment Key",
  "scope": "deploy",
  "key": "zen_sk_prod_xxx_yyy_zzz",
  "workspaceId": "ws_abc",
  "createdAt": "2025-03-26T10:00:00Z",
  "expiresAt": "2025-12-31T23:59:59Z"
}
```

**Note:** The `key` field is returned only once. Store it securely.

---

### List API Keys

List all active API keys for the authenticated workspace.

**GET** `/auth/api-keys`

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "apikey_xyz123",
      "name": "Production Deployment Key",
      "scope": "deploy",
      "createdAt": "2025-03-26T10:00:00Z",
      "expiresAt": "2025-12-31T23:59:59Z",
      "revokedAt": null
    }
  ],
  "workspaceId": "ws_abc"
}
```

---

### Revoke API Key

Revoke an API key by ID.

**DELETE** `/auth/api-keys/{id}`

**Response:** `204 No Content`

---

## Workspaces

Workspaces are the top-level organization unit. Users can belong to multiple workspaces.

### Create Workspace

Create a new workspace. The authenticated user becomes the owner.

**POST** `/workspaces`

**Request Body:**

```json
{
  "name": "Acme Corp",
  "slug": "acme-corp"
}
```

**Parameters:**
- `name` (string, required): Workspace display name
- `slug` (string, optional): URL-safe identifier

**Response:** `201 Created`

```json
{
  "id": "ws_abc",
  "name": "Acme Corp",
  "slug": "acme-corp",
  "createdAt": "2025-03-26T10:00:00Z",
  "updatedAt": "2025-03-26T10:00:00Z"
}
```

---

### List Workspaces

List all workspaces the authenticated user belongs to.

**GET** `/workspaces`

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "ws_abc",
      "name": "Acme Corp",
      "slug": "acme-corp",
      "createdAt": "2025-03-26T10:00:00Z",
      "updatedAt": "2025-03-26T10:00:00Z"
    }
  ]
}
```

---

### Get Workspace

Retrieve workspace details by ID. User must be a member.

**GET** `/workspaces/{id}`

**Response:** `200 OK`

```json
{
  "id": "ws_abc",
  "name": "Acme Corp",
  "slug": "acme-corp",
  "createdAt": "2025-03-26T10:00:00Z",
  "updatedAt": "2025-03-26T10:00:00Z"
}
```

---

### Update Workspace

Update workspace name and/or slug. Requires owner or editor role.

**PATCH** `/workspaces/{id}`

**Request Body:**

```json
{
  "name": "Acme Corporation",
  "slug": "acme-corporation"
}
```

**Parameters:**
- `name` (string, optional): New workspace name
- `slug` (string, optional): New workspace slug

**Response:** `200 OK`

```json
{
  "id": "ws_abc",
  "name": "Acme Corporation",
  "slug": "acme-corporation",
  "createdAt": "2025-03-26T10:00:00Z",
  "updatedAt": "2025-03-26T10:35:00Z"
}
```

---

### List Workspace Members

List all members of a workspace.

**GET** `/workspaces/{id}/members`

**Response:** `200 OK`

```json
{
  "data": [
    {
      "userId": "user_123",
      "email": "alice@acme.com",
      "role": "owner",
      "joinedAt": "2025-03-26T10:00:00Z"
    },
    {
      "userId": "user_456",
      "email": "bob@acme.com",
      "role": "editor",
      "joinedAt": "2025-03-26T10:15:00Z"
    }
  ]
}
```

---

### Invite Member

Invite a user to the workspace by email. Requires owner or editor role.

**POST** `/workspaces/{id}/members`

**Request Body:**

```json
{
  "email": "charlie@acme.com",
  "role": "editor"
}
```

**Parameters:**
- `email` (string, required): User email address
- `role` (string, default: "editor"): Role (owner, editor, viewer)

**Response:** `201 Created`

```json
{
  "userId": "user_789",
  "email": "charlie@acme.com",
  "role": "editor",
  "joinedAt": "2025-03-26T10:45:00Z"
}
```

---

### Update Member Role

Change a member's role. Requires owner role.

**PATCH** `/workspaces/{id}/members/{userId}`

**Request Body:**

```json
{
  "role": "viewer"
}
```

**Parameters:**
- `role` (string, required): New role (owner, editor, viewer)

**Response:** `200 OK`

```json
{
  "workspaceId": "ws_abc",
  "userId": "user_789",
  "role": "viewer"
}
```

---

### Remove Member

Remove a member from the workspace. Requires owner role. Cannot remove the last owner.

**DELETE** `/workspaces/{id}/members/{userId}`

**Response:** `204 No Content`

---

## Agents

Agents are the core execution units. Each agent has a configuration, versions, and a deployment history.

### Create Agent

Create a new agent with an initial draft version.

**POST** `/agents`

**Request Body:**

```json
{
  "name": "Customer Support Bot",
  "description": "Handles customer inquiries",
  "config": {
    "systemPrompt": "You are a helpful customer support assistant.",
    "llm": {
      "provider": "openai",
      "model": "gpt-4o",
      "temperature": 0.7,
      "maxTokens": 2048
    },
    "memory": {
      "strategy": "sliding-window",
      "maxMessages": 20
    }
  }
}
```

**Response:** `201 Created`

```json
{
  "id": "agent_xyz",
  "workspaceId": "ws_abc",
  "name": "Customer Support Bot",
  "slug": "customer-support-bot",
  "description": "Handles customer inquiries",
  "status": "draft",
  "activeVersionId": "version_v1",
  "createdAt": "2025-03-26T10:00:00Z",
  "updatedAt": "2025-03-26T10:00:00Z"
}
```

---

### List Agents

List all agents in the authenticated workspace.

**GET** `/agents`

**Query Parameters:**
- `status` (string, optional): Filter by status (draft, active, inactive, archived)
- `search` (string, optional): Search by name
- `page` (number, default: 1): Page number
- `perPage` (number, default: 20): Results per page

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "agent_xyz",
      "workspaceId": "ws_abc",
      "name": "Customer Support Bot",
      "slug": "customer-support-bot",
      "description": "Handles customer inquiries",
      "status": "active",
      "activeVersionId": "version_v1",
      "createdAt": "2025-03-26T10:00:00Z",
      "updatedAt": "2025-03-26T10:30:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "perPage": 20,
    "total": 1
  }
}
```

---

### Get Agent

Retrieve an agent with its active version configuration.

**GET** `/agents/{id}`

**Response:** `200 OK`

```json
{
  "id": "agent_xyz",
  "workspaceId": "ws_abc",
  "name": "Customer Support Bot",
  "slug": "customer-support-bot",
  "description": "Handles customer inquiries",
  "status": "active",
  "activeVersionId": "version_v1",
  "createdAt": "2025-03-26T10:00:00Z",
  "updatedAt": "2025-03-26T10:30:00Z"
}
```

---

### Update Agent

Update agent metadata and/or configuration. Configuration changes automatically create a new version.

**PATCH** `/agents/{id}`

**Request Body:**

```json
{
  "name": "Advanced Support Bot",
  "description": "Enhanced customer support with ML",
  "config": {
    "systemPrompt": "You are an advanced support assistant with deep product knowledge.",
    "llm": {
      "provider": "openai",
      "model": "gpt-4o",
      "temperature": 0.5,
      "maxTokens": 4096
    }
  }
}
```

**Response:** `200 OK`

```json
{
  "id": "agent_xyz",
  "workspaceId": "ws_abc",
  "name": "Advanced Support Bot",
  "slug": "customer-support-bot",
  "description": "Enhanced customer support with ML",
  "status": "active",
  "activeVersionId": "version_v2",
  "createdAt": "2025-03-26T10:00:00Z",
  "updatedAt": "2025-03-26T10:45:00Z"
}
```

---

### Archive Agent

Soft-delete an agent by setting its status to 'archived'.

**DELETE** `/agents/{id}`

**Response:** `204 No Content`

---

### List Agent Versions

List all versions of an agent.

**GET** `/agents/{id}/versions`

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "version_v1",
      "agentId": "agent_xyz",
      "version": 1,
      "config": { ... },
      "status": "inactive",
      "deployedBy": "user_123",
      "commitMessage": "Initial version",
      "createdAt": "2025-03-26T10:00:00Z"
    },
    {
      "id": "version_v2",
      "agentId": "agent_xyz",
      "version": 2,
      "config": { ... },
      "status": "active",
      "deployedBy": "user_123",
      "commitMessage": "Improved system prompt",
      "createdAt": "2025-03-26T10:30:00Z"
    }
  ]
}
```

---

### Get Agent Version

Retrieve a specific version by ID.

**GET** `/agents/{id}/versions/{versionId}`

**Response:** `200 OK`

```json
{
  "id": "version_v2",
  "agentId": "agent_xyz",
  "version": 2,
  "config": {
    "systemPrompt": "You are an advanced support assistant...",
    "llm": { "provider": "openai", "model": "gpt-4o", ... },
    "memory": { "strategy": "sliding-window", "maxMessages": 20 }
  },
  "status": "active",
  "deployedBy": "user_123",
  "commitMessage": "Improved system prompt",
  "createdAt": "2025-03-26T10:30:00Z"
}
```

---

### Activate Version

Activate a specific version, making it the live configuration.

**POST** `/agents/{id}/versions/{versionId}/activate`

**Response:** `200 OK`

```json
{
  "id": "agent_xyz",
  "workspaceId": "ws_abc",
  "name": "Customer Support Bot",
  "slug": "customer-support-bot",
  "status": "active",
  "activeVersionId": "version_v1",
  "createdAt": "2025-03-26T10:00:00Z",
  "updatedAt": "2025-03-26T10:50:00Z"
}
```

---

### Deploy Agent

Deploy an agent version to production.

**POST** `/agents/{id}/deploy`

**Request Body:**

```json
{
  "versionId": "version_v2",
  "commitMessage": "Deploy improved system prompt"
}
```

**Parameters:**
- `versionId` (string, optional): Version to deploy. Defaults to latest.
- `commitMessage` (string, optional): Human-readable deployment message

**Response:** `200 OK`

```json
{
  "deploymentId": "deploy_abc",
  "agentId": "agent_xyz",
  "versionId": "version_v2",
  "status": "in_progress",
  "deployedAt": "2025-03-26T11:00:00Z",
  "deployedBy": "user_123"
}
```

---

### Rollback Agent

Rollback an agent to a previous version.

**POST** `/agents/{id}/rollback`

**Request Body:**

```json
{
  "version": 1
}
```

**Parameters:**
- `version` (number, required): Version number to rollback to

**Response:** `200 OK`

```json
{
  "deploymentId": "deploy_xyz",
  "agentId": "agent_xyz",
  "versionId": "version_v1",
  "status": "in_progress",
  "deployedAt": "2025-03-26T11:05:00Z",
  "deployedBy": "user_123"
}
```

---

### Get Deployment Status

Get the current deployment status of an agent.

**GET** `/agents/{id}/deployment`

**Response:** `200 OK`

```json
{
  "agentId": "agent_xyz",
  "status": "deployed",
  "currentVersionId": "version_v2",
  "currentVersion": 2,
  "deployedAt": "2025-03-26T11:00:00Z",
  "lastUpdatedAt": "2025-03-26T11:00:00Z"
}
```

---

### Get Deployment History

Get the deployment history for an agent.

**GET** `/agents/{id}/deployment/history`

**Query Parameters:**
- `limit` (number, default: 20): Maximum results
- `offset` (number, default: 0): Pagination offset

**Response:** `200 OK`

```json
{
  "data": [
    {
      "deploymentId": "deploy_xyz",
      "agentId": "agent_xyz",
      "versionId": "version_v2",
      "status": "deployed",
      "deployedAt": "2025-03-26T11:00:00Z",
      "deployedBy": "user_123",
      "commitMessage": "Improved system prompt"
    },
    {
      "deploymentId": "deploy_abc",
      "agentId": "agent_xyz",
      "versionId": "version_v1",
      "status": "superseded",
      "deployedAt": "2025-03-26T10:00:00Z",
      "deployedBy": "user_123",
      "commitMessage": "Initial deployment"
    }
  ]
}
```

---

## Conversations

Conversations represent ongoing interactions with agents.

### Create Conversation

Create a new conversation with an agent.

**POST** `/conversations`

**Request Body:**

```json
{
  "agentId": "agent_xyz",
  "channel": "web",
  "endUserId": "user_123",
  "metadata": {
    "source": "website",
    "sessionId": "sess_abc"
  }
}
```

**Parameters:**
- `agentId` (string, required): Target agent ID
- `channel` (string, required): Channel (web, slack, webhook, email, etc.)
- `endUserId` (string, optional): End user identifier
- `metadata` (object, optional): Arbitrary metadata

**Response:** `201 Created`

```json
{
  "id": "conv_123",
  "agentId": "agent_xyz",
  "workspaceId": "ws_abc",
  "channel": "web",
  "status": "active",
  "endUserId": "user_123",
  "messageCount": 0,
  "createdAt": "2025-03-26T11:00:00Z",
  "updatedAt": "2025-03-26T11:00:00Z"
}
```

---

### List Conversations

List conversations in the workspace with optional filters.

**GET** `/conversations`

**Query Parameters:**
- `agentId` (string, optional): Filter by agent
- `channel` (string, optional): Filter by channel
- `status` (string, optional): Filter by status
- `startDate` (ISO-8601, optional): Start date filter
- `endDate` (ISO-8601, optional): End date filter
- `page` (number, default: 1): Page number
- `perPage` (number, default: 20): Results per page

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "conv_123",
      "agentId": "agent_xyz",
      "workspaceId": "ws_abc",
      "channel": "web",
      "status": "active",
      "endUserId": "user_123",
      "messageCount": 5,
      "createdAt": "2025-03-26T11:00:00Z",
      "updatedAt": "2025-03-26T11:15:00Z"
    }
  ],
  "pagination": { "page": 1, "perPage": 20, "total": 1 }
}
```

---

### Get Conversation

Retrieve a conversation with message count.

**GET** `/conversations/{id}`

**Response:** `200 OK`

```json
{
  "id": "conv_123",
  "agentId": "agent_xyz",
  "workspaceId": "ws_abc",
  "channel": "web",
  "status": "active",
  "endUserId": "user_123",
  "messageCount": 5,
  "createdAt": "2025-03-26T11:00:00Z",
  "updatedAt": "2025-03-26T11:15:00Z"
}
```

---

### Get Messages

Retrieve messages with cursor-based pagination.

**GET** `/conversations/{id}/messages`

**Query Parameters:**
- `limit` (number, default: 50): Max results
- `before` (string, optional): Cursor for pagination

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "msg_1",
      "conversationId": "conv_123",
      "role": "user",
      "content": "Hello, I need help with my order",
      "createdAt": "2025-03-26T11:00:00Z"
    },
    {
      "id": "msg_2",
      "conversationId": "conv_123",
      "role": "assistant",
      "content": "I'd be happy to help! What's your order number?",
      "createdAt": "2025-03-26T11:00:15Z"
    }
  ],
  "hasMore": false,
  "nextCursor": null
}
```

---

### Send Message

Send a message and receive the full assistant response.

**POST** `/conversations/{id}/messages`

**Request Body:**

```json
{
  "content": "I need to return an item"
}
```

**Parameters:**
- `content` (string, required): User message

**Response:** `200 OK`

```json
{
  "id": "msg_3",
  "conversationId": "conv_123",
  "role": "assistant",
  "content": "I can help you with that. What item would you like to return?",
  "createdAt": "2025-03-26T11:00:30Z"
}
```

---

### Stream Message

Send a message and receive the response as a Server-Sent Events stream.

**POST** `/conversations/{id}/stream`

**Headers:**
- `Content-Type: text/event-stream`

**Request Body:**

```json
{
  "content": "Tell me more about your return policy"
}
```

**Response:** `200 OK` with SSE stream

```
data: {"type":"text","content":"Our return policy"}
data: {"type":"text","content":" allows returns within 30 days"}
data: {"type":"done","usage":{"promptTokens":150,"completionTokens":30}}
data: [DONE]
```

**Event Types:**
- `{"type":"text","content":"..."}` — Text delta
- `{"type":"tool_call","name":"...","input":{}}` — Tool invocation
- `{"type":"tool_result","name":"...","output":{}}` — Tool result
- `{"type":"done","usage":{...}}` — Complete response
- `[DONE]` — Stream terminator

---

### End Conversation

Mark a conversation as ended.

**PATCH** `/conversations/{id}/end`

**Request Body:**

```json
{
  "status": "completed"
}
```

**Parameters:**
- `status` (string, default: "completed"): completed, failed, or abandoned

**Response:** `200 OK`

```json
{
  "id": "conv_123",
  "agentId": "agent_xyz",
  "workspaceId": "ws_abc",
  "channel": "web",
  "status": "completed",
  "endUserId": "user_123",
  "messageCount": 10,
  "createdAt": "2025-03-26T11:00:00Z",
  "updatedAt": "2025-03-26T11:30:00Z"
}
```

---

### Delete Conversation

Hard-delete a conversation and all its messages.

**DELETE** `/conversations/{id}`

**Response:** `204 No Content`

---

## Knowledge Bases

Knowledge bases store documents that agents can search and reference.

### Create Knowledge Base

Create a new knowledge base for an agent.

**POST** `/knowledge-bases`

**Request Body:**

```json
{
  "agentId": "agent_xyz",
  "name": "Product Documentation",
  "embeddingModel": "text-embedding-3-small",
  "chunkSize": 1024,
  "chunkOverlap": 128
}
```

**Parameters:**
- `agentId` (string, required): Associated agent
- `name` (string, required): Knowledge base name
- `embeddingModel` (string, optional): Embedding model to use
- `chunkSize` (number, optional): Document chunk size in tokens
- `chunkOverlap` (number, optional): Overlap between chunks

**Response:** `201 Created`

```json
{
  "id": "kb_xyz",
  "agentId": "agent_xyz",
  "workspaceId": "ws_abc",
  "name": "Product Documentation",
  "embeddingModel": "text-embedding-3-small",
  "chunkSize": 1024,
  "chunkOverlap": 128,
  "documentCount": 0,
  "status": "ready",
  "createdAt": "2025-03-26T11:00:00Z",
  "updatedAt": "2025-03-26T11:00:00Z"
}
```

---

### List Knowledge Bases

List knowledge bases in the workspace.

**GET** `/knowledge-bases`

**Query Parameters:**
- `agentId` (string, optional): Filter by agent

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "kb_xyz",
      "agentId": "agent_xyz",
      "workspaceId": "ws_abc",
      "name": "Product Documentation",
      "embeddingModel": "text-embedding-3-small",
      "documentCount": 5,
      "status": "ready",
      "createdAt": "2025-03-26T11:00:00Z",
      "updatedAt": "2025-03-26T11:30:00Z"
    }
  ]
}
```

---

### Get Knowledge Base

Retrieve a knowledge base by ID.

**GET** `/knowledge-bases/{id}`

**Response:** `200 OK`

```json
{
  "id": "kb_xyz",
  "agentId": "agent_xyz",
  "workspaceId": "ws_abc",
  "name": "Product Documentation",
  "embeddingModel": "text-embedding-3-small",
  "chunkSize": 1024,
  "chunkOverlap": 128,
  "documentCount": 5,
  "status": "ready",
  "createdAt": "2025-03-26T11:00:00Z",
  "updatedAt": "2025-03-26T11:30:00Z"
}
```

---

### Update Knowledge Base

Update name and chunking settings.

**PATCH** `/knowledge-bases/{id}`

**Request Body:**

```json
{
  "name": "Updated Product Docs",
  "chunkSize": 2048
}
```

**Response:** `200 OK`

```json
{
  "id": "kb_xyz",
  "agentId": "agent_xyz",
  "workspaceId": "ws_abc",
  "name": "Updated Product Docs",
  "embeddingModel": "text-embedding-3-small",
  "chunkSize": 2048,
  "chunkOverlap": 128,
  "documentCount": 5,
  "status": "ready",
  "createdAt": "2025-03-26T11:00:00Z",
  "updatedAt": "2025-03-26T11:35:00Z"
}
```

---

### Delete Knowledge Base

Delete a knowledge base and all its documents.

**DELETE** `/knowledge-bases/{id}`

**Response:** `204 No Content`

---

### Upload Document

Upload a document to a knowledge base.

**POST** `/knowledge-bases/{id}/documents`

**Content-Type:** `multipart/form-data`

**Request Body (form):**
- `file` (binary, required): Document file

**Supported Formats:** PDF, TXT, MD, DOCX

**Response:** `202 Accepted`

```json
{
  "id": "doc_123",
  "knowledgeBaseId": "kb_xyz",
  "fileName": "guide.pdf",
  "fileSize": 2048576,
  "status": "processing",
  "uploadedAt": "2025-03-26T11:40:00Z"
}
```

---

### List Documents

List all documents in a knowledge base.

**GET** `/knowledge-bases/{id}/documents`

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "doc_123",
      "knowledgeBaseId": "kb_xyz",
      "fileName": "guide.pdf",
      "fileSize": 2048576,
      "status": "indexed",
      "chunkCount": 42,
      "uploadedAt": "2025-03-26T11:40:00Z"
    }
  ]
}
```

---

### Get Document

Retrieve document metadata.

**GET** `/knowledge-bases/{id}/documents/{docId}`

**Response:** `200 OK`

```json
{
  "id": "doc_123",
  "knowledgeBaseId": "kb_xyz",
  "fileName": "guide.pdf",
  "fileSize": 2048576,
  "status": "indexed",
  "chunkCount": 42,
  "uploadedAt": "2025-03-26T11:40:00Z"
}
```

---

### Delete Document

Delete a document and its chunks.

**DELETE** `/knowledge-bases/{id}/documents/{docId}`

**Response:** `204 No Content`

---

### Reindex Document

Reindex a document. Deletes existing chunks and re-processes the file.

**POST** `/knowledge-bases/{id}/documents/{docId}/reindex`

**Response:** `202 Accepted`

```json
{
  "id": "doc_123",
  "knowledgeBaseId": "kb_xyz",
  "fileName": "guide.pdf",
  "status": "processing",
  "uploadedAt": "2025-03-26T11:40:00Z"
}
```

---

### List Chunks

List chunks for a document (used for debugging).

**GET** `/knowledge-bases/{id}/documents/{docId}/chunks`

**Query Parameters:**
- `page` (number, default: 1): Page number
- `perPage` (number, default: 20): Results per page

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "chunk_1",
      "documentId": "doc_123",
      "text": "Chapter 1: Getting Started...",
      "embedding": [0.123, 0.456, ...],
      "metadata": { "page": 1 }
    }
  ],
  "pagination": { "page": 1, "perPage": 20, "total": 42 }
}
```

---

### Search Knowledge Base

Vector similarity search within a knowledge base.

**POST** `/knowledge-bases/{id}/search`

**Request Body:**

```json
{
  "query": "How do I reset my password?",
  "topK": 5,
  "minScore": 0.5
}
```

**Parameters:**
- `query` (string, required): Search query
- `topK` (number, default: 5): Max results
- `minScore` (number, default: 0): Min similarity score

**Response:** `200 OK`

```json
{
  "data": [
    {
      "chunkId": "chunk_1",
      "documentId": "doc_123",
      "text": "To reset your password, visit account settings...",
      "score": 0.95,
      "metadata": { "page": 5 }
    }
  ]
}
```

---

## Webhooks

Webhooks allow agents to be triggered by external events.

### Create Webhook Endpoint

Create a webhook endpoint for an agent trigger.

**POST** `/webhooks`

**Request Body:**

```json
{
  "agentId": "agent_xyz",
  "name": "User Created Event",
  "triggerName": "user.created"
}
```

**Parameters:**
- `agentId` (string, required): Target agent
- `name` (string, required): Endpoint name
- `triggerName` (string, required): Event trigger type

**Response:** `201 Created`

```json
{
  "id": "webhook_xyz",
  "agentId": "agent_xyz",
  "workspaceId": "ws_abc",
  "name": "User Created Event",
  "triggerName": "user.created",
  "url": "https://webhooks.zenagent.ai/webhook_xyz",
  "secret": "whk_secret_xxx_yyy_zzz",
  "active": true,
  "createdAt": "2025-03-26T11:00:00Z"
}
```

---

### List Webhooks

List all webhook endpoints in the workspace.

**GET** `/webhooks`

**Query Parameters:**
- `agentId` (string, optional): Filter by agent

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "webhook_xyz",
      "agentId": "agent_xyz",
      "workspaceId": "ws_abc",
      "name": "User Created Event",
      "triggerName": "user.created",
      "url": "https://webhooks.zenagent.ai/webhook_xyz",
      "active": true,
      "createdAt": "2025-03-26T11:00:00Z"
    }
  ]
}
```

---

### Get Webhook

Retrieve a webhook endpoint by ID.

**GET** `/webhooks/{id}`

**Response:** `200 OK`

```json
{
  "id": "webhook_xyz",
  "agentId": "agent_xyz",
  "workspaceId": "ws_abc",
  "name": "User Created Event",
  "triggerName": "user.created",
  "url": "https://webhooks.zenagent.ai/webhook_xyz",
  "active": true,
  "createdAt": "2025-03-26T11:00:00Z"
}
```

---

### Update Webhook

Update webhook name, active state, or rate limit.

**PATCH** `/webhooks/{id}`

**Request Body:**

```json
{
  "name": "Updated Event Name",
  "active": false,
  "rateLimit": 100
}
```

**Parameters:**
- `name` (string, optional): New name
- `active` (boolean, optional): Enable/disable
- `rateLimit` (number, optional): Max requests per minute

**Response:** `200 OK`

```json
{
  "id": "webhook_xyz",
  "agentId": "agent_xyz",
  "workspaceId": "ws_abc",
  "name": "Updated Event Name",
  "triggerName": "user.created",
  "url": "https://webhooks.zenagent.ai/webhook_xyz",
  "active": false,
  "createdAt": "2025-03-26T11:00:00Z",
  "updatedAt": "2025-03-26T11:45:00Z"
}
```

---

### Delete Webhook

Delete a webhook endpoint.

**DELETE** `/webhooks/{id}`

**Response:** `204 No Content`

---

### Regenerate Webhook Secret

Generate a new HMAC secret for a webhook.

**POST** `/webhooks/{id}/regenerate-secret`

**Response:** `200 OK`

```json
{
  "id": "webhook_xyz",
  "secret": "whk_secret_new_aaa_bbb_ccc"
}
```

**Note:** The new secret is returned once. Store it securely.

---

### List Webhook Events

List events for a webhook endpoint.

**GET** `/webhooks/{id}/events`

**Query Parameters:**
- `status` (string, optional): Filter by status (pending, delivered, failed, dead_letter)
- `page` (number, default: 1): Page number
- `perPage` (number, default: 20): Results per page

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "event_123",
      "webhookId": "webhook_xyz",
      "status": "delivered",
      "payload": { "userId": "user_456", "email": "alice@example.com" },
      "attemptCount": 1,
      "lastAttemptAt": "2025-03-26T11:50:00Z",
      "createdAt": "2025-03-26T11:50:00Z"
    }
  ],
  "pagination": { "page": 1, "perPage": 20, "total": 1 }
}
```

---

### Retry Webhook Event

Manually retry a failed or dead_letter event.

**POST** `/webhooks/{id}/events/{eventId}/retry`

**Response:** `200 OK`

```json
{
  "id": "event_123",
  "webhookId": "webhook_xyz",
  "status": "pending",
  "attemptCount": 2,
  "lastAttemptAt": "2025-03-26T11:55:00Z"
}
```

---

## Marketplace

The marketplace allows users to browse, publish, and install agent templates.

### Submit Template

Submit a new agent template for review.

**POST** `/marketplace/templates`

**Request Body:**

```json
{
  "title": "E-commerce Support Bot",
  "description": "Pre-configured agent for e-commerce support",
  "category": "customer-service",
  "tags": ["ecommerce", "support", "faq"],
  "thumbnailUrl": "https://example.com/thumbnail.png",
  "agentConfig": { ... }
}
```

**Parameters:**
- `title` (string, required): Template name
- `description` (string, required): Detailed description
- `category` (string, required): Category
- `tags` (array, optional): Search tags
- `thumbnailUrl` (string, optional): Preview image
- `agentConfig` (object, required): Agent configuration

**Response:** `201 Created`

```json
{
  "id": "tmpl_123",
  "title": "E-commerce Support Bot",
  "description": "Pre-configured agent for e-commerce support",
  "category": "customer-service",
  "tags": ["ecommerce", "support", "faq"],
  "status": "pending_review",
  "author": { "userId": "user_123", "name": "Alice" },
  "installCount": 0,
  "avgRating": 0,
  "createdAt": "2025-03-26T12:00:00Z"
}
```

---

### List My Templates

List templates submitted by the current user.

**GET** `/marketplace/my-templates`

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "tmpl_123",
      "title": "E-commerce Support Bot",
      "status": "pending_review",
      "author": { "userId": "user_123", "name": "Alice" },
      "installCount": 0,
      "avgRating": 0,
      "createdAt": "2025-03-26T12:00:00Z"
    }
  ]
}
```

---

### Update Template

Update an unpublished template.

**PATCH** `/marketplace/templates/{id}`

**Request Body:**

```json
{
  "title": "Updated Title",
  "description": "Updated description",
  "tags": ["ecommerce", "support"]
}
```

**Response:** `200 OK`

```json
{
  "id": "tmpl_123",
  "title": "Updated Title",
  "description": "Updated description",
  "status": "pending_review",
  "author": { "userId": "user_123", "name": "Alice" },
  "createdAt": "2025-03-26T12:00:00Z",
  "updatedAt": "2025-03-26T12:05:00Z"
}
```

---

### Withdraw Template

Withdraw (delete) an unpublished template.

**DELETE** `/marketplace/templates/{id}`

**Response:** `204 No Content`

---

### Browse Templates

List published templates with filtering and pagination.

**GET** `/marketplace/templates`

**Query Parameters:**
- `category` (string, optional): Filter by category
- `search` (string, optional): Search by title/description
- `tags` (string, optional): Filter by tags (comma-separated)
- `sortBy` (string, default: "rating"): Sort by rating, installs, or newest
- `page` (number, default: 1): Page number
- `perPage` (number, default: 20): Results per page

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "tmpl_123",
      "title": "E-commerce Support Bot",
      "description": "Pre-configured agent for e-commerce support",
      "category": "customer-service",
      "tags": ["ecommerce", "support"],
      "thumbnailUrl": "https://example.com/thumbnail.png",
      "author": { "userId": "user_123", "name": "Alice" },
      "installCount": 42,
      "avgRating": 4.8,
      "ratingCount": 10,
      "createdAt": "2025-03-26T12:00:00Z"
    }
  ],
  "pagination": { "page": 1, "perPage": 20, "total": 100 }
}
```

---

### Get Categories

List all marketplace categories.

**GET** `/marketplace/categories`

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "customer-service",
      "name": "Customer Service",
      "templateCount": 45
    },
    {
      "id": "content-generation",
      "name": "Content Generation",
      "templateCount": 28
    }
  ]
}
```

---

### Get Template Detail

Retrieve a template by ID.

**GET** `/marketplace/templates/{id}`

**Response:** `200 OK`

```json
{
  "id": "tmpl_123",
  "title": "E-commerce Support Bot",
  "description": "Pre-configured agent for e-commerce support",
  "category": "customer-service",
  "tags": ["ecommerce", "support"],
  "thumbnailUrl": "https://example.com/thumbnail.png",
  "agentConfig": { ... },
  "author": { "userId": "user_123", "name": "Alice" },
  "installCount": 42,
  "avgRating": 4.8,
  "ratingCount": 10,
  "createdAt": "2025-03-26T12:00:00Z"
}
```

---

### Install Template

Install a marketplace template into your workspace.

**POST** `/marketplace/templates/{id}/install`

**Request Body:**

```json
{
  "workspaceId": "ws_abc"
}
```

**Parameters:**
- `workspaceId` (string, required): Target workspace

**Response:** `201 Created`

```json
{
  "id": "agent_new",
  "workspaceId": "ws_abc",
  "name": "E-commerce Support Bot",
  "slug": "ecommerce-support-bot",
  "description": "Pre-configured agent for e-commerce support",
  "status": "draft",
  "activeVersionId": "version_v1",
  "createdAt": "2025-03-26T12:10:00Z"
}
```

---

### Rate Template

Rate a published template.

**POST** `/marketplace/templates/{id}/rate`

**Request Body:**

```json
{
  "rating": 5,
  "review": "Excellent template! Saved us hours of development."
}
```

**Parameters:**
- `rating` (number, required): Rating (1-5)
- `review` (string, optional): Review text

**Response:** `201 Created`

```json
{
  "id": "rating_123",
  "templateId": "tmpl_123",
  "userId": "user_456",
  "rating": 5,
  "review": "Excellent template! Saved us hours of development.",
  "createdAt": "2025-03-26T12:15:00Z"
}
```

---

### Get Template Ratings

List ratings for a template.

**GET** `/marketplace/templates/{id}/ratings`

**Query Parameters:**
- `page` (number, default: 1): Page number
- `perPage` (number, default: 10): Results per page

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "rating_123",
      "templateId": "tmpl_123",
      "user": { "userId": "user_456", "name": "Bob" },
      "rating": 5,
      "review": "Excellent template!",
      "createdAt": "2025-03-26T12:15:00Z"
    }
  ],
  "pagination": { "page": 1, "perPage": 10, "total": 10 }
}
```

---

## Analytics

Analytics endpoints provide insights into agent performance and user interactions.

### Overview Metrics

Get aggregate workspace metrics with period-over-period trends.

**GET** `/analytics/overview`

**Query Parameters:**
- `startDate` (ISO-8601, required): Start date
- `endDate` (ISO-8601, required): End date

**Response:** `200 OK`

```json
{
  "period": { "start": "2025-03-20T00:00:00Z", "end": "2025-03-26T23:59:59Z" },
  "conversations": {
    "count": 1250,
    "trend": 0.15
  },
  "messages": {
    "count": 5830,
    "trend": 0.12
  },
  "users": {
    "active": 420,
    "trend": 0.08
  },
  "avgResponseTime": {
    "ms": 1250,
    "trend": -0.05
  },
  "successRate": {
    "percent": 0.96,
    "trend": 0.02
  },
  "activeAgents": 15
}
```

---

### Time Series Data

Get time-bucketed data for a specific metric.

**GET** `/analytics/time-series`

**Query Parameters:**
- `metric` (string, required): conversations, messages, users, response_time, success_rate
- `startDate` (ISO-8601, required): Start date
- `endDate` (ISO-8601, required): End date
- `granularity` (string, default: "day"): hour, day, or week

**Response:** `200 OK`

```json
{
  "metric": "conversations",
  "granularity": "day",
  "data": [
    {
      "timestamp": "2025-03-20T00:00:00Z",
      "value": 150
    },
    {
      "timestamp": "2025-03-21T00:00:00Z",
      "value": 165
    }
  ]
}
```

---

### Per-Agent Metrics

Get detailed metrics for a specific agent.

**GET** `/analytics/agents/{agentId}`

**Query Parameters:**
- `startDate` (ISO-8601, required): Start date
- `endDate` (ISO-8601, required): End date

**Response:** `200 OK`

```json
{
  "agentId": "agent_xyz",
  "agentName": "Customer Support Bot",
  "conversations": 342,
  "messages": 1850,
  "avgResponseTime": {
    "ms": 1200
  },
  "successRate": 0.94,
  "topIntents": [
    { "intent": "order_status", "count": 120 },
    { "intent": "returns", "count": 95 }
  ],
  "channels": {
    "web": 250,
    "slack": 92
  }
}
```

---

### Top Agents

Get agents ranked by conversation count.

**GET** `/analytics/top-agents`

**Query Parameters:**
- `startDate` (ISO-8601, required): Start date
- `endDate` (ISO-8601, required): End date
- `limit` (number, default: 10): Max results (1-100)

**Response:** `200 OK`

```json
{
  "data": [
    {
      "agentId": "agent_xyz",
      "agentName": "Customer Support Bot",
      "conversationCount": 342,
      "messageCount": 1850
    },
    {
      "agentId": "agent_abc",
      "agentName": "Sales Assistant",
      "conversationCount": 218,
      "messageCount": 920
    }
  ]
}
```

---

### Error Metrics

Get breakdown of errors by type and agent.

**GET** `/analytics/errors`

**Query Parameters:**
- `startDate` (ISO-8601, required): Start date
- `endDate` (ISO-8601, required): End date

**Response:** `200 OK`

```json
{
  "byType": [
    {
      "errorType": "timeout",
      "count": 42,
      "percent": 0.35
    },
    {
      "errorType": "invalid_input",
      "count": 28,
      "percent": 0.23
    }
  ],
  "byAgent": [
    {
      "agentId": "agent_xyz",
      "agentName": "Customer Support Bot",
      "errorCount": 45,
      "errorRate": 0.02
    }
  ]
}
```

---

### Conversation Statistics

Get conversation statistics and breakdown by channel/status.

**GET** `/analytics/conversations`

**Query Parameters:**
- `startDate` (ISO-8601, required): Start date
- `endDate` (ISO-8601, required): End date

**Response:** `200 OK`

```json
{
  "totalConversations": 1250,
  "avgDurationSeconds": 420,
  "avgTurns": 4.5,
  "byChannel": {
    "web": 850,
    "slack": 250,
    "webhook": 150
  },
  "byStatus": {
    "completed": 1100,
    "abandoned": 120,
    "failed": 30
  }
}
```

---

## LLM Keys

Manage LLM provider API keys securely.

### Store LLM Key

Store an encrypted LLM provider API key.

**POST** `/llm-keys`

**Request Body:**

```json
{
  "provider": "openai",
  "key": "sk-proj-xxx..."
}
```

**Parameters:**
- `provider` (string, required): openai, anthropic, or google
- `key` (string, required): Provider API key

**Response:** `201 Created`

```json
{
  "id": "llmkey_xyz",
  "provider": "openai",
  "workspaceId": "ws_abc",
  "maskedKey": "sk-proj-***...***",
  "isDefault": true,
  "createdAt": "2025-03-26T12:00:00Z"
}
```

---

### List LLM Keys

List all LLM keys for the workspace (masked, no raw keys returned).

**GET** `/llm-keys`

**Response:** `200 OK`

```json
{
  "data": [
    {
      "id": "llmkey_xyz",
      "provider": "openai",
      "workspaceId": "ws_abc",
      "maskedKey": "sk-proj-***...***",
      "isDefault": true,
      "createdAt": "2025-03-26T12:00:00Z"
    },
    {
      "id": "llmkey_abc",
      "provider": "anthropic",
      "workspaceId": "ws_abc",
      "maskedKey": "sk-ant-***...***",
      "isDefault": false,
      "createdAt": "2025-03-26T12:05:00Z"
    }
  ]
}
```

---

### Delete LLM Key

Delete an LLM key by ID.

**DELETE** `/llm-keys/{id}`

**Response:** `204 No Content`

---

### Set Default LLM Key

Promote a key to be the default for its provider within the workspace.

**PATCH** `/llm-keys/{id}/default`

**Response:** `200 OK`

```json
{
  "id": "llmkey_abc",
  "provider": "anthropic",
  "workspaceId": "ws_abc",
  "maskedKey": "sk-ant-***...***",
  "isDefault": true,
  "createdAt": "2025-03-26T12:05:00Z"
}
```

---

## Error Codes

All errors are returned with an appropriate HTTP status code and a JSON response:

```json
{
  "statusCode": 400,
  "message": "Invalid request",
  "error": "BadRequest"
}
```

### HTTP Status Codes

| Code | Meaning |
|------|---------|
| 200 | OK — Request succeeded |
| 201 | Created — Resource created |
| 202 | Accepted — Request accepted for processing (async) |
| 204 | No Content — Request succeeded, no body |
| 400 | Bad Request — Invalid input or malformed request |
| 401 | Unauthorized — Missing or invalid authentication |
| 403 | Forbidden — Authenticated but insufficient permissions |
| 404 | Not Found — Resource not found |
| 409 | Conflict — Resource already exists or state conflict |
| 422 | Unprocessable Entity — Validation failed |
| 500 | Internal Server Error — Server error |
| 503 | Service Unavailable — Service temporarily down |

### Common Error Responses

**Missing Authentication**

```json
{
  "statusCode": 401,
  "message": "Unauthorized: Missing authentication token",
  "error": "Unauthorized"
}
```

**Invalid JWT**

```json
{
  "statusCode": 401,
  "message": "Unauthorized: Invalid or expired JWT",
  "error": "Unauthorized"
}
```

**Insufficient Permissions**

```json
{
  "statusCode": 403,
  "message": "Forbidden: You do not have permission to perform this action",
  "error": "Forbidden"
}
```

**Validation Error**

```json
{
  "statusCode": 400,
  "message": "Validation failed",
  "error": "BadRequest",
  "details": {
    "name": ["name is required"]
  }
}
```

**Resource Not Found**

```json
{
  "statusCode": 404,
  "message": "Agent not found",
  "error": "NotFound"
}
```

**Conflict**

```json
{
  "statusCode": 409,
  "message": "Agent with slug 'my-agent' already exists in this workspace",
  "error": "Conflict"
}
```

---

## Rate Limiting

The API implements rate limiting per workspace and API key. Current limits:

- **Authenticated users**: 1000 requests per hour
- **API keys**: 5000 requests per hour

Rate limit information is included in response headers:

```http
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 950
X-RateLimit-Reset: 1648296000
```

When the limit is exceeded, the API returns `429 Too Many Requests`.

---

## Pagination

List endpoints support cursor-based or offset-based pagination:

### Offset Pagination

```
GET /agents?page=2&perPage=50
```

**Response:**

```json
{
  "data": [...],
  "pagination": {
    "page": 2,
    "perPage": 50,
    "total": 250
  }
}
```

### Cursor Pagination

```
GET /conversations/conv_123/messages?limit=50&before=msg_xyz
```

**Response:**

```json
{
  "data": [...],
  "hasMore": true,
  "nextCursor": "msg_abc"
}
```

---

## Versioning

The API uses path-based versioning: `/v1/`, `/v2/`, etc. Breaking changes increment the major version. The current stable version is **v1**.

---

## Support

For API support, issues, or questions:

- **Documentation**: https://docs.zenagent.ai
- **Status Page**: https://status.zenagent.ai
- **Email**: api-support@zenagent.ai
