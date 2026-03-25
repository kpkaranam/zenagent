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
import { ChannelsService } from './channels.service.js';

/**
 * Channels controller.
 * Manages channel configurations for agents.
 *
 * Routes (relative to global /v1 prefix):
 *   GET    /agents/:agentId/channels          - List channels for an agent
 *   POST   /agents/:agentId/channels          - Configure a new channel
 *   PATCH  /agents/:agentId/channels/:channel - Update channel config
 *   DELETE /agents/:agentId/channels/:channel - Disable a channel
 */
@Controller('agents/:agentId/channels')
@UseGuards(AuthGuard)
export class ChannelsController {
  constructor(private readonly channelsService: ChannelsService) {}

  /** GET /v1/agents/:agentId/channels */
  @Get()
  async listChannels(@Param('agentId') agentId: string) {
    // TODO: implement
    return { data: [], agentId };
  }

  /** POST /v1/agents/:agentId/channels */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async configureChannel(
    @Param('agentId') agentId: string,
    @Body() body: { type: string; config: Record<string, unknown> },
  ) {
    // TODO: implement
    return {
      agentId,
      type: body.type,
      config: body.config,
      enabled: true,
      createdAt: new Date().toISOString(),
    };
  }

  /** PATCH /v1/agents/:agentId/channels/:channel */
  @Patch(':channel')
  async updateChannel(
    @Param('agentId') agentId: string,
    @Param('channel') channel: string,
    @Body() body: Record<string, unknown>,
  ) {
    // TODO: implement
    return { agentId, channel, ...body };
  }

  /** DELETE /v1/agents/:agentId/channels/:channel */
  @Delete(':channel')
  @HttpCode(HttpStatus.NO_CONTENT)
  async disableChannel(
    @Param('agentId') _agentId: string,
    @Param('channel') _channel: string,
  ) {
    // TODO: implement
  }
}
