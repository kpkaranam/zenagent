/**
 * ChannelRouterService (TASK-068)
 *
 * Maintains a registry of ChannelAdapter instances and routes messages to the
 * correct adapter based on the ChannelType discriminator.
 *
 * Usage:
 *   const router = new ChannelRouterService([webAdapter, slackAdapter]);
 *   const adapter = router.getAdapter('slack');
 *   const message = adapter.normalizeIncoming(rawPayload);
 */

import { Injectable, Logger } from '@nestjs/common';
import type { ChannelAdapter, ChannelMessage } from './adapters/base.adapter.js';
import type { ChannelType } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// ChannelRouterService
// ---------------------------------------------------------------------------

/**
 * ChannelRouterService — adapter registry and message-routing facade.
 *
 * Adapters are registered at construction time (via DI injection token) or
 * dynamically via `registerAdapter`.
 */
@Injectable()
export class ChannelRouterService {
  private readonly logger = new Logger(ChannelRouterService.name);

  /** Adapter registry keyed by ChannelType. */
  private readonly registry = new Map<ChannelType, ChannelAdapter>();

  /**
   * @param adapters - Initial set of adapters to register.
   *                   Typically injected by NestJS DI.
   */
  constructor(adapters: ChannelAdapter[] = []) {
    for (const adapter of adapters) {
      this.registerAdapter(adapter);
    }
  }

  // -------------------------------------------------------------------------
  // Registry management
  // -------------------------------------------------------------------------

  /**
   * Register a channel adapter.
   * If an adapter for the same type already exists it is replaced.
   *
   * @param adapter - The adapter to register.
   */
  registerAdapter(adapter: ChannelAdapter): void {
    this.registry.set(adapter.type, adapter);
    this.logger.debug(`Registered channel adapter: ${adapter.type}`);
  }

  /**
   * Retrieve the adapter for a given channel type.
   *
   * @param type - The target channel type.
   * @returns The registered ChannelAdapter.
   * @throws Error when no adapter is registered for the given type.
   */
  getAdapter(type: ChannelType): ChannelAdapter {
    const adapter = this.registry.get(type);
    if (!adapter) {
      throw new Error(
        `ChannelRouterService: no adapter registered for channel type "${type}"`,
      );
    }
    return adapter;
  }

  /**
   * Check whether an adapter is registered for a given channel type.
   *
   * @param type - The channel type to check.
   */
  hasAdapter(type: ChannelType): boolean {
    return this.registry.has(type);
  }

  /**
   * Return the list of registered channel types.
   */
  registeredTypes(): ChannelType[] {
    return Array.from(this.registry.keys());
  }

  // -------------------------------------------------------------------------
  // Routing helpers
  // -------------------------------------------------------------------------

  /**
   * Normalise an incoming raw payload for the given channel type.
   *
   * Convenience wrapper around `getAdapter(type).normalizeIncoming(raw)`.
   *
   * @param type       - The channel the message arrived on.
   * @param rawMessage - The raw inbound payload.
   * @returns Normalised ChannelMessage.
   */
  normalizeIncoming(type: ChannelType, rawMessage: unknown): ChannelMessage {
    return this.getAdapter(type).normalizeIncoming(rawMessage);
  }

  /**
   * Send a message through the adapter for the given channel type.
   *
   * Convenience wrapper around `getAdapter(type).sendMessage(config, message)`.
   *
   * @param type          - The channel to send on.
   * @param channelConfig - Channel-specific configuration.
   * @param message       - The message to send.
   */
  async sendMessage(
    type: ChannelType,
    channelConfig: unknown,
    message: ChannelMessage,
  ): Promise<void> {
    await this.getAdapter(type).sendMessage(channelConfig, message);
  }

  /**
   * Verify an incoming request for the given channel type.
   *
   * Convenience wrapper around `getAdapter(type).verifyRequest(request)`.
   *
   * @param type    - The channel the request arrived on.
   * @param request - The raw request / verification bundle.
   */
  verifyRequest(type: ChannelType, request: unknown): boolean {
    return this.getAdapter(type).verifyRequest(request);
  }
}
