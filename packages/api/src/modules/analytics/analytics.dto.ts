/**
 * Zod validation DTOs for the Analytics module.
 * Used with ZodValidationPipe to validate incoming query parameters.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** ISO-8601 date string that coerces into a Date object. */
const IsoDateSchema = z
  .string()
  .refine((v) => !isNaN(Date.parse(v)), { message: 'Must be a valid ISO-8601 date string' })
  .transform((v) => new Date(v));

/** Validate start <= end and produce a DateRange. */
export const DateRangeSchema = z
  .object({
    startDate: IsoDateSchema,
    endDate: IsoDateSchema,
  })
  .refine((r) => r.startDate <= r.endDate, {
    message: 'startDate must be before or equal to endDate',
  });

export type DateRangeDto = z.infer<typeof DateRangeSchema>;

// ---------------------------------------------------------------------------
// Per-endpoint query schemas
// ---------------------------------------------------------------------------

export const OverviewQuerySchema = DateRangeSchema;
export type OverviewQueryDto = DateRangeDto;

export const TimeSeriesQuerySchema = DateRangeSchema.and(
  z.object({
    metric: z.enum(['conversations', 'messages', 'unique_users', 'response_time', 'error_rate']),
    granularity: z.enum(['hour', 'day', 'week']).default('day'),
  }),
);
export type TimeSeriesQueryDto = z.infer<typeof TimeSeriesQuerySchema>;

export const AgentMetricsQuerySchema = DateRangeSchema;
export type AgentMetricsQueryDto = DateRangeDto;

export const TopAgentsQuerySchema = DateRangeSchema.and(
  z.object({
    limit: z
      .string()
      .optional()
      .transform((v) => (v !== undefined ? parseInt(v, 10) : 10))
      .pipe(z.number().int().min(1).max(100)),
  }),
);
export type TopAgentsQueryDto = z.infer<typeof TopAgentsQuerySchema>;

export const ErrorMetricsQuerySchema = DateRangeSchema;
export type ErrorMetricsQueryDto = DateRangeDto;

export const ConversationStatsQuerySchema = DateRangeSchema;
export type ConversationStatsQueryDto = DateRangeDto;
