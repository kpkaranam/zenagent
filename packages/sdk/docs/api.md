# ZenAgent SDK — API Reference

Complete reference for all exported classes, functions, and types.

## Table of Contents

1. [Core Classes](#core-classes)
2. [Factory Functions](#factory-functions)
3. [Memory Strategies](#memory-strategies)
4. [Providers](#providers)
5. [Streaming](#streaming)
6. [Client](#client)
7. [Types](#types)

---

## Core Classes

### Agent

The main execution engine for running agent conversations.

#### Constructor

```typescript
constructor(
  config: AgentConfig,
  options?: AgentOptions
)
```

**Parameters:**
- `config` (AgentConfig): Agent configuration from `defineAgent`
- `options.provider` (LLMProvider): LLM provider instance
- `options.tools` (Tool[]): Tools available to the agent

**Example:**
```typescript
const agent = new Agent(config, {
  provider: new OpenAIProvider({ apiKey: 'sk-...' }),
  tools: [myTool],
});
```

#### Properties

```typescript
agent.config: AgentConfig
```

Read-only agent configuration.

#### Methods

##### run(input: string, options?: RunOptions): Promise<AgentResponse>

Execute a single conversation turn and return the complete response.

**Parameters:**
- `input` (string): User message
- `options.conversationId` (string): Optional conversation ID for logging
- `options.metadata` (object): Arbitrary metadata
- `options.maxIterations` (number, default: 10): Max tool-call loops
- `options.signal` (AbortSignal): Cancellation signal

**Returns:** Promise resolving to:
```typescript
{
  content: string;
  toolCalls?: Array<{ name: string; input: unknown; output: unknown }>;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  iterations: number;
}
```

**Example:**
```typescript
const response = await agent.run('What is 2 + 2?');
console.log(response.content);       // "2 + 2 equals 4"
console.log(response.usage.totalTokens); // 145
```

##### stream(input: string, options?: RunOptions): AsyncGenerator<AgentStreamEvent>

Stream a conversation turn, yielding events as they arrive.

**Parameters:** Same as `run()`

**Yields:** Events of type:
```typescript
| { type: 'text'; content: string }
| { type: 'tool_call_start'; name: string; input: unknown }
| { type: 'tool_call_end'; name: string; output: unknown }
| { type: 'done'; response: AgentResponse }
| { type: 'error'; error: Error }
```

**Example:**
```typescript
for await (const event of agent.stream('Tell me a story')) {
  if (event.type === 'text') {
    process.stdout.write(event.content);
  } else if (event.type === 'done') {
    console.log('\nTokens:', event.response.usage.totalTokens);
  }
}
```

##### reset(): void

Clear all stored conversation history.

```typescript
agent.reset();
```

##### getHistory(): ChatMessage[]

Retrieve the current conversation history.

**Returns:** Array of messages:
```typescript
[
  { role: 'user', content: 'Hello' },
  { role: 'assistant', content: 'Hi there!' },
  { role: 'user', content: 'How are you?' },
]
```

##### toJSON(): AgentConfig

Serialize the agent configuration for deployment.

```typescript
const configJson = agent.toJSON();
// Send to API: POST /v1/agents/agent_xyz/deploy
```

---

### AgentError

Thrown when the Agent encounters an unrecoverable error.

```typescript
class AgentError extends Error {
  constructor(message: string, cause?: unknown)
}
```

**Properties:**
- `message` (string): Error description
- `cause` (unknown): Original error
- `name` (string): Always "AgentError"

**Example:**
```typescript
try {
  await agent.run('message');
} catch (error) {
  if (error instanceof AgentError) {
    console.error('Agent failed:', error.message);
    console.error('Cause:', error.cause);
  }
}
```

---

## Factory Functions

### defineAgent(config: AgentConfig): Agent

Create a validated, immutable agent configuration.

**Parameters:**
```typescript
{
  name: string;
  description?: string;
  systemPrompt: string;
  llm: LLMConfig;
  tools?: Tool[];
  memory?: MemoryConfig;
  channels?: ChannelConfig;
}
```

**Returns:** Frozen AgentConfig object

**Throws:** Error if validation fails

**Example:**
```typescript
const agent = defineAgent({
  name: 'Support Bot',
  systemPrompt: 'You are helpful.',
  llm: { provider: 'openai', model: 'gpt-4o' },
});
```

---

### defineTool(config: ToolConfig): Tool

Create a validated tool definition.

**Parameters:**
```typescript
{
  name: string;
  description: string;
  parameters: ZodSchema;
  handler: (input: any) => Promise<any>;
  timeoutMs?: number;
}
```

**Returns:** Frozen Tool object

**Throws:** Error if validation fails (name/description)

**Example:**
```typescript
const tool = defineTool({
  name: 'get-time',
  description: 'Get the current time',
  parameters: z.object({}),
  handler: async () => ({ time: new Date().toISOString() }),
});
```

---

### validateAgentConfig(config: unknown): ValidationResult

Safely validate an agent configuration without throwing.

**Parameters:**
- `config` (unknown): Configuration object to validate

**Returns:**
```typescript
{
  valid: true;
  config: AgentConfig;
} | {
  valid: false;
  errors: Record<string, string[]>;
}
```

**Example:**
```typescript
const result = validateAgentConfig(userConfig);
if (!result.valid) {
  console.error('Validation errors:', result.errors);
} else {
  const agent = new Agent(result.config);
}
```

---

### zodToJsonSchema(schema: ZodSchema): JsonSchemaObject

Convert a Zod schema to JSON Schema format.

Used internally for LLM function definitions.

**Parameters:**
- `schema` (ZodSchema): Zod validation schema

**Returns:** JSON Schema representation

**Example:**
```typescript
const schema = z.object({
  name: z.string(),
  age: z.number().int(),
});

const jsonSchema = zodToJsonSchema(schema);
// Returns:
// {
//   type: 'object',
//   properties: {
//     name: { type: 'string' },
//     age: { type: 'integer' },
//   },
//   required: ['name', 'age'],
// }
```

---

## Memory Strategies

### SlidingWindowMemory

Keep the N most recent messages.

```typescript
class SlidingWindowMemory implements MemoryStrategy {
  constructor(options?: { maxMessages: number })
  addMessage(message: ChatMessage): void
  getMessages(): ChatMessage[]
  clear(): void
}
```

**Example:**
```typescript
const memory = new SlidingWindowMemory({ maxMessages: 20 });
memory.addMessage({ role: 'user', content: 'Hello' });
const messages = memory.getMessages();
```

---

### SummaryMemory

Summarize older messages and keep recent ones.

```typescript
class SummaryMemory implements MemoryStrategy {
  constructor(options?: { maxMessages: number })
  addMessage(message: ChatMessage): void
  getMessages(): ChatMessage[]
  clear(): void
}
```

**Example:**
```typescript
const memory = new SummaryMemory({ maxMessages: 50 });
memory.addMessage({ role: 'user', content: 'Hello' });
```

---

### FullMemory

Keep all messages.

```typescript
class FullMemory implements MemoryStrategy {
  constructor()
  addMessage(message: ChatMessage): void
  getMessages(): ChatMessage[]
  clear(): void
}
```

**Example:**
```typescript
const memory = new FullMemory();
memory.addMessage({ role: 'user', content: 'Hello' });
```

---

### createMemoryStrategy(options: MemoryOptions): MemoryStrategy

Factory function to create memory instances.

**Parameters:**
```typescript
{
  strategy: 'sliding-window' | 'summary' | 'full';
  maxMessages?: number;
}
```

**Returns:** MemoryStrategy instance

**Example:**
```typescript
const memory = createMemoryStrategy({
  strategy: 'sliding-window',
  maxMessages: 20,
});
```

---

## Providers

### OpenAIProvider

Implements provider for OpenAI's API.

```typescript
class OpenAIProvider implements LLMProvider {
  constructor(options: OpenAIProviderOptions)
  chat(request: LLMChatRequest): Promise<LLMChatResponse>
  stream(request: LLMChatRequest): AsyncIterable<LLMStreamChunk>
}
```

**Constructor Options:**
```typescript
{
  apiKey: string;              // Required: OpenAI API key
  baseURL?: string;            // Optional: custom endpoint
  organization?: string;       // Optional: organization ID
}
```

**Example:**
```typescript
const provider = new OpenAIProvider({
  apiKey: process.env.OPENAI_API_KEY,
});

const response = await provider.chat({
  messages: [{ role: 'user', content: 'Hello' }],
  model: 'gpt-4o',
  temperature: 0.7,
});
```

---

### AnthropicProvider

Implements provider for Anthropic's API.

```typescript
class AnthropicProvider implements LLMProvider {
  constructor(options: AnthropicProviderOptions)
  chat(request: LLMChatRequest): Promise<LLMChatResponse>
  stream(request: LLMChatRequest): AsyncIterable<LLMStreamChunk>
}
```

**Constructor Options:**
```typescript
{
  apiKey: string;              // Required: Anthropic API key
  baseURL?: string;            // Optional: custom endpoint
}
```

**Example:**
```typescript
const provider = new AnthropicProvider({
  apiKey: process.env.ANTHROPIC_API_KEY,
});
```

---

### GoogleProvider

Implements provider for Google's API.

```typescript
class GoogleProvider implements LLMProvider {
  constructor(options: GoogleProviderOptions)
  chat(request: LLMChatRequest): Promise<LLMChatResponse>
  stream(request: LLMChatRequest): AsyncIterable<LLMStreamChunk>
}
```

**Constructor Options:**
```typescript
{
  apiKey: string;              // Required: Google API key
  baseURL?: string;            // Optional: custom endpoint
}
```

**Example:**
```typescript
const provider = new GoogleProvider({
  apiKey: process.env.GOOGLE_API_KEY,
});
```

---

### LLMGateway

Manages provider fallbacks, circuit breakers, and health monitoring.

```typescript
class LLMGateway implements LLMProvider {
  constructor(options?: LLMGatewayConfig)
  registerProvider(
    name: string,
    provider: LLMProvider,
    options?: ProviderRegistrationOptions
  ): void
  chat(request: LLMChatRequest): Promise<LLMChatResponse>
  stream(request: LLMChatRequest): AsyncIterable<LLMStreamChunk>
  getProviderHealth(): ProviderHealth
  getProviderUsage(): Record<string, ProviderUsage>
}
```

**Constructor Options:**
```typescript
{
  timeout?: number;            // Request timeout in ms (default: 30000)
  retries?: number;            // Retry attempts (default: 1)
  circuitBreaker?: {
    threshold: number;         // Fail count before opening (default: 5)
    resetAfterMs: number;      // Recovery interval (default: 60000)
  };
}
```

**Methods:**

##### registerProvider()
Register an LLM provider.

```typescript
gateway.registerProvider('openai', openaiProvider, {
  weight: 100,  // Higher = preferred
  healthCheck: async (provider) => {
    // Optional: custom health check
    return true;
  },
});
```

##### getProviderHealth()
Get health status of registered providers.

```typescript
const health = gateway.getProviderHealth();
// {
//   'openai': { healthy: true, lastChecked: Date, ... },
//   'anthropic': { healthy: false, ... }
// }
```

##### getProviderUsage()
Get usage statistics.

```typescript
const usage = gateway.getProviderUsage();
// {
//   'openai': { requestCount: 150, successCount: 148, ... },
//   'anthropic': { requestCount: 50, successCount: 50, ... }
// }
```

---

## Streaming

### SSETransport

Server-Sent Events transport for streaming responses.

```typescript
class SSETransport {
  constructor(options?: SSETransportOptions)
  send(event: SSEEvent): void
}
```

**Constructor Options:**
```typescript
{
  heartbeatInterval?: number;  // Keep-alive interval (default: 15000)
  encoder?: (data: any) => string; // Serializer (default: JSON.stringify)
}
```

**Example:**
```typescript
import { SSETransport } from '@zenagent/sdk';

const transport = new SSETransport();

// In Express handler
app.post('/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  for await (const event of agent.stream('message')) {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  }

  res.end();
});
```

---

### WebSocketTransport

WebSocket transport for bidirectional streaming.

```typescript
class WebSocketTransport {
  constructor(options?: WebSocketTransportOptions)
  send(message: WebSocketMessage): void
  on(event: 'message', handler: (msg: WebSocketMessage) => void): void
}
```

**Constructor Options:**
```typescript
{
  heartbeat?: boolean;         // Enable keep-alive (default: true)
  heartbeatInterval?: number;  // Keep-alive interval (default: 30000)
}
```

**Message Types:**
```typescript
type WebSocketMessage =
  | { type: 'text'; content: string }
  | { type: 'tool_call'; name: string; input: unknown }
  | { type: 'tool_result'; name: string; output: unknown }
  | { type: 'done'; usage: LLMUsage }
  | { type: 'error'; error: string };
```

**Example:**
```typescript
import { WebSocketTransport } from '@zenagent/sdk';

wss.on('connection', (ws) => {
  const transport = new WebSocketTransport();

  ws.on('message', async (data) => {
    const { message } = JSON.parse(data);

    for await (const event of agent.stream(message)) {
      transport.send(event);
    }
  });
});
```

---

## Client

### ZenAgentClient

Client for interacting with the ZenAgent API.

```typescript
class ZenAgentClient {
  constructor(options: ZenAgentClientOptions)

  // Agents
  agents.create(data: CreateAgentDto): Promise<Agent>
  agents.list(query?: ListAgentsQuery): Promise<PaginatedList<Agent>>
  agents.get(id: string): Promise<Agent>
  agents.update(id: string, data: UpdateAgentDto): Promise<Agent>
  agents.archive(id: string): Promise<void>

  // Conversations
  conversations.create(data: CreateConversationDto): Promise<Conversation>
  conversations.list(query?: ListConversationsQuery): Promise<PaginatedList<Conversation>>
  conversations.get(id: string): Promise<Conversation>
  conversations.sendMessage(id: string, content: string): Promise<Message>
  conversations.streamMessage(id: string, content: string): AsyncIterable<StreamEvent>
  conversations.end(id: string, status?: string): Promise<Conversation>

  // Knowledge Bases
  knowledgeBases.create(data: CreateKBDto): Promise<KnowledgeBase>
  knowledgeBases.list(): Promise<KnowledgeBase[]>
  knowledgeBases.search(id: string, query: string): Promise<SearchResult[]>

  // More methods for other resources...
}
```

**Constructor Options:**
```typescript
{
  baseUrl?: string;            // API base URL (default: https://api.zenagent.ai)
  apiKey?: string;             // API key for authentication
  authToken?: string;          // JWT token for authentication
}
```

**Example:**
```typescript
const client = new ZenAgentClient({
  apiKey: process.env.ZENAGENT_API_KEY,
});

const agent = await client.agents.get('agent_xyz');
console.log(agent.name);

const messages = await client.conversations.list({ agentId: 'agent_xyz' });
console.log(messages.data);
```

---

## Types

### LLMConfig

```typescript
interface LLMConfig {
  provider: 'openai' | 'anthropic' | 'google';
  model: string;
  temperature?: number;        // 0-2, default: provider-specific
  maxTokens?: number;
  fallback?: LLMConfig[];       // Fallback configurations
}
```

### AgentConfig

```typescript
interface AgentConfig {
  name: string;
  description?: string;
  systemPrompt: string;
  llm: LLMConfig;
  tools?: ToolDefinition[];
  memory?: MemoryConfig;
  channels?: ChannelConfig;
}
```

### MemoryConfig

```typescript
interface MemoryConfig {
  strategy: 'sliding-window' | 'summary' | 'full';
  maxMessages?: number;
}
```

### Tool

```typescript
interface Tool<TInput = unknown, TOutput = unknown> {
  name: string;
  description: string;
  parameters: ZodSchema<TInput>;
  handler: (input: TInput) => Promise<TOutput>;
  timeoutMs?: number;
}
```

### ToolDefinition

```typescript
interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;  // JSON Schema
  handler?: string;
}
```

### ChatMessage

```typescript
type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string }
  | { role: 'tool'; content: string };
```

### LLMChatRequest

```typescript
interface LLMChatRequest {
  messages: ChatMessage[];
  model: string;
  temperature?: number;
  maxTokens?: number;
  tools?: LLMToolDefinition[];
}
```

### LLMChatResponse

```typescript
interface LLMChatResponse {
  content: string;
  toolCalls?: LLMToolCall[];
  usage: LLMUsage;
}
```

### LLMStreamChunk

```typescript
interface LLMStreamChunk {
  delta?: string;              // Text delta
  toolCalls?: LLMToolCall[];
  usage?: LLMUsage;
  done: boolean;
}
```

### LLMUsage

```typescript
interface LLMUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}
```

### RunOptions

```typescript
interface RunOptions {
  conversationId?: string;
  metadata?: Record<string, unknown>;
  maxIterations?: number;      // default: 10
  signal?: AbortSignal;
}
```

### AgentResponse

```typescript
interface AgentResponse {
  content: string;
  toolCalls?: Array<{ name: string; input: unknown; output: unknown }>;
  usage: LLMUsage;
  iterations: number;
}
```

### AgentStreamEvent

```typescript
type AgentStreamEvent =
  | { type: 'text'; content: string }
  | { type: 'tool_call_start'; name: string; input: unknown }
  | { type: 'tool_call_end'; name: string; output: unknown }
  | { type: 'done'; response: AgentResponse }
  | { type: 'error'; error: Error };
```

### MemoryStrategy

```typescript
interface MemoryStrategy {
  addMessage(message: ChatMessage): void;
  getMessages(): ChatMessage[];
  clear(): void;
}
```

### LLMProvider

```typescript
interface LLMProvider {
  chat(request: LLMChatRequest): Promise<LLMChatResponse>;
  stream(request: LLMChatRequest): AsyncIterable<LLMStreamChunk>;
}
```

### PaginatedList

```typescript
interface PaginatedList<T> {
  data: T[];
  pagination: {
    page: number;
    perPage: number;
    total: number;
  };
}
```

---

## Error Classes

### ToolExecutionError

Thrown when a tool's handler fails.

```typescript
class ToolExecutionError extends Error {
  toolName: string;
  cause: unknown;
}
```

### ToolValidationError

Thrown when tool input fails Zod validation.

```typescript
class ToolValidationError extends Error {
  toolName: string;
  zodError: z.ZodError;
}
```

---

## Constants

```typescript
export const DEFAULT_TEMPERATURE = 0.7;
export const DEFAULT_MAX_TOKENS = 4096;
export const DEFAULT_MEMORY_STRATEGY = 'sliding-window' as const;
```

---

## Import Statement

```typescript
import {
  // Core
  Agent,
  AgentError,
  defineAgent,
  validateAgentConfig,
  defineTool,
  zodToJsonSchema,
  ToolExecutionError,
  ToolValidationError,

  // Memory
  SlidingWindowMemory,
  SummaryMemory,
  FullMemory,
  createMemoryStrategy,

  // Providers
  OpenAIProvider,
  AnthropicProvider,
  GoogleProvider,
  LLMGateway,

  // Streaming
  SSETransport,
  WebSocketTransport,

  // Client
  ZenAgentClient,

  // Types
  type AgentConfig,
  type MemoryConfig,
  type Tool,
  type ChatMessage,
  type LLMProvider,
  type LLMChatRequest,
  type LLMChatResponse,
  type AgentResponse,
  type AgentStreamEvent,
  type RunOptions,
} from '@zenagent/sdk';
```
