import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser, AuthenticatedUser } from '../../common/decorators/current-user.decorator.js';
import { AuthService } from './auth.service.js';

/**
 * Auth controller.
 * Manages API key lifecycle for workspace members.
 *
 * Routes (relative to global /v1 prefix):
 *   POST   /auth/api-keys       - Create a new API key (owner/editor)
 *   GET    /auth/api-keys       - List API keys for workspace (any role)
 *   DELETE /auth/api-keys/:id   - Revoke an API key (owner)
 */
@Controller('auth')
@UseGuards(AuthGuard)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * POST /v1/auth/api-keys
   * Create a new workspace API key.
   */
  @Post('api-keys')
  @HttpCode(HttpStatus.CREATED)
  async createApiKey(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { name: string; scope?: string; expiresAt?: string },
  ) {
    // TODO: implement
    return {
      id: 'stub-api-key-id',
      name: body.name,
      key: 'za_live_stub_key_value',
      keyPrefix: 'za_live_',
      scope: body.scope ?? 'deploy',
      workspaceId: user.workspaceId,
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * GET /v1/auth/api-keys
   * List all non-revoked API keys for the user's workspace.
   */
  @Get('api-keys')
  async listApiKeys(@CurrentUser() user: AuthenticatedUser) {
    // TODO: implement
    return {
      data: [],
      workspaceId: user.workspaceId,
    };
  }

  /**
   * DELETE /v1/auth/api-keys/:id
   * Revoke an API key by ID.
   */
  @Delete('api-keys/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeApiKey(
    @Param('id') id: string,
    @CurrentUser() _user: AuthenticatedUser,
  ) {
    // TODO: implement
    void id;
  }
}
