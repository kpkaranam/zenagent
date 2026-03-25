/**
 * Zod validation DTOs for the KnowledgeBase module.
 * Used with ZodValidationPipe to validate incoming request bodies and query strings.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Knowledge base DTOs
// ---------------------------------------------------------------------------

export const CreateKnowledgeBaseDtoSchema = z.object({
  name: z.string().min(1, 'name is required').max(255),
  embeddingModel: z.string().optional(),
  chunkSize: z.number().int().positive().optional(),
  chunkOverlap: z.number().int().min(0).optional(),
});

export type CreateKnowledgeBaseDto = z.infer<typeof CreateKnowledgeBaseDtoSchema>;

/**
 * Extended schema for the POST /knowledge-bases endpoint which requires agentId
 * in the body (the KB is attached to a specific agent at creation time).
 */
export const CreateKnowledgeBaseWithAgentDtoSchema = CreateKnowledgeBaseDtoSchema.extend({
  agentId: z.string().uuid('agentId must be a valid UUID'),
});

export type CreateKnowledgeBaseWithAgentDto = z.infer<typeof CreateKnowledgeBaseWithAgentDtoSchema>;

export const UpdateKnowledgeBaseDtoSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  chunkSize: z.number().int().positive().optional(),
  chunkOverlap: z.number().int().min(0).optional(),
});

export type UpdateKnowledgeBaseDto = z.infer<typeof UpdateKnowledgeBaseDtoSchema>;

export const ListKnowledgeBasesQueryDtoSchema = z.object({
  agentId: z.string().uuid().optional(),
});

export type ListKnowledgeBasesQueryDto = z.infer<typeof ListKnowledgeBasesQueryDtoSchema>;

// ---------------------------------------------------------------------------
// Document DTOs
// ---------------------------------------------------------------------------

/** Query params accepted by listDocuments. Currently no filters, kept for extensibility. */
export const ListDocumentsQueryDtoSchema = z.object({});
export type ListDocumentsQueryDto = z.infer<typeof ListDocumentsQueryDtoSchema>;
