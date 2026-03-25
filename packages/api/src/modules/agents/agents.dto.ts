/**
 * Zod validation DTOs for the Agents module.
 * Used with ZodValidationPipe to validate incoming request bodies and query strings.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// AgentConfig schema (mirrors the shared AgentConfig interface)
// ---------------------------------------------------------------------------

const LLMConfigSchema = z.object({
  provider: z.enum(['openai', 'anthropic', 'google']),
  model: z.string().min(1, 'model is required'),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().positive().optional(),
  fallback: z.lazy((): z.ZodTypeAny => z.array(LLMConfigSchema)).optional(),
});

const ToolDefinitionSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  parameters: z.record(z.unknown()),
  handler: z.string().optional(),
});

const MemoryConfigSchema = z.object({
  strategy: z.enum(['sliding-window', 'summary', 'full']),
  maxMessages: z.number().int().positive().optional(),
});

const WebWidgetThemeSchema = z.object({
  primaryColor: z.string(),
  backgroundColor: z.string(),
  textColor: z.string(),
  position: z.enum(['bottom-right', 'bottom-left']),
});

const WebChannelConfigSchema = z.object({
  enabled: z.boolean(),
  theme: WebWidgetThemeSchema.optional(),
  greeting: z.string().optional(),
});

const SlackChannelConfigSchema = z.object({
  enabled: z.boolean(),
  botToken: z.string().optional(),
  signingSecret: z.string().optional(),
  channels: z.array(z.string()).optional(),
});

const ChannelConfigSchema = z.object({
  web: WebChannelConfigSchema.optional(),
  slack: SlackChannelConfigSchema.optional(),
});

export const AgentConfigSchema = z.object({
  name: z.string().min(1, 'config.name is required'),
  description: z.string().optional(),
  systemPrompt: z.string().min(1, 'systemPrompt is required'),
  llm: LLMConfigSchema,
  tools: z.array(ToolDefinitionSchema).optional(),
  memory: MemoryConfigSchema.optional(),
  channels: ChannelConfigSchema.optional(),
});

// ---------------------------------------------------------------------------
// CreateAgentDto
// ---------------------------------------------------------------------------

export const CreateAgentDtoSchema = z.object({
  name: z
    .string()
    .min(1, 'name is required')
    .max(100, 'name must be at most 100 characters'),
  description: z
    .string()
    .max(500, 'description must be at most 500 characters')
    .optional(),
  config: AgentConfigSchema,
});

export type CreateAgentDto = z.infer<typeof CreateAgentDtoSchema>;

// ---------------------------------------------------------------------------
// UpdateAgentDto
// ---------------------------------------------------------------------------

export const UpdateAgentDtoSchema = z.object({
  name: z
    .string()
    .min(1, 'name cannot be empty')
    .max(100, 'name must be at most 100 characters')
    .optional(),
  description: z
    .string()
    .max(500, 'description must be at most 500 characters')
    .optional(),
  config: AgentConfigSchema.optional(),
});

export type UpdateAgentDto = z.infer<typeof UpdateAgentDtoSchema>;

// ---------------------------------------------------------------------------
// ListAgentsQueryDto
// ---------------------------------------------------------------------------

export const ListAgentsQueryDtoSchema = z.object({
  status: z.enum(['draft', 'active', 'inactive', 'archived']).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListAgentsQueryDto = z.infer<typeof ListAgentsQueryDtoSchema>;

// ---------------------------------------------------------------------------
// DeployAgentDto
// ---------------------------------------------------------------------------

export const DeployAgentDtoSchema = z.object({
  versionId: z.string().uuid('versionId must be a valid UUID').optional(),
  commitMessage: z
    .string()
    .max(500, 'commitMessage must be at most 500 characters')
    .optional(),
});

export type DeployAgentDto = z.infer<typeof DeployAgentDtoSchema>;

// ---------------------------------------------------------------------------
// RollbackAgentDto
// ---------------------------------------------------------------------------

export const RollbackAgentDtoSchema = z.object({
  version: z
    .number({ required_error: 'version is required' })
    .int('version must be an integer')
    .positive('version must be a positive integer'),
});

export type RollbackAgentDto = z.infer<typeof RollbackAgentDtoSchema>;

// ---------------------------------------------------------------------------
// DeploymentHistoryQueryDto
// ---------------------------------------------------------------------------

export const DeploymentHistoryQueryDtoSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type DeploymentHistoryQueryDto = z.infer<typeof DeploymentHistoryQueryDtoSchema>;
