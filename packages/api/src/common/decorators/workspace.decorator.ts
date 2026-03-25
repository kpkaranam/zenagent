import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/**
 * Shape of the resolved workspace context attached to the request.
 */
export interface WorkspaceContext {
  id: string;
  slug: string;
  plan: string;
}

/**
 * Parameter decorator that extracts the current workspace context from the request.
 * The workspace is resolved from the authenticated user's workspaceId by middleware.
 *
 * Usage:
 *   async getAgents(@Workspace() workspace: WorkspaceContext) { ... }
 */
export const Workspace = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): WorkspaceContext => {
    const request = ctx.switchToHttp().getRequest<{ workspace: WorkspaceContext }>();
    return request.workspace;
  },
);
