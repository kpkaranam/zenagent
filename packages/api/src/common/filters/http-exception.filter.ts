import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { FastifyReply, FastifyRequest } from 'fastify';

/**
 * Standard API error response shape following the ZenAgent ApiResponse contract.
 */
export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  timestamp: string;
  path: string;
}

/**
 * Global exception filter.
 * Catches HttpExceptions, ValidationErrors and generic unhandled Errors and
 * serialises them into the ZenAgent standard ApiErrorResponse format.
 *
 * Logging severity:
 *   - 4xx responses → logger.warn
 *   - 5xx responses → logger.error
 *
 * Development mode (NODE_ENV !== 'production'):
 *   - Stack trace is included in `error.details.stack`
 *
 * Production mode:
 *   - Internal 5xx details are suppressed to avoid information leakage.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<FastifyReply>();
    const request = ctx.getRequest<FastifyRequest>();

    const isDev = process.env['NODE_ENV'] !== 'production';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let code = 'INTERNAL_ERROR';
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const resp = exceptionResponse as Record<string, unknown>;
        // Prefer code from custom exceptions (set as top-level property).
        if (typeof resp['code'] === 'string') {
          code = resp['code'];
        }
        if (typeof resp['message'] === 'string') {
          message = resp['message'];
        } else if (Array.isArray(resp['message'])) {
          // NestJS class-validator pipes nest messages as an array.
          message = (resp['message'] as string[]).join('; ');
        }
        if (resp['details'] !== undefined) {
          details = resp['details'];
        }
      }

      // Only fall back to status-based code when the exception did not carry one.
      if (code === 'INTERNAL_ERROR') {
        code = this.statusToCode(status);
      }

      // Attach stack in development for easier debugging.
      if (isDev && exception.stack) {
        details = { ...(details as Record<string, unknown> | undefined), stack: exception.stack };
      }

      if (status >= 500) {
        this.logger.error(
          `[${code}] ${request.method ?? 'UNKNOWN'} ${request.url} → ${status}: ${message}`,
          exception instanceof Error ? exception.stack : undefined,
        );
      } else {
        this.logger.warn(
          `[${code}] ${request.method ?? 'UNKNOWN'} ${request.url} → ${status}: ${message}`,
        );
      }
    } else if (exception instanceof Error) {
      // Unhandled non-HTTP error — always 500.
      message = isDev ? exception.message : 'Internal server error';
      if (isDev) {
        details = { stack: exception.stack };
      }
      this.logger.error(
        `Unhandled error on ${request.method ?? 'UNKNOWN'} ${request.url}: ${exception.message}`,
        exception.stack,
      );
    } else {
      // Unknown throw value.
      this.logger.error(`Unknown exception type thrown on ${request.url}`, String(exception));
    }

    const body: ApiErrorResponse = {
      success: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
      timestamp: new Date().toISOString(),
      path: request.url,
    };

    response.status(status).send(body);
  }

  /**
   * Maps an HTTP status code to a ZenAgent error code string.
   * Custom exceptions override this via their `code` property.
   */
  private statusToCode(status: number): string {
    const mapping: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      422: 'UNPROCESSABLE_ENTITY',
      429: 'RATE_LIMITED',
      500: 'INTERNAL_ERROR',
      503: 'SERVICE_UNAVAILABLE',
    };
    return mapping[status] ?? 'INTERNAL_ERROR';
  }
}
