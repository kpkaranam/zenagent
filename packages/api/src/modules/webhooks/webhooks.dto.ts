/**
 * Zod validation DTOs for the Webhooks module.
 * Used with ZodValidationPipe to validate incoming request bodies and query strings.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Create endpoint
// ---------------------------------------------------------------------------

export const CreateEndpointDtoSchema = z.object({
  name: z.string().min(1, 'name is required').max(100),
  triggerName: z
    .string()
    .min(1, 'triggerName is required')
    .max(100)
    .regex(/^[a-z0-9_-]+$/, 'triggerName must be lowercase alphanumeric with hyphens/underscores'),
});

export type CreateEndpointDto = z.infer<typeof CreateEndpointDtoSchema>;

// ---------------------------------------------------------------------------
// Update endpoint
// ---------------------------------------------------------------------------

export const UpdateEndpointDtoSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  isActive: z.boolean().optional(),
  rateLimit: z.number().int().positive().max(10000).optional(),
});

export type UpdateEndpointDto = z.infer<typeof UpdateEndpointDtoSchema>;

// ---------------------------------------------------------------------------
// List endpoints query
// ---------------------------------------------------------------------------

export const ListEndpointsQueryDtoSchema = z.object({
  agentId: z.string().uuid().optional(),
});

export type ListEndpointsQueryDto = z.infer<typeof ListEndpointsQueryDtoSchema>;

// ---------------------------------------------------------------------------
// List events query
// ---------------------------------------------------------------------------

export const ListEventsQueryDtoSchema = z.object({
  status: z
    .enum(['pending', 'processing', 'delivered', 'failed', 'dead_letter'])
    .optional(),
  limit: z.coerce.number().int().positive().max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListEventsQueryDto = z.infer<typeof ListEventsQueryDtoSchema>;
