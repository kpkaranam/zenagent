import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Headers,
  RawBodyRequest,
  Req,
  HttpCode,
  HttpStatus,
  BadRequestException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Webhook } from 'svix';
import { AuthService } from './auth.service.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { RequestAuth } from '../../common/decorators/current-user.decorator.js';

/**
 * Auth controller.
 * Manages API key lifecycle for workspace members and receives Clerk webhooks.
 *
 * Routes (relative to global /v1 prefix):
 *   POST   /auth/webhooks/clerk    - Clerk webhook receiver (public, svix-signed)
 *   POST   /auth/api-keys          - Create a new API key (owner/editor)
 *   GET    /auth/api-keys          - List API keys for workspace (any role)
 *   DELETE /auth/api-keys/:id      - Revoke an API key (owner)
 */
@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(private readonly authService: AuthService) {}

  // ─── Clerk Webhook ───────────────────────────────────────────────────────────

  /**
   * POST /v1/auth/webhooks/clerk
   * Receives signed Clerk webhook events and syncs user/org data to the DB.
   * Signature verification is performed using the svix library.
   * This route is public — it authenticates via the webhook signature, not JWT.
   */
  @Public()
  @Post('webhooks/clerk')
  @HttpCode(HttpStatus.NO_CONTENT)
  async handleClerkWebhook(
    @Req() req: RawBodyRequest<FastifyRequest>,
    @Headers('svix-id') svixId: string,
    @Headers('svix-timestamp') svixTimestamp: string,
    @Headers('svix-signature') svixSignature: string,
  ): Promise<void> {
    const secret = process.env.CLERK_WEBHOOK_SECRET;
    if (!secret) {
      this.logger.error('CLERK_WEBHOOK_SECRET is not set');
      throw new BadRequestException('Webhook secret not configured');
    }

    if (!svixId || !svixTimestamp || !svixSignature) {
      throw new UnauthorizedException('Missing svix signature headers');
    }

    // Retrieve the raw body for signature verification
    const rawBody = req.rawBody;
    if (!rawBody) {
      throw new BadRequestException('Raw body unavailable — ensure rawBody is enabled');
    }

    const wh = new Webhook(secret);
    let event: { type: string; data: Record<string, unknown> };

    try {
      event = wh.verify(rawBody.toString('utf8'), {
        'svix-id': svixId,
        'svix-timestamp': svixTimestamp,
        'svix-signature': svixSignature,
      }) as typeof event;
    } catch {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    this.logger.log(`Received Clerk webhook: ${event.type}`);

    switch (event.type) {
      case 'user.created':
      case 'user.updated': {
        const clerkUserId = event.data['id'] as string;
        if (!clerkUserId) {
          this.logger.warn(`Webhook ${event.type} missing user id`);
          return;
        }
        await this.authService.syncUserFromClerk(clerkUserId);
        break;
      }

      case 'organization.created': {
        const clerkOrgId = event.data['id'] as string;
        if (!clerkOrgId) {
          this.logger.warn(`Webhook organization.created missing org id`);
          return;
        }
        await this.authService.syncWorkspaceFromClerkOrg(clerkOrgId);
        break;
      }

      default:
        this.logger.debug(`Unhandled Clerk webhook event type: ${event.type}`);
    }
  }

  // ─── API Keys ────────────────────────────────────────────────────────────────

  /**
   * POST /v1/auth/api-keys
   * Create a new workspace API key.
   * The plain-text key is returned only in this response — store it securely.
   */
  @Post('api-keys')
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

    return { ...record, key: plainKey };
  }

  /**
   * GET /v1/auth/api-keys
   * List all non-revoked API keys for the user's workspace.
   */
  @Get('api-keys')
  async listApiKeys(@CurrentUser() auth: RequestAuth) {
    const workspaceId = auth.workspaceId;
    if (!workspaceId) {
      throw new UnauthorizedException('No workspace associated with this session');
    }

    const data = await this.authService.listApiKeys(workspaceId);
    return { data, workspaceId };
  }

  /**
   * DELETE /v1/auth/api-keys/:id
   * Revoke an API key by ID.
   */
  @Delete('api-keys/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeApiKey(@Param('id') id: string, @CurrentUser() auth: RequestAuth): Promise<void> {
    const workspaceId = auth.workspaceId;
    if (!workspaceId) {
      throw new UnauthorizedException('No workspace associated with this session');
    }

    await this.authService.revokeApiKey(id, workspaceId);
  }
}
