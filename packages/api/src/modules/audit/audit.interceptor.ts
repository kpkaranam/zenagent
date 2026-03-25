import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AuditService } from './audit.service.js';
import { AUDIT_ACTION_KEY } from './audit.decorator.js';
import type { RequestAuth } from '../../common/decorators/current-user.decorator.js';

/** HTTP methods that represent write operations and should be auto-audited. */
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Optional interceptor that automatically creates an audit log entry for
 * write operations decorated with `@AuditAction`.
 *
 * Attach at the controller or module level:
 * ```typescript
 * @UseInterceptors(AuditInterceptor)
 * @Controller('agents')
 * export class AgentsController { ... }
 * ```
 *
 * Individual handler methods must also carry `@AuditAction('agent.created', 'agent')`
 * for the entry to be recorded.  GET requests are always skipped regardless of
 * whether the decorator is present.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    private readonly auditService: AuditService,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{
      method: string;
      url: string;
      ip?: string;
      auth?: RequestAuth;
      params?: Record<string, string>;
    }>();

    const { method } = request;

    // Only audit write operations.
    if (!WRITE_METHODS.has(method)) {
      return next.handle();
    }

    // Require an explicit @AuditAction decorator on the handler.
    const meta = this.reflector.get<{ action: string; resourceType?: string }>(
      AUDIT_ACTION_KEY,
      context.getHandler(),
    );

    if (!meta) {
      return next.handle();
    }

    return next.handle().pipe(
      tap({
        next: (responseBody: unknown) => {
          const auth = request.auth;
          if (!auth?.userId || !auth?.workspaceId) {
            this.logger.warn(
              `AuditInterceptor: missing auth context for ${method} ${request.url}`,
            );
            return;
          }

          // Attempt to extract a resource ID from the response body or route params.
          const body = responseBody as Record<string, unknown> | null | undefined;
          const resourceId =
            (body?.['id'] as string | undefined) ??
            (request.params?.['id'] as string | undefined) ??
            'unknown';

          void this.auditService.log({
            workspaceId: auth.workspaceId,
            userId: auth.userId,
            action: meta.action,
            resourceType: meta.resourceType ?? 'unknown',
            resourceId,
            ipAddress: request.ip,
          });
        },
      }),
    );
  }
}
