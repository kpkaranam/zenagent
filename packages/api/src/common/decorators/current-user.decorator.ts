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
 * Raw auth context set by AuthGuard on successful Clerk JWT verification.
 */
export interface RequestAuth {
  userId: string;
  sessionId?: string;
  workspaceId?: string;
  scope?: string;
  apiKeyId?: string;
}

/**
 * Parameter decorator that extracts the current authenticated user's auth context
 * from the request. The `auth` property is populated by AuthGuard (Clerk JWT)
 * or ApiKeyGuard (x-api-key) before the handler runs.
 *
 * Usage:
 *   async getAgents(@CurrentUser() user: AuthenticatedUser) { ... }
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestAuth => {
    const request = ctx.switchToHttp().getRequest<{ auth: RequestAuth }>();
    return request.auth;
  },
);
