import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  HttpCode,
  HttpStatus,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { RequestAuth } from '../../common/decorators/current-user.decorator.js';

/**
 * API keys controller.
 * Provides clean top-level routes for API key lifecycle management.
 *
 * Routes (relative to global /v1 prefix):
 *   POST   /api-keys       - Create a new API key (returns plaintext once)
 *   GET    /api-keys       - List workspace API keys (masked — no hash or plaintext)
 *   DELETE /api-keys/:id   - Revoke an API key
 */
@Controller('api-keys')
export class ApiKeysController {
  constructor(private readonly authService: AuthService) {}

  /**
   * POST /v1/api-keys
   * Create a new workspace API key.
   * The plain-text key is returned only in this response — store it securely.
   * Subsequent listing will only expose the key prefix and metadata.
   *
   * @param auth - Authenticated request context (must include workspaceId).
   * @param body - Key name, optional scope (defaults to 'deploy'), optional expiry.
   * @returns Key metadata merged with the one-time plaintext key field.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createApiKey(
    @CurrentUser() auth: RequestAuth,
    @Body() body: { name: string; scope?: string; expiresAt?: string },
  ) {
    if (!body.name?.trim()) {
      throw new BadRequestException('name is required');
    }

    const workspaceId = auth.workspaceId;
    if (!workspaceId) {
      throw new UnauthorizedException('No workspace associated with this session');
    }

    const { record, plainKey } = await this.authService.createApiKey(
      workspaceId,
      auth.userId ?? auth.apiKeyId ?? 'unknown',
      body.name.trim(),
      body.scope ?? 'deploy',
      body.expiresAt ? new Date(body.expiresAt) : undefined,
    );

    // Return metadata plus plaintext key — the hash is never exposed
    return { ...record, key: plainKey };
  }

  /**
   * GET /v1/api-keys
   * List all non-revoked API keys for the caller's workspace.
   * The response contains only safe metadata (prefix, scope, timestamps).
   * Neither the raw key nor the hash is included.
   *
   * @param auth - Authenticated request context (must include workspaceId).
   */
  @Get()
  async listApiKeys(@CurrentUser() auth: RequestAuth) {
    const workspaceId = auth.workspaceId;
    if (!workspaceId) {
      throw new UnauthorizedException('No workspace associated with this session');
    }

    const data = await this.authService.listApiKeys(workspaceId);
    return { data, workspaceId };
  }

  /**
   * DELETE /v1/api-keys/:id
   * Revoke an API key by its UUID.
   * The key must belong to the caller's workspace.
   *
   * @param id - UUID of the key to revoke.
   * @param auth - Authenticated request context (must include workspaceId).
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeApiKey(
    @Param('id') id: string,
    @CurrentUser() auth: RequestAuth,
  ): Promise<void> {
    const workspaceId = auth.workspaceId;
    if (!workspaceId) {
      throw new UnauthorizedException('No workspace associated with this session');
    }

    await this.authService.revokeApiKey(id, workspaceId);
  }
}
