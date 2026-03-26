import { Module } from '@nestjs/common';
import { WebhooksController } from './webhooks.controller.js';
import { WebhookReceiverController } from './webhook-receiver.controller.js';
import { WebhooksService } from './webhooks.service.js';

/**
 * Webhooks module.
 *
 * Manages webhook endpoint creation, configuration, event persistence,
 * and inbound webhook processing with HMAC-SHA256 signature verification.
 *
 * Two controllers:
 *  - WebhooksController    — authenticated management API under /v1/webhooks
 *  - WebhookReceiverController — public inbound receiver under /hooks/:agentId/:triggerName
 */
@Module({
  controllers: [WebhooksController, WebhookReceiverController],
  providers: [WebhooksService],
  exports: [WebhooksService],
})
export class WebhooksModule {}
