/**
 * Unit tests for Analytics DTO validation schemas.
 * Verifies that Zod schemas accept valid inputs and reject invalid ones.
 */

import { describe, it, expect } from 'vitest';
import {
  OverviewQuerySchema,
  TimeSeriesQuerySchema,
  TopAgentsQuerySchema,
} from '../analytics.dto.js';

describe('Analytics DTOs', () => {
  describe('OverviewQuerySchema (DateRangeSchema)', () => {
    it('accepts valid ISO-8601 date strings', () => {
      const result = OverviewQuerySchema.safeParse({
        startDate: '2026-01-01T00:00:00Z',
        endDate: '2026-01-31T23:59:59Z',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.startDate).toBeInstanceOf(Date);
        expect(result.data.endDate).toBeInstanceOf(Date);
      }
    });

    it('accepts date-only strings (YYYY-MM-DD)', () => {
      const result = OverviewQuerySchema.safeParse({
        startDate: '2026-01-01',
        endDate: '2026-01-31',
      });

      expect(result.success).toBe(true);
    });

    it('rejects when startDate is after endDate', () => {
      const result = OverviewQuerySchema.safeParse({
        startDate: '2026-02-01T00:00:00Z',
        endDate: '2026-01-01T00:00:00Z',
      });

      expect(result.success).toBe(false);
    });

    it('accepts when startDate equals endDate', () => {
      const result = OverviewQuerySchema.safeParse({
        startDate: '2026-01-15T00:00:00Z',
        endDate: '2026-01-15T00:00:00Z',
      });

      expect(result.success).toBe(true);
    });

    it('rejects non-date string', () => {
      const result = OverviewQuerySchema.safeParse({
        startDate: 'not-a-date',
        endDate: '2026-01-31T00:00:00Z',
      });

      expect(result.success).toBe(false);
    });

    it('rejects missing startDate', () => {
      const result = OverviewQuerySchema.safeParse({
        endDate: '2026-01-31T00:00:00Z',
      });

      expect(result.success).toBe(false);
    });

    it('rejects missing endDate', () => {
      const result = OverviewQuerySchema.safeParse({
        startDate: '2026-01-01T00:00:00Z',
      });

      expect(result.success).toBe(false);
    });
  });

  describe('TimeSeriesQuerySchema', () => {
    const validBase = {
      startDate: '2026-01-01T00:00:00Z',
      endDate: '2026-01-31T23:59:59Z',
    };

    it('accepts valid metric and granularity', () => {
      const result = TimeSeriesQuerySchema.safeParse({
        ...validBase,
        metric: 'conversations',
        granularity: 'day',
      });

      expect(result.success).toBe(true);
    });

    it('defaults granularity to "day" when omitted', () => {
      const result = TimeSeriesQuerySchema.safeParse({
        ...validBase,
        metric: 'messages',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.granularity).toBe('day');
      }
    });

    it('accepts all valid metric values', () => {
      const metrics = ['conversations', 'messages', 'unique_users', 'response_time', 'error_rate'];
      for (const metric of metrics) {
        const result = TimeSeriesQuerySchema.safeParse({ ...validBase, metric, granularity: 'day' });
        expect(result.success).toBe(true);
      }
    });

    it('accepts all valid granularity values', () => {
      const granularities = ['hour', 'day', 'week'];
      for (const granularity of granularities) {
        const result = TimeSeriesQuerySchema.safeParse({
          ...validBase,
          metric: 'conversations',
          granularity,
        });
        expect(result.success).toBe(true);
      }
    });

    it('rejects invalid metric value', () => {
      const result = TimeSeriesQuerySchema.safeParse({
        ...validBase,
        metric: 'invalid_metric',
        granularity: 'day',
      });

      expect(result.success).toBe(false);
    });

    it('rejects invalid granularity value', () => {
      const result = TimeSeriesQuerySchema.safeParse({
        ...validBase,
        metric: 'conversations',
        granularity: 'minute',
      });

      expect(result.success).toBe(false);
    });

    it('rejects missing metric', () => {
      const result = TimeSeriesQuerySchema.safeParse({
        ...validBase,
        granularity: 'day',
      });

      expect(result.success).toBe(false);
    });
  });

  describe('TopAgentsQuerySchema', () => {
    const validBase = {
      startDate: '2026-01-01T00:00:00Z',
      endDate: '2026-01-31T23:59:59Z',
    };

    it('parses limit from string to number', () => {
      const result = TopAgentsQuerySchema.safeParse({ ...validBase, limit: '5' });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.limit).toBe(5);
      }
    });

    it('defaults limit to 10 when omitted', () => {
      const result = TopAgentsQuerySchema.safeParse(validBase);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.limit).toBe(10);
      }
    });

    it('rejects limit of 0', () => {
      const result = TopAgentsQuerySchema.safeParse({ ...validBase, limit: '0' });

      expect(result.success).toBe(false);
    });

    it('rejects limit above 100', () => {
      const result = TopAgentsQuerySchema.safeParse({ ...validBase, limit: '101' });

      expect(result.success).toBe(false);
    });

    it('accepts limit of 1', () => {
      const result = TopAgentsQuerySchema.safeParse({ ...validBase, limit: '1' });

      expect(result.success).toBe(true);
    });

    it('accepts limit of 100', () => {
      const result = TopAgentsQuerySchema.safeParse({ ...validBase, limit: '100' });

      expect(result.success).toBe(true);
    });
  });
});
