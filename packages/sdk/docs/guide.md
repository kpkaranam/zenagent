# ZenAgent SDK — Comprehensive Guide

Complete reference for building agents with the ZenAgent SDK.

## Table of Contents

1. [Agent Configuration](#agent-configuration)
2. [Tools](#tools)
3. [Memory Strategies](#memory-strategies)
4. [LLM Providers](#llm-providers)
5. [LLM Gateway](#llm-gateway)
6. [Streaming](#streaming)
7. [CLI Reference](#cli-reference)
8. [Knowledge Bases](#knowledge-bases)
9. [Channels](#channels)
10. [Error Handling](#error-handling)

## Agent Configuration

The `defineAgent` function creates a validated, immutable agent configuration.

### Basic Structure

```typescript
import { defineAgent } from '@zenagent/sdk';

const agent = defineAgent({
  name: 'My Agent',
  description: 'What this agent does',
  systemPrompt: 'Instructions for the LLM',
  llm: {
    provider: 'openai',
    model: 'gpt-4o',
  },
});
```

### Configuration Options

#### name (string, required)

Display name of the agent.

```typescript
defineAgent({
  name: 'Customer Support Bot',
  // ...
});
```

#### description (string, optional)

Human-readable description shown in dashboards and marketplace.

```typescript
defineAgent({
  description: 'Handles customer support inquiries and ticket creation',
  // ...
});
```

#### systemPrompt (string, required)

Instructions injected at the start of every conversation. This is where you define the agent's behavior and personality.

```typescript
defineAgent({
  systemPrompt: `You are a professional customer support agent.
- Always be polite and helpful
- Escalate complex issues to human support
- Provide clear, concise answers
- Ask clarifying questions when needed`,
  // ...
});
```

#### llm (LLMConfig, required)

LLM provider configuration with optional fallback chains.

```typescript
defineAgent({
  llm: {
    provider: 'openai',           // Required: openai, anthropic, google
    model: 'gpt-4o',              // Required: model identifier
    temperature: 0.7,             // Optional: 0-2, default varies by provider
    maxTokens: 2048,              // Optional: max output tokens
    fallback: [                    // Optional: fallback chain
      {
        provider: 'anthropic',
        model: 'claude-3-5-sonnet-20241022',
      },
    ],
  },
  // ...
});
```

**Provider-specific Models:**

- **OpenAI**: `gpt-4o`, `gpt-4-turbo`, `gpt-3.5-turbo`
- **Anthropic**: `claude-3-5-sonnet-20241022`, `claude-3-opus-20250219`, `claude-3-haiku-20250307`
- **Google**: `gemini-2.0-flash`, `gemini-1.5-pro`, `gemini-1.5-flash`

#### tools (Tool[], optional)

Array of tools the agent can use.

```typescript
defineAgent({
  tools: [
    databaseQueryTool,
    emailSendingTool,
    externalApiTool,
  ],
  // ...
});
```

See [Tools](#tools) section for detailed tool definition.

#### memory (MemoryConfig, optional)

Conversation memory strategy configuration.

```typescript
defineAgent({
  memory: {
    strategy: 'sliding-window',  // sliding-window, summary, or full
    maxMessages: 20,             // Max messages to retain
  },
  // ...
});
```

See [Memory Strategies](#memory-strategies) for details.

#### channels (ChannelConfig, optional)

Multi-channel deployment configuration.

```typescript
defineAgent({
  channels: {
    web: {
      enabled: true,
      theme: {
        primaryColor: '#0066cc',
        backgroundColor: '#ffffff',
        textColor: '#333333',
        position: 'bottom-right',
      },
      greeting: 'Hello! How can I help?',
    },
    slack: {
      enabled: true,
      botToken: 'xoxb-...',
      signingSecret: 'signing_secret_...',
      channels: ['#support', '#sales'],
    },
  },
  // ...
});
```

### Validation

`defineAgent` validates the configuration at creation time:

```typescript
const agent = defineAgent({
  // Invalid: temperature out of range
  llm: { provider: 'openai', model: 'gpt-4o', temperature: 3.5 },
  // Error: temperature must be between 0 and 2
});
```

For safe validation without throwing:

```typescript
import { validateAgentConfig } from '@zenagent/sdk';

const config = { /* ... */ };
const result = validateAgentConfig(config);

if (result.valid) {
  console.log('Config is valid');
  const agent = defineAgent(result.config);
} else {
  console.error('Validation errors:', result.errors);
}
```

### Defaults

```typescript
import {
  DEFAULT_TEMPERATURE,        // 0.7
  DEFAULT_MAX_TOKENS,         // 4096
  DEFAULT_MEMORY_STRATEGY,    // 'sliding-window'
} from '@zenagent/sdk';
```

---

## Tools

Tools enable agents to interact with external systems.

### Defining a Tool

```typescript
import { defineTool } from '@zenagent/sdk';
import { z } from 'zod';

const myTool = defineTool({
  name: 'my-tool',                    // Alphanumeric + hyphens, 1-64 chars
  description: 'What this tool does', // Shown to the LLM
  parameters: z.object({              // Input schema (Zod)
    userId: z.string().uuid(),
    action: z.enum(['get', 'set']),
  }),
  handler: async ({ userId, action }) => {
    // Implementation
    return { success: true, data: { /* ... */ } };
  },
  timeoutMs: 30000,                   // Optional: default 30 seconds
});
```

### Tool Parameters

Define parameters using Zod schemas for type-safe input validation:

```typescript
const getOrderTool = defineTool({
  name: 'get-order',
  description: 'Retrieve order details',
  parameters: z.object({
    orderId: z.string()
      .uuid('orderId must be a valid UUID'),
    includeItems: z.boolean()
      .optional()
      .default(false),
  }),
  handler: async (input) => {
    // input is type-safe: { orderId: string, includeItems: boolean }
    const order = await db.orders.findById(input.orderId);
    if (!order) {
      throw new Error(`Order ${input.orderId} not found`);
    }
    return {
      id: order.id,
      status: order.status,
      items: input.includeItems ? order.items : undefined,
    };
  },
});
```

### Async Handlers

Tool handlers are async, allowing API calls and database queries:

```typescript
const createTicketTool = defineTool({
  name: 'create-ticket',
  description: 'Create a support ticket',
  parameters: z.object({
    subject: z.string(),
    description: z.string(),
    priority: z.enum(['low', 'medium', 'high']).optional(),
  }),
  handler: async ({ subject, description, priority }) => {
    // Call external API
    const response = await fetch('https://support-api.example.com/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject,
        description,
        priority: priority || 'medium',
      }),
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.statusText}`);
    }

    return response.json();
  },
  timeoutMs: 10000,
});
```

### Tool Execution Timeout

Control how long a tool can run before timing out:

```typescript
const slowTool = defineTool({
  name: 'slow-operation',
  description: 'Long-running operation',
  parameters: z.object({}),
  handler: async () => {
    // This will timeout after 60 seconds
    await longRunningOperation();
    return { success: true };
  },
  timeoutMs: 60000,
});
```

### Error Handling in Tools

Tool errors are non-fatal. If a tool fails, the agent receives the error as a tool result:

```typescript
const unreliableTool = defineTool({
  name: 'unreliable-api',
  description: 'Calls an unreliable API',
  parameters: z.object({}),
  handler: async () => {
    // If this throws, the agent will see: { error: "API error" }
    const response = await fetch('https://api.example.com/endpoint');
    if (!response.ok) {
      throw new Error('API error');
    }
    return response.json();
  },
});
```

### Tool Best Practices

1. **Descriptive names and descriptions**: Help the LLM understand when to use the tool
   ```typescript
   // Good
   name: 'search-knowledge-base',
   description: 'Search the product knowledge base for relevant articles'

   // Bad
   name: 'search',
   description: 'Search'
   ```

2. **Clear parameter schemas**: Include helpful descriptions
   ```typescript
   parameters: z.object({
     query: z.string()
       .describe('The search query (e.g., "how to reset password")'),
     limit: z.number()
       .min(1).max(50)
       .optional()
       .describe('Maximum results to return (default: 10)'),
   }),
   ```

3. **Return structured data**: JSON responses work best
   ```typescript
   // Good
   return {
     success: true,
     ticketId: 'TICKET-123',
     estimatedResolution: '2 hours',
   };

   // Avoid long strings or unstructured text
   ```

4. **Handle errors gracefully**: Don't let tools crash the agent
   ```typescript
   try {
     return await externalApi.call();
   } catch (error) {
     return {
       success: false,
       error: error instanceof Error ? error.message : 'Unknown error',
     };
   }
   ```

---

## Memory Strategies

Memory controls how the agent tracks conversation history.

### Sliding Window

Keep the N most recent messages.

**Use when:**
- You want bounded memory and cost control
- Recent context is most important
- Supporting very long conversations

```typescript
defineAgent({
  memory: {
    strategy: 'sliding-window',
    maxMessages: 20,  // Keep last 20 messages
  },
  // ...
});
```

**How it works:**
1. User message → added to memory
2. Agent response → added to memory
3. If total messages > maxMessages, remove oldest messages
4. Build LLM request with remaining messages

**Example:**
```
Messages: [user-1, agent-1, user-2, agent-2, ..., user-20, agent-20]
User sends: "hello"
Messages: [user-2, agent-2, ..., user-20, agent-20, user-21]
```

### Summary

Periodically summarize older messages into a condensed block.

**Use when:**
- You need long-term context without token bloat
- Conversations span many turns
- Full history is important but costs matter

```typescript
defineAgent({
  memory: {
    strategy: 'summary',
    maxMessages: 50,  // Keep last 50, summarize older
  },
  // ...
});
```

**How it works:**
1. As conversation grows beyond maxMessages, older messages are summarized
2. Summary is prepended to the message list
3. Recent messages remain in full

**Example:**
```
Messages after summarization:
[
  { role: 'system', content: 'Summary of earlier conversation: User asked about...' },
  user-30,
  agent-30,
  user-31,
  agent-31,
  ...
]
```

### Full

Retain the entire conversation history.

**Use when:**
- You absolutely need complete history
- Conversations are short
- Cost is not a concern

```typescript
defineAgent({
  memory: {
    strategy: 'full',
    // No maxMessages limit
  },
  // ...
});
```

**Warning:** Full history grows token costs linearly. Use with caution.

### Memory in Action

```typescript
import { Agent, defineAgent } from '@zenagent/sdk';

const config = defineAgent({
  name: 'Chatbot',
  systemPrompt: 'You are a helpful assistant.',
  llm: { provider: 'openai', model: 'gpt-4o' },
  memory: { strategy: 'sliding-window', maxMessages: 20 },
});

const agent = new Agent(config, { provider: openaiProvider });

// Run multiple turns
await agent.run('What is the capital of France?');
// Memory: [user-1, assistant-1]

await agent.run('And its population?');
// Memory: [user-1, assistant-1, user-2, assistant-2]
// Agent can reference both questions

// Get conversation history
const history = agent.getHistory();
console.log(history);

// Clear history (start fresh conversation)
agent.reset();
// Memory: []
```

---

## LLM Providers

The SDK supports three major LLM providers.

### OpenAI

```typescript
import { OpenAIProvider } from '@zenagent/sdk';

const provider = new OpenAIProvider({
  apiKey: process.env.OPENAI_API_KEY,
});

const agent = new Agent(config, { provider });
```

**Configuration:**
```typescript
const provider = new OpenAIProvider({
  apiKey: 'sk-...',              // Required
  baseURL: 'https://...',        // Optional: custom endpoint
  organization: 'org-...',       // Optional: org ID
});
```

**Models:**
- `gpt-4o` — Latest multimodal model
- `gpt-4-turbo` — Previous generation
- `gpt-3.5-turbo` — Fast, cost-effective

### Anthropic

```typescript
import { AnthropicProvider } from '@zenagent/sdk';

const provider = new AnthropicProvider({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const agent = new Agent(config, { provider });
```

**Configuration:**
```typescript
const provider = new AnthropicProvider({
  apiKey: 'sk-ant-...',          // Required
  baseURL: 'https://...',        // Optional: custom endpoint
});
```

**Models:**
- `claude-3-5-sonnet-20241022` — Latest, balanced
- `claude-3-opus-20250219` — Most capable
- `claude-3-haiku-20250307` — Fast, cost-effective

### Google

```typescript
import { GoogleProvider } from '@zenagent/sdk';

const provider = new GoogleProvider({
  apiKey: process.env.GOOGLE_API_KEY,
});

const agent = new Agent(config, { provider });
```

**Configuration:**
```typescript
const provider = new GoogleProvider({
  apiKey: 'AIzaSy...',           // Required
  baseURL: 'https://...',        // Optional: custom endpoint
});
```

**Models:**
- `gemini-2.0-flash` — Latest multimodal
- `gemini-1.5-pro` — Most capable
- `gemini-1.5-flash` — Fast

### Provider Selection

```typescript
import { defineAgent, OpenAIProvider, AnthropicProvider } from '@zenagent/sdk';

// GPT-4 with Anthropic fallback
const agent = defineAgent({
  name: 'Robust Agent',
  systemPrompt: 'You are helpful.',
  llm: {
    provider: 'openai',
    model: 'gpt-4o',
    fallback: [
      {
        provider: 'anthropic',
        model: 'claude-3-5-sonnet-20241022',
      },
    ],
  },
});

// Choose which provider to use
const provider = process.env.PRIMARY_PROVIDER === 'anthropic'
  ? new AnthropicProvider({ apiKey: process.env.ANTHROPIC_API_KEY })
  : new OpenAIProvider({ apiKey: process.env.OPENAI_API_KEY });

const agentInstance = new Agent(agent, { provider });
```

---

## LLM Gateway

The LLM Gateway manages provider fallbacks, circuit breakers, and health monitoring.

### Basic Setup

```typescript
import { LLMGateway, OpenAIProvider, AnthropicProvider } from '@zenagent/sdk';

const gateway = new LLMGateway({
  timeout: 30000,
  retries: 2,
  circuitBreaker: {
    threshold: 5,        // Fail after 5 errors
    resetAfterMs: 60000, // Reset after 1 minute
  },
});

// Register providers
gateway.registerProvider('openai', new OpenAIProvider({
  apiKey: process.env.OPENAI_API_KEY,
}), {
  weight: 100,  // Primary
  healthCheck: async (provider) => {
    // Custom health check (optional)
    return true;
  },
});

gateway.registerProvider('anthropic', new AnthropicProvider({
  apiKey: process.env.ANTHROPIC_API_KEY,
}), {
  weight: 50,   // Fallback
});

const agent = new Agent(config, { provider: gateway });
```

### Fallback Chains

Automatically try backup providers on failure:

```typescript
const gateway = new LLMGateway();

gateway.registerProvider('openai-primary', openaiProvider, { weight: 100 });
gateway.registerProvider('openai-secondary', openaiProvider2, { weight: 80 });
gateway.registerProvider('anthropic', anthropicProvider, { weight: 50 });

const response = await gateway.chat({
  messages: [{ role: 'user', content: 'Hello' }],
  model: 'gpt-4o',
});

// Gateway tries:
// 1. openai-primary
// 2. If fails: openai-secondary
// 3. If fails: anthropic
// 4. If all fail: throws AllProvidersFailedError
```

### Circuit Breaker

Prevents cascading failures by temporarily disabling failed providers:

```typescript
const gateway = new LLMGateway({
  circuitBreaker: {
    threshold: 5,         // Open circuit after 5 errors
    resetAfterMs: 60000,  // Try again after 1 minute
  },
});

// If OpenAI fails 5 times:
// 1. Gateway opens circuit
// 2. Requests go straight to fallback providers
// 3. After 60 seconds, OpenAI is tried again
```

### Health Monitoring

```typescript
const gateway = new LLMGateway();

gateway.registerProvider('openai', openaiProvider, {
  weight: 100,
  healthCheck: async (provider) => {
    // Called periodically to check provider health
    try {
      await provider.chat({
        messages: [{ role: 'user', content: 'test' }],
        model: 'gpt-4o',
      });
      return true;
    } catch {
      return false;
    }
  },
});

// Get provider status
const status = gateway.getProviderHealth();
console.log(status);
// {
//   'openai': { healthy: true, lastChecked: 2025-03-26T12:00:00Z },
//   'anthropic': { healthy: false, lastChecked: 2025-03-26T12:00:15Z }
// }
```

### Usage Tracking

```typescript
const gateway = new LLMGateway();

// ... register providers ...

const usage = gateway.getProviderUsage();
console.log(usage);
// {
//   'openai': {
//     requestCount: 150,
//     successCount: 148,
//     failureCount: 2,
//     totalTokens: 45000,
//   },
//   'anthropic': {
//     requestCount: 50,
//     successCount: 50,
//     failureCount: 0,
//     totalTokens: 15000,
//   }
// }
```

---

## Streaming

Stream agent responses in real-time.

### Stream Method

```typescript
const agent = new Agent(config, { provider });

// Stream conversation turns
for await (const event of agent.stream('Tell me a story')) {
  if (event.type === 'text') {
    console.log('Text:', event.content);
  } else if (event.type === 'tool_call_start') {
    console.log('Calling tool:', event.name, 'with', event.input);
  } else if (event.type === 'tool_call_end') {
    console.log('Tool result:', event.name, event.output);
  } else if (event.type === 'done') {
    console.log('Done. Usage:', event.response.usage);
  }
}
```

### Stream Event Types

```typescript
type AgentStreamEvent =
  | { type: 'text'; content: string }
  | { type: 'tool_call_start'; name: string; input: unknown }
  | { type: 'tool_call_end'; name: string; output: unknown }
  | { type: 'done'; response: AgentResponse }
  | { type: 'error'; error: Error };
```

### SSE Transport (Web)

Send stream to browser via Server-Sent Events:

```typescript
import { SSETransport } from '@zenagent/sdk';

const transport = new SSETransport({
  heartbeatInterval: 15000,
  encoder: JSON.stringify,
});

// In Express/NestJS route handler
app.post('/chat/:conversationId/stream', async (req, res) => {
  const { conversationId } = req.params;
  const { message } = req.body;

  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  // Stream agent response
  for await (const event of agent.stream(message)) {
    if (event.type === 'text') {
      res.write(`data: ${JSON.stringify({ type: 'text', content: event.content })}\n\n`);
    } else if (event.type === 'done') {
      res.write(`data: ${JSON.stringify({ type: 'done', usage: event.response.usage })}\n\n`);
    }
  }

  res.write('data: [DONE]\n\n');
  res.end();
});
```

### WebSocket Transport (Real-time)

```typescript
import { WebSocketTransport } from '@zenagent/sdk';

const transport = new WebSocketTransport({
  heartbeat: true,
  heartbeatInterval: 30000,
});

// In your WebSocket server
wss.on('connection', (ws) => {
  ws.on('message', async (data) => {
    const { message } = JSON.parse(data);

    for await (const event of agent.stream(message)) {
      ws.send(JSON.stringify(event));
    }
  });
});
```

---

## CLI Reference

The `zen` command-line tool simplifies agent development and deployment.

### zen init

Scaffold a new agent project.

```bash
npx zen init my-agent
```

Creates a new directory with:
- `src/agent.ts` — Agent definition
- `package.json` — Dependencies
- `.env.example` — Required environment variables
- `README.md` — Getting started guide

**Options:**
- `--name <name>` — Project name

### zen dev

Start local development server.

```bash
npx zen dev
```

Watches your agent file and restarts on changes.

**Options:**
- `--port <number>` — Port (default: 3737)
- `--path <file>` — Agent entry file (default: ./src/agent.ts)
- `--mock` — Use mock LLM responses (no API key)

**Examples:**
```bash
# Custom port
npx zen dev --port 3000

# Custom agent file
npx zen dev --path ./agents/support.ts

# Development without API key
npx zen dev --mock
```

### zen deploy

Deploy your agent to production.

```bash
npx zen deploy
```

**Options:**
- `--message <text>` — Deployment commit message
- `--path <file>` — Agent entry file
- `--env <env>` — Environment (dev, staging, prod)

**Examples:**
```bash
# Deploy with commit message
npx zen deploy --message "Add customer feedback tool"

# Deploy custom agent
npx zen deploy --path ./agents/support.ts

# Deploy to staging
npx zen deploy --env staging
```

### zen logs

View agent execution logs.

```bash
npx zen logs
```

**Options:**
- `--agent-id <id>` — Filter by agent
- `--level <level>` — Log level (debug, info, warn, error)
- `--lines <number>` — Number of lines (default: 100)
- `--follow` — Stream logs in real-time
- `--since <time>` — Time filter (e.g., "1h", "30m")

**Examples:**
```bash
# Real-time logs
npx zen logs --follow

# Last 500 lines
npx zen logs --lines 500

# Errors only
npx zen logs --level error

# Last hour
npx zen logs --since 1h
```

### zen rollback

Rollback to a previous deployment.

```bash
npx zen rollback --version 2
```

**Options:**
- `--version <number>` — Version number to rollback to
- `--agent-id <id>` — Target agent
- `--yes` — Skip confirmation

**Examples:**
```bash
# Rollback to version 3
npx zen rollback --version 3

# No confirmation prompt
npx zen rollback --version 2 --yes
```

### zen marketplace publish

Publish your agent to the marketplace.

```bash
npx zen marketplace publish
```

**Options:**
- `--path <file>` — Agent file
- `--category <category>` — Marketplace category
- `--tags <tags>` — Comma-separated tags

**Categories:**
- `customer-service` — Customer support bots
- `content-generation` — Content creation
- `data-analysis` — Analytics and insights
- `automation` — Task automation
- `education` — Learning assistants

**Examples:**
```bash
# Publish to customer service category
npx zen marketplace publish --category customer-service

# With tags
npx zen marketplace publish --tags "ecommerce,faq,support"
```

---

## Knowledge Bases

Knowledge bases enable agents to search and reference documents.

### Using Knowledge Bases in Agents

```typescript
import { defineTool } from '@zenagent/sdk';

const searchKbTool = defineTool({
  name: 'search-knowledge-base',
  description: 'Search the knowledge base for relevant information',
  parameters: z.object({
    query: z.string().describe('Search query'),
    limit: z.number().optional().describe('Max results'),
  }),
  handler: async ({ query, limit }) => {
    // This calls the ZenAgent API
    const response = await fetch(
      `${process.env.ZENAGENT_API_URL}/v1/knowledge-bases/kb_xyz/search`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.ZENAGENT_API_KEY}`,
        },
        body: JSON.stringify({ query, topK: limit || 5 }),
      }
    );
    return response.json();
  },
});

defineAgent({
  name: 'FAQ Agent',
  systemPrompt: 'You are a FAQ assistant. Use the search-knowledge-base tool to find answers.',
  llm: { provider: 'openai', model: 'gpt-4o' },
  tools: [searchKbTool],
});
```

### Knowledge Base API

See the [API Reference](https://docs.zenagent.ai/api#knowledge-bases) for:
- Creating knowledge bases
- Uploading documents
- Searching by vector similarity
- Managing document chunks

---

## Channels

Deploy agents across multiple communication channels.

### Web Widget

Embed your agent in a website:

```html
<script src="https://cdn.zenagent.ai/widget.js"></script>
<script>
  ZenAgent.init({
    agentId: 'agent_xyz',
    theme: {
      primaryColor: '#0066cc',
      position: 'bottom-right',
    },
  });
</script>
```

Configuration options:
- `primaryColor` — Button and accent color
- `backgroundColor` — Chat window background
- `textColor` — Message text color
- `position` — Widget position (bottom-right, bottom-left)
- `greeting` — Initial greeting message

### Slack Integration

Deploy agents to Slack channels.

1. Create a Slack app at https://api.slack.com/apps
2. Copy the Bot Token and Signing Secret
3. Configure in agent:

```typescript
defineAgent({
  name: 'Support Bot',
  channels: {
    slack: {
      enabled: true,
      botToken: process.env.SLACK_BOT_TOKEN,
      signingSecret: process.env.SLACK_SIGNING_SECRET,
      channels: ['#support', '#sales'],
    },
  },
  // ...
});
```

### Webhooks

Trigger agents via webhooks.

```typescript
// Create a webhook endpoint via the API
POST /v1/webhooks
{
  "agentId": "agent_xyz",
  "name": "Form Submissions",
  "triggerName": "form.submitted"
}

// Response includes webhook URL:
{
  "url": "https://webhooks.zenagent.ai/webhook_xyz",
  "secret": "whk_secret_xxx"
}

// POST to the webhook URL
POST https://webhooks.zenagent.ai/webhook_xyz
{
  "userId": "user_123",
  "message": "I need help with my order"
}

// Agent processes the request and responds
```

---

## Error Handling

Handle errors gracefully.

### Agent Errors

```typescript
import { Agent, AgentError } from '@zenagent/sdk';

try {
  const response = await agent.run('Hello');
  console.log(response.content);
} catch (error) {
  if (error instanceof AgentError) {
    console.error('Agent error:', error.message);
    console.error('Cause:', error.cause);
  } else {
    console.error('Unknown error:', error);
  }
}
```

### Tool Errors

```typescript
const myTool = defineTool({
  name: 'api-call',
  description: 'Call external API',
  parameters: z.object({}),
  handler: async () => {
    try {
      const response = await fetch('https://api.example.com/endpoint');
      if (!response.ok) {
        throw new Error(`API error: ${response.statusText}`);
      }
      return response.json();
    } catch (error) {
      // Tool errors become part of the conversation
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  },
});
```

### Validation Errors

```typescript
import { ToolValidationError, ToolExecutionError } from '@zenagent/sdk';

try {
  await tool.handler({ invalidInput: 'value' });
} catch (error) {
  if (error instanceof ToolValidationError) {
    console.error('Validation failed:', error.zodError.flatten());
  } else if (error instanceof ToolExecutionError) {
    console.error('Execution failed:', error.cause);
  }
}
```

### Retry Strategies

```typescript
const retryTool = defineTool({
  name: 'flaky-api',
  description: 'API that sometimes fails',
  parameters: z.object({}),
  handler: async () => {
    const maxRetries = 3;
    let lastError: Error | null = null;

    for (let i = 0; i < maxRetries; i++) {
      try {
        const response = await fetch('https://api.example.com/endpoint');
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.json();
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        // Exponential backoff: 100ms, 200ms, 400ms
        await new Promise(resolve => setTimeout(resolve, 100 * Math.pow(2, i)));
      }
    }

    throw lastError;
  },
});
```

---

## Advanced Topics

### Custom Memory Strategies

Implement custom memory by extending the base interface:

```typescript
interface MemoryStrategy {
  addMessage(message: ChatMessage): void;
  getMessages(): ChatMessage[];
  clear(): void;
}
```

### Context Sizing

Control LLM request size:

```typescript
// Smaller context = faster, cheaper responses
memory: { strategy: 'sliding-window', maxMessages: 5 }

// Larger context = better understanding of full conversation
memory: { strategy: 'sliding-window', maxMessages: 50 }
```

### Custom Provider Implementation

Create custom providers by implementing the `LLMProvider` interface.

---

## Best Practices

1. **Keep system prompts concise**: Long prompts increase latency and cost
2. **Test tools thoroughly**: Tool failures should be graceful
3. **Use typed parameters**: Zod schemas prevent invalid inputs
4. **Monitor token usage**: Track cumulative tokens across turns
5. **Handle timeouts**: Long-running tools should have appropriate timeouts
6. **Version your agents**: Use meaningful commit messages in deployments

---

For more help:
- API Reference: `/docs/api.md`
- Quick Start: `/docs/quickstart.md`
- Platform Docs: https://docs.zenagent.ai
