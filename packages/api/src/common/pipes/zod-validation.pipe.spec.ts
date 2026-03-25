import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { BadRequestException } from '@nestjs/common';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const TestSchema = z.object({
  name: z.string().min(1),
  age: z.number().int().positive().optional(),
});

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(TestSchema);
  const mockMeta = { type: 'body' as const, metatype: Object, data: '' };

  it('passes valid data through unchanged', () => {
    const input = { name: 'Alice', age: 30 };
    const result = pipe.transform(input, mockMeta);

    expect(result).toEqual(input);
  });

  it('strips unknown fields (Zod strip mode)', () => {
    const input = { name: 'Bob', unknownField: 'x' };
    const result = pipe.transform(input, mockMeta) as { name: string; unknownField?: string };

    expect(result.name).toBe('Bob');
    expect(result.unknownField).toBeUndefined();
  });

  it('throws BadRequestException for invalid data', () => {
    expect(() => pipe.transform({ name: '' }, mockMeta)).toThrow(BadRequestException);
  });

  it('includes field path in validation error details', () => {
    try {
      pipe.transform({ age: -1 }, mockMeta);
    } catch (err) {
      expect(err).toBeInstanceOf(BadRequestException);
      const response = (err as BadRequestException).getResponse() as {
        details: Array<{ path: string }>;
      };
      expect(response.details.some((d) => d.path === 'name')).toBe(true);
    }
  });

  it('throws BadRequestException with message "Validation failed"', () => {
    try {
      pipe.transform({}, mockMeta);
    } catch (err) {
      const response = (err as BadRequestException).getResponse() as { message: string };
      expect(response.message).toBe('Validation failed');
    }
  });
});
