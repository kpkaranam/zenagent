/**
 * Slack Controller (TASK-065)
 *
 * Handles inbound Slack Events API payloads and OAuth flow.
 *
 * Routes (under the global /v1 prefix):
 *   POST /v1/channels/slack/events   — Receive Slack events
 *   POST /v1/channels/slack/install  — Begin OAuth install flow
 *   GET  /v1/channels/slack/callback — Handle OAuth callback
 */

import {
  Controller,
  Post,
  Get,
  Body,
  Headers,
  Req,
  Res,
  HttpCode,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { FastifyRequest, FastifyReply } from 'fastify';
import { SlackAdapter } from '../adapters/slack.adapter.js';
import type { SlackEventPayload } from '../adapters/slack.adapter.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Slack OAuth scopes required for the bot. */
const REQUIRED_SCOPES = [
  'channels:history',
  'channels:read',
  'chat:write',
  'app_mentions:read',
  'users:read',
].join(',');

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

/**
 * SlackController — receives Slack Events API webhooks and orchestrates
 * request verification, url_verification challenge responses, and event
 * routing to the agent executor.
 */
@Controller('channels/slack')
export class SlackController {
  private readonly logger = new Logger(SlackController.name);

  constructor(private readonly slackAdapter: SlackAdapter) {}

  // -------------------------------------------------------------------------
  // POST /v1/channels/slack/events
  // -------------------------------------------------------------------------

  /**
   * Receive and process a Slack Events API payload.
   *
   * Slack event flow:
   *   1. Verify HMAC-SHA256 request signature.
   *   2. For `url_verification` payloads: respond with the challenge value.
   *   3. For `event_callback` payloads with `message` or `app_mention` events:
   *      normalise and route to the agent executor, then reply in-thread.
   *
   * Slack requires a 200 response within 3 seconds, so we acknowledge
   * immediately and process asynchronously.
   */
  @Post('events')
  @HttpCode(HttpStatus.OK)
  async handleEvents(
    @Body() body: SlackEventPayload,
    @Headers('x-slack-signature') signature: string,
    @Headers('x-slack-request-timestamp') timestamp: string,
    @Req() req: FastifyRequest,
  ): Promise<unknown> {
    // ------------------------------------------------------------------
    // 1. Signature verification
    // ------------------------------------------------------------------
    const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    const signingSecret = process.env['SLACK_SIGNING_SECRET'] ?? '';

    if (signingSecret) {
      const valid = this.slackAdapter.verifyRequest({
        rawBody,
        signature: signature ?? '',
        timestamp: timestamp ?? '',
        signingSecret,
      });

      if (!valid) {
        this.logger.warn('Rejected Slack event: invalid signature');
        return { ok: false, error: 'invalid_signature' };
      }
    } else {
      this.logger.warn(
        'SLACK_SIGNING_SECRET not set — skipping signature verification (development mode)',
      );
    }

    // ------------------------------------------------------------------
    // 2. url_verification challenge
    // ------------------------------------------------------------------
    if (body?.type === 'url_verification') {
      this.logger.log('Responding to Slack url_verification challenge');
      return { challenge: body.challenge };
    }

    // ------------------------------------------------------------------
    // 3. event_callback — normalise and route
    // ------------------------------------------------------------------
    if (body?.type !== 'event_callback' || !body.event) {
      // Unknown type — acknowledge and ignore.
      return { ok: true };
    }

    const eventType = body.event.type;

    if (eventType !== 'message' && eventType !== 'app_mention') {
      // Unsupported event — acknowledge silently.
      return { ok: true };
    }

    // Ignore bot messages to avoid loops.
    if (body.event.bot_id) {
      return { ok: true };
    }

    // Normalise the incoming event — we do this synchronously to surface
    // parse errors early, then process asynchronously.
    let channelMessage;
    try {
      channelMessage = this.slackAdapter.normalizeIncoming(body);
    } catch (err) {
      this.logger.error(`Failed to normalise Slack event: ${(err as Error).message}`);
      return { ok: false, error: 'normalisation_failed' };
    }

    // TODO: Route to AgentExecutor with the correct agent config.
    // The agent lookup (channel → agentId mapping) will be wired in a
    // subsequent task once the channel configuration service is complete.
    this.logger.debug(
      `Received Slack event from user ${channelMessage.metadata?.['userId']} in channel ${channelMessage.metadata?.['channel']}`,
    );

    // Acknowledge immediately — processing happens asynchronously.
    return { ok: true };
  }

  // -------------------------------------------------------------------------
  // POST /v1/channels/slack/install
  // -------------------------------------------------------------------------

  /**
   * Begin the Slack OAuth install flow.
   * Redirects the user to Slack's OAuth authorization endpoint.
   */
  @Post('install')
  @HttpCode(HttpStatus.OK)
  async startInstall(@Res() reply: FastifyReply): Promise<void> {
    const clientId = process.env['SLACK_CLIENT_ID'] ?? '';

    if (!clientId) {
      await reply
        .status(HttpStatus.SERVICE_UNAVAILABLE)
        .send({ error: 'Slack integration not configured' });
      return;
    }

    const redirectUri = process.env['SLACK_REDIRECT_URI'] ?? '';
    const params = new URLSearchParams({
      client_id: clientId,
      scope: REQUIRED_SCOPES,
      redirect_uri: redirectUri,
    });

    await reply.redirect(`https://slack.com/oauth/v2/authorize?${params.toString()}`);
  }

  // -------------------------------------------------------------------------
  // GET /v1/channels/slack/callback
  // -------------------------------------------------------------------------

  /**
   * Handle the OAuth callback from Slack.
   * Exchanges the temporary code for a bot token and stores the workspace config.
   */
  @Get('callback')
  async handleCallback(
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const query = req.query as Record<string, string>;
    const code = query['code'];
    const error = query['error'];

    if (error) {
      this.logger.warn(`Slack OAuth error: ${error}`);
      await reply.status(HttpStatus.BAD_REQUEST).send({ error });
      return;
    }

    if (!code) {
      await reply.status(HttpStatus.BAD_REQUEST).send({ error: 'missing_code' });
      return;
    }

    // TODO: Exchange code for bot token via oauth.v2.access and persist it.
    // This will be implemented once the channel configuration DB service is
    // wired up in a subsequent task.
    this.logger.log(`Received Slack OAuth code — token exchange pending implementation`);

    await reply.status(HttpStatus.OK).send({
      ok: true,
      message: 'Slack app installed successfully (token exchange pending)',
    });
  }
}
