import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createClerkClient } from '@clerk/backend';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

/**
 * Global authentication guard.
 * Verifies Clerk JWT tokens from the Authorization header.
 * Routes decorated with @Public() bypass auth entirely.
 * API key authentication is handled by ApiKeyGuard.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly clerk = createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
  });

  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Record<string, unknown>>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException('Missing authentication token');
    }

    try {
      const payload = await this.clerk.verifyToken(token);
      (request as Record<string, unknown>)['auth'] = {
        userId: payload.sub,
        sessionId: (payload as Record<string, unknown>)['sid'],
      };
      return true;
    } catch {
      throw new UnauthorizedException('Invalid authentication token');
    }
  }

  /**
   * Extract a Bearer token from the Authorization header.
   * Returns null when absent or when only an API key header is present
   * (API key auth is delegated to ApiKeyGuard).
   */
  private extractToken(request: Record<string, unknown>): string | null {
    const headers = request['headers'] as Record<string, string | undefined> | undefined;
    const authHeader = headers?.['authorization'];

    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice(7);
    }

    return null;
  }
}
