import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { WebhooksService } from './webhooks.service.js';

/**
 * Webhooks controller.
 *
 * Authenticated management routes (relative to /v1 prefix):
 *   POST   /agents/:id/webhooks               - Create webhook endpoint
 *   GET    /agents/:id/webhooks               - List webhooks for agent
 *   PATCH  /agents/:id/webhooks/:whId         - Update webhook config
 *   DELETE /agents/:id/webhooks/:whId         - Delete webhook endpoint
 *   GET    /agents/:id/webhooks/:whId/events  - List recent events
 *
 * Public inbound route (no auth — validated by HMAC signature):
 *   POST   /webhooks/:agentId/:triggerName    - Receive inbound webhook event
 */
@Controller()
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  /** POST /v1/agents/:id/webhooks */
  @Post('agents/:id/webhooks')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async createWebhook(
    @Param('id') agentId: string,
    @Body() body: { triggerName: string; rateLimitPerMinute?: number; ipAllowlist?: string[] },
  ) {
    // TODO: implement — generate HMAC secret, persist endpoint
    return {
      id: 'stub-webhook-id',
      agentId,
      triggerName: body.triggerName,
      url: `/webhooks/${agentId}/${body.triggerName}`,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
  }

  /** GET /v1/agents/:id/webhooks */
  @Get('agents/:id/webhooks')
  @UseGuards(AuthGuard)
  async listWebhooks(@Param('id') agentId: string) {
    // TODO: implement
    return { data: [], agentId };
  }

  /** PATCH /v1/agents/:id/webhooks/:whId */
  @Patch('agents/:id/webhooks/:whId')
  @UseGuards(AuthGuard)
  async updateWebhook(
    @Param('id') _agentId: string,
    @Param('whId') whId: string,
    @Body() body: Record<string, unknown>,
  ) {
    // TODO: implement
    return { id: whId, ...body };
  }

  /** DELETE /v1/agents/:id/webhooks/:whId */
  @Delete('agents/:id/webhooks/:whId')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteWebhook(
    @Param('id') _agentId: string,
    @Param('whId') _whId: string,
  ) {
    // TODO: implement
  }

  /** GET /v1/agents/:id/webhooks/:whId/events */
  @Get('agents/:id/webhooks/:whId/events')
  @UseGuards(AuthGuard)
  async listEvents(
    @Param('id') _agentId: string,
    @Param('whId') whId: string,
  ) {
    // TODO: implement
    return { data: [], webhookId: whId };
  }

  /**
   * POST /webhooks/:agentId/:triggerName
   * Public endpoint — no AuthGuard. Validated by HMAC-SHA256 signature.
   */
  @Post('webhooks/:agentId/:triggerName')
  @HttpCode(HttpStatus.ACCEPTED)
  async receiveWebhook(
    @Param('agentId') agentId: string,
    @Param('triggerName') triggerName: string,
    @Body() payload: Record<string, unknown>,
  ) {
    // TODO: validate HMAC signature from X-ZenAgent-Signature header
    // TODO: enqueue event for async processing via Redis
    void payload;
    return { received: true, agentId, triggerName };
  }
}
