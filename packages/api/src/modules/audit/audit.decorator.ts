import { SetMetadata } from '@nestjs/common';

/**
 * Metadata key used by AuditInterceptor to identify audit-decorated handlers.
 */
export const AUDIT_ACTION_KEY = 'audit:action';
export const AUDIT_RESOURCE_TYPE_KEY = 'audit:resourceType';

/**
 * Marks a controller method for automatic audit logging.
 * The AuditInterceptor reads this metadata and creates an audit log entry
 * after the handler completes successfully.
 *
 * @param action - Dot-namespaced action identifier (e.g. 'agent.created')
 * @param resourceType - The resource type being acted on (e.g. 'agent', 'workspace')
 *
 * @example
 * ```typescript
 * @Post()
 * @AuditAction('agent.created', 'agent')
 * async create(@Body() body: CreateAgentDto) { ... }
 * ```
 */
export const AuditAction = (action: string, resourceType?: string) =>
  SetMetadata(AUDIT_ACTION_KEY, { action, resourceType });
