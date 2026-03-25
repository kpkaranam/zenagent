import {
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { RequestAuth } from '../../common/decorators/current-user.decorator.js';
import { AuditService } from './audit.service.js';
import type { AuditQueryFilters } from './audit.service.js';

/**
 * Raw query-param shape for GET /v1/audit-logs.
 */
interface AuditLogQueryParams {
  userId?: string;
  action?: string;
  resourceType?: string;
  startDate?: string;
  endDate?: string;
  limit?: string;
  offset?: string;
}

/**
 * Audit logs controller.
 *
 * Routes (relative to the global /v1 prefix):
 *   GET /audit-logs         - Query audit logs with optional filters (owner only)
 *   GET /audit-logs/recent  - Most recent activity for the workspace (owner only)
 *
 * Both routes require a valid Clerk JWT and derive the workspace from the
 * authenticated user's context.
 *
 * TODO: Add an `@Roles('owner')` guard once a role-based guard is implemented.
 */
@Controller('audit-logs')
@UseGuards(AuthGuard)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  /**
   * GET /v1/audit-logs/recent
   *
   * Returns the most recent audit entries for the caller's workspace,
   * sorted newest-first.
   *
   * Query params:
   *   - limit  (optional, default 20)
   */
  @Get('recent')
  async getRecentActivity(
    @CurrentUser() user: RequestAuth,
    @Query('limit') limitParam?: string,
  ) {
    const workspaceId = user.workspaceId ?? '';
    const limit = limitParam ? Math.max(1, parseInt(limitParam, 10)) : 20;
    const logs = await this.auditService.getRecentActivity(workspaceId, limit);
    return { data: logs };
  }

  /**
   * GET /v1/audit-logs
   *
   * Query audit logs for the caller's workspace with optional predicates
   * and pagination.
   *
   * Query params:
   *   - userId       (optional) Filter by acting user
   *   - action       (optional) Filter by action name  (e.g. 'agent.created')
   *   - resourceType (optional) Filter by resource type (e.g. 'agent')
   *   - startDate    (optional) ISO-8601 lower bound on createdAt
   *   - endDate      (optional) ISO-8601 upper bound on createdAt
   *   - limit        (optional, default 50)
   *   - offset       (optional, default 0)
   */
  @Get()
  async queryLogs(
    @CurrentUser() user: RequestAuth,
    @Query() params: AuditLogQueryParams,
  ) {
    const workspaceId = user.workspaceId ?? '';

    const filters: AuditQueryFilters = {};
    if (params.userId) filters.userId = params.userId;
    if (params.action) filters.action = params.action;
    if (params.resourceType) filters.resourceType = params.resourceType;
    if (params.startDate) filters.startDate = new Date(params.startDate);
    if (params.endDate) filters.endDate = new Date(params.endDate);
    if (params.limit) filters.limit = Math.max(1, parseInt(params.limit, 10));
    if (params.offset) filters.offset = Math.max(0, parseInt(params.offset, 10));

    const { logs, total } = await this.auditService.query(workspaceId, filters);
    return { data: logs, total };
  }
}
