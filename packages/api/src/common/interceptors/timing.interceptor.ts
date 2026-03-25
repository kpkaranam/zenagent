import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { FastifyReply, FastifyRequest } from 'fastify';

/**
 * Global timing interceptor.
 *
 * Responsibilities:
 *  1. Records the wall-clock start time when the request enters the pipeline.
 *  2. On response (success or error), appends an `X-Response-Time` header
 *     containing the elapsed milliseconds (e.g. `42ms`).
 *  3. Logs the request duration at DEBUG level using the NestJS Logger so the
 *     output can be silenced in tests without suppressing warnings/errors.
 */
@Injectable()
export class TimingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(TimingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const startTime = Date.now();
    const http = context.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const response = http.getResponse<FastifyReply>();

    const finalize = (): void => {
      const elapsed = Date.now() - startTime;
      const headerValue = `${elapsed}ms`;

      // Fastify's `header()` is idempotent — safe to call after flush.
      try {
        response.header('X-Response-Time', headerValue);
      } catch {
        // Header may already be sent in edge cases; silently ignore.
      }

      this.logger.debug(
        `${request.method ?? 'UNKNOWN'} ${request.url} completed in ${headerValue}`,
      );
    };

    return next.handle().pipe(
      tap({
        next: finalize,
        error: finalize,
      }),
    );
  }
}
