import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import type { PaginationMeta } from '@zenagent/shared';

/**
 * Shape of a paginated payload that a controller may return directly.
 * When detected the interceptor hoists `meta` to the envelope level.
 */
interface PaginatedPayload<T> {
  data: T[];
  meta: PaginationMeta;
}

/** Type guard: returns true when `value` looks like a PaginatedPayload. */
function isPaginated<T>(value: unknown): value is PaginatedPayload<T> {
  if (value === null || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v['data']) &&
    v['meta'] !== null &&
    typeof v['meta'] === 'object' &&
    typeof (v['meta'] as Record<string, unknown>)['total'] === 'number'
  );
}

/**
 * Global response wrapper interceptor.
 *
 * Transforms every successful controller return value into the standard
 * ZenAgent envelope:
 *
 * ```json
 * // Scalar / object response
 * { "success": true, "data": { ... } }
 *
 * // Paginated list response (controller returns { data: [...], meta: {...} })
 * { "success": true, "data": [...], "meta": { "page": 1, ... } }
 * ```
 *
 * `null` / `undefined` controller returns (e.g. 204 No Content) are passed
 * through without wrapping so the HTTP adapter can handle them naturally.
 */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((value: unknown) => {
        // Do not wrap null / undefined (204-style responses).
        if (value === null || value === undefined) {
          return value;
        }

        // Already wrapped upstream — pass through.
        if (
          typeof value === 'object' &&
          value !== null &&
          'success' in (value as Record<string, unknown>)
        ) {
          return value;
        }

        // Paginated payload: hoist meta to envelope level.
        if (isPaginated(value)) {
          return {
            success: true,
            data: value.data,
            meta: value.meta,
          };
        }

        // Default scalar / object wrapping.
        return { success: true, data: value };
      }),
    );
  }
}
