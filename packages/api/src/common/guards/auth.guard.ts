import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

/**
 * Stub authentication guard.
 * Validates Clerk JWT or API key from the incoming request.
 *
 * TODO: Integrate @clerk/backend to verify JWT and resolve the user.
 * TODO: Support X-API-Key header validation against hashed keys in DB.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Record<string, unknown>>();

    const authHeader = request['headers'] as Record<string, string> | undefined;
    const authorization = authHeader?.['authorization'];
    const apiKey = authHeader?.['x-api-key'];

    if (!authorization && !apiKey) {
      throw new UnauthorizedException('Authentication required');
    }

    // TODO: implement Clerk JWT verification
    // TODO: implement API key lookup and validation
    // Stub: attach a placeholder user to the request
    (request as Record<string, unknown>)['user'] = {
      id: 'stub-user-id',
      workspaceId: 'stub-workspace-id',
    };

    return true;
  }
}
