import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { AuthService } from '../../modules/auth/auth.service.js';

/**
 * API key authentication guard.
 * Extracts the raw key from the x-api-key header, hashes it with SHA-256,
 * and validates it against the api_keys table via AuthService.
 * On success, attaches workspace context to request.auth.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Record<string, unknown>>();
    const headers = request['headers'] as Record<string, string | undefined> | undefined;
    const rawKey = headers?.['x-api-key'];

    if (!rawKey) {
      throw new UnauthorizedException('Missing API key');
    }

    const keyHash = this.hashKey(rawKey);

    const result = await this.authService.validateApiKey(keyHash);
    if (!result) {
      throw new UnauthorizedException('Invalid or expired API key');
    }

    (request as Record<string, unknown>)['auth'] = {
      workspaceId: result.workspaceId,
      scope: result.scope,
      apiKeyId: result.apiKeyId,
    };

    return true;
  }

  /**
   * Hash the raw API key with SHA-256 (hex digest).
   */
  private hashKey(rawKey: string): string {
    return createHash('sha256').update(rawKey).digest('hex');
  }
}
