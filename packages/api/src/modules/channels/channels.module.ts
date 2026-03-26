import { Module } from '@nestjs/common';
import { ChannelsController } from './channels.controller.js';
import { ChannelsService } from './channels.service.js';
import { ChatWebSocketGateway } from './websocket.gateway.js';
import { SlackController } from './slack/slack.controller.js';
import { SlackAdapter } from './adapters/slack.adapter.js';
import { WebAdapter } from './adapters/web.adapter.js';
import { ChannelRouterService } from './channel-router.service.js';

/**
 * Channels module.
 * Manages channel configuration for agents (web widget, Slack, email, WhatsApp)
 * and exposes a WebSocket gateway for real-time agent chat.
 */
@Module({
  controllers: [ChannelsController, SlackController],
  providers: [
    ChannelsService,
    ChatWebSocketGateway,
    WebAdapter,
    SlackAdapter,
    {
      provide: ChannelRouterService,
      useFactory: (web: WebAdapter, slack: SlackAdapter) =>
        new ChannelRouterService([web, slack]),
      inject: [WebAdapter, SlackAdapter],
    },
  ],
  exports: [ChannelsService, ChatWebSocketGateway, ChannelRouterService, SlackAdapter, WebAdapter],
})
export class ChannelsModule {}
