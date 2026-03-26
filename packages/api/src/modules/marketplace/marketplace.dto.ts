/**
 * Zod validation DTOs for the Marketplace module.
 * Used with ZodValidationPipe to validate incoming request bodies and query strings.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Template categories
// ---------------------------------------------------------------------------

export const TemplateCategorySchema = z.enum([
  'customer-support',
  'sales',
  'hr',
  'operations',
  'marketing',
  'engineering',
  'custom',
]);

// ---------------------------------------------------------------------------
// AgentConfig (minimal — mirrors the agents module schema)
// ---------------------------------------------------------------------------

const LLMConfigSchema = z.object({
  provider: z.enum(['openai', 'anthropic', 'google']),
  model: z.string().min(1),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().positive().optional(),
});

const ToolDefinitionSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  parameters: z.record(z.unknown()),
  handler: z.string().optional(),
});

const AgentConfigSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  systemPrompt: z.string().min(1),
  llm: LLMConfigSchema,
  tools: z.array(ToolDefinitionSchema).optional(),
  memory: z
    .object({
      strategy: z.enum(['sliding-window', 'summary', 'full']),
      maxMessages: z.number().int().positive().optional(),
    })
    .optional(),
});

// ---------------------------------------------------------------------------
// SampleConversation
// ---------------------------------------------------------------------------

const SampleConversationTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string(),
});

// ---------------------------------------------------------------------------
// SubmitTemplateDtoSchema
// ---------------------------------------------------------------------------

export const SubmitTemplateDtoSchema = z.object({
  name: z
    .string()
    .min(1, 'name is required')
    .max(100, 'name must be at most 100 characters'),
  description: z
    .string()
    .min(1, 'description is required')
    .max(500, 'description must be at most 500 characters'),
  category: TemplateCategorySchema,
  tags: z.array(z.string()).default([]),
  config: AgentConfigSchema,
  sampleConversations: z.array(z.array(SampleConversationTurnSchema)).optional(),
});

export type SubmitTemplateDto = z.infer<typeof SubmitTemplateDtoSchema>;

// ---------------------------------------------------------------------------
// UpdateTemplateDtoSchema
// ---------------------------------------------------------------------------

export const UpdateTemplateDtoSchema = z.object({
  name: z
    .string()
    .min(1, 'name cannot be empty')
    .max(100, 'name must be at most 100 characters')
    .optional(),
  description: z
    .string()
    .max(500, 'description must be at most 500 characters')
    .optional(),
  category: TemplateCategorySchema.optional(),
  tags: z.array(z.string()).optional(),
  config: AgentConfigSchema.optional(),
  sampleConversations: z.array(z.array(SampleConversationTurnSchema)).optional(),
});

export type UpdateTemplateDto = z.infer<typeof UpdateTemplateDtoSchema>;

// ---------------------------------------------------------------------------
// ListTemplatesQueryDtoSchema
// ---------------------------------------------------------------------------

export const ListTemplatesQueryDtoSchema = z.object({
  category: TemplateCategorySchema.optional(),
  search: z.string().optional(),
  sortBy: z.enum(['popular', 'newest', 'rating']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListTemplatesQueryDto = z.infer<typeof ListTemplatesQueryDtoSchema>;

// ---------------------------------------------------------------------------
// InstallTemplateDtoSchema
// ---------------------------------------------------------------------------

export const InstallTemplateDtoSchema = z.object({
  workspaceId: z.string().uuid('workspaceId must be a valid UUID'),
});

export type InstallTemplateDto = z.infer<typeof InstallTemplateDtoSchema>;

// ---------------------------------------------------------------------------
// RateTemplateDtoSchema
// ---------------------------------------------------------------------------

export const RateTemplateDtoSchema = z.object({
  rating: z
    .number({ required_error: 'rating is required' })
    .int('rating must be an integer')
    .min(1, 'rating must be at least 1')
    .max(5, 'rating must be at most 5'),
  review: z.string().max(2000, 'review must be at most 2000 characters').optional(),
});

export type RateTemplateDto = z.infer<typeof RateTemplateDtoSchema>;

// ---------------------------------------------------------------------------
// GetRatingsQueryDtoSchema
// ---------------------------------------------------------------------------

export const GetRatingsQueryDtoSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
});

export type GetRatingsQueryDto = z.infer<typeof GetRatingsQueryDtoSchema>;
