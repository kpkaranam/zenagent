import { Module } from '@nestjs/common';
import { ChannelsController } from './channels.controller.js';
import { ChannelsService } from './channels.service.js';
import { ChatWebSocketGateway } from './websocket.gateway.js';

/**
 * Channels module.
 * Manages channel configuration for agents (web widget, Slack, email, WhatsApp)
 * and exposes a WebSocket gateway for real-time agent chat.
 */
@Module({
  controllers: [ChannelsController],
  providers: [ChannelsService, ChatWebSocketGateway],
  exports: [ChannelsService, ChatWebSocketGateway],
})
export class ChannelsModule {}
