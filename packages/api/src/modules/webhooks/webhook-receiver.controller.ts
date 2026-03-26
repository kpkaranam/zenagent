/**
 * Webhook receiver controller.
 *
 * Public route (no AuthGuard — validated by HMAC-SHA256 signature):
 *   POST /hooks/:agentId/:triggerName
 *
 * Callers sign their request body with the shared secret using HMAC-SHA256
 * and provide the hex digest in the `X-ZenAgent-Signature` header.
 *
 * Processing pipeline:
 *   1. Look up endpoint by agentId + triggerName.
 *   2. Verify HMAC-SHA256 signature.
 *   3. Check rate limit.
 *   4. Check endpoint is active.
 *   5. Persist event record (status: 'pending').
 *   6. Execute agent (stub — full executor wired in later sprint).
 *   7. Persist response and update event status to 'delivered'.
 *   8. Return response to caller.
 */
import {
  Controller,
  Post,
  Param,
  Body,
  Headers,
  Req,
  HttpCode,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request } from 'express';
import { WebhooksService } from './webhooks.service.js';

@Controller('hooks')
export class WebhookReceiverController {
  private readonly logger = new Logger(WebhookReceiverController.name);

  constructor(private readonly webhooksService: WebhooksService) {}

  /**
   * POST /hooks/:agentId/:triggerName
   *
   * Public inbound webhook endpoint. No auth guard — security is based solely
   * on HMAC-SHA256 signature verification via `X-ZenAgent-Signature`.
   *
   * @param agentId     - Agent UUID from the URL path.
   * @param triggerName - Trigger name slug from the URL path.
   * @param signature   - HMAC-SHA256 hex digest of the raw request body.
   * @param payload     - Parsed JSON body.
   * @param req         - Raw Express request (used to obtain the raw body).
   */
  @Post(':agentId/:triggerName')
  @HttpCode(HttpStatus.ACCEPTED)
  async receive(
    @Param('agentId') agentId: string,
    @Param('triggerName') triggerName: string,
    @Headers('x-zenagent-signature') signature: string,
    @Body() payload: Record<string, unknown>,
    @Req() req: Request,
  ) {
    // Extract raw body string — populated by the rawBody middleware / body-parser rawBody option.
    // Fallback to JSON.stringify to allow tests without rawBody middleware.
    const rawBody: string =
      (req as Request & { rawBody?: Buffer | string }).rawBody?.toString() ??
      JSON.stringify(payload);

    this.logger.log(
      `Received webhook for agent=${agentId} trigger=${triggerName}`,
    );

    // Stub agent executor — full AgentExecutor wiring is deferred to a later sprint
    const executeAgent = async (
      _execAgentId: string,
      message: string,
    ): Promise<string> => {
      return `Agent processed webhook: ${message.slice(0, 200)}`;
    };

    const result = await this.webhooksService.processInbound(
      agentId,
      triggerName,
      rawBody,
      signature ?? '',
      payload,
      executeAgent,
    );

    return {
      received: true,
      eventId: result.eventId,
      agentResponse: result.agentResponse,
    };
  }
}
