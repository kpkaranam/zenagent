import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/**
 * Shape of the authenticated user attached to the request by AuthGuard.
 */
export interface AuthenticatedUser {
  id: string;
  workspaceId: string;
  email?: string;
  name?: string;
  role?: string;
}

/**
 * Parameter decorator that extracts the current authenticated user from the request.
 *
 * Usage:
 *   async getAgents(@CurrentUser() user: AuthenticatedUser) { ... }
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    return request.user;
  },
);
