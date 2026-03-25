/**
 * Channel-related shared TypeScript types and interfaces.
 * Channels are the communication surfaces through which end-users interact with agents.
 */

// ---------------------------------------------------------------------------
// Channel type discriminator
// ---------------------------------------------------------------------------

/** All supported channel surfaces. */
export type ChannelType = 'web' | 'slack' | 'webhook';

// ---------------------------------------------------------------------------
// Web widget channel
// ---------------------------------------------------------------------------

/** Theme customisation for the embedded web chat widget. */
export interface WebWidgetTheme {
  /** Primary brand colour (hex, e.g. "#6366f1"). */
  primaryColor: string;
  /** Widget background colour (hex). */
  backgroundColor: string;
  /** Primary text colour (hex). */
  textColor: string;
  /**
   * Widget anchor position on the page.
   * - `bottom-right` (default)
   * - `bottom-left`
   */
  position: 'bottom-right' | 'bottom-left';
}

/** Configuration for the embeddable web chat widget channel. */
export interface WebChannelConfig {
  /** Whether this channel is enabled for the agent. */
  enabled: boolean;
  /** Optional visual theme overrides. */
  theme?: WebWidgetTheme;
  /** Optional greeting message shown when the widget is opened. */
  greeting?: string;
}

// ---------------------------------------------------------------------------
// Slack channel
// ---------------------------------------------------------------------------

/** Configuration for the Slack bot channel. */
export interface SlackChannelConfig {
  /** Whether this channel is enabled for the agent. */
  enabled: boolean;
  /** Slack bot OAuth token (stored encrypted; omitted in API responses). */
  botToken?: string;
  /** Slack signing secret used to verify incoming webhook payloads. */
  signingSecret?: string;
  /** Optional list of Slack channel IDs the bot is allowed to respond in. */
  channels?: string[];
}

// ---------------------------------------------------------------------------
// Aggregate channel configuration
// ---------------------------------------------------------------------------

/**
 * Top-level channel configuration stored on an agent.
 * Only the channels that have a config entry are considered configured.
 */
export interface ChannelConfig {
  /** Web widget configuration. */
  web?: WebChannelConfig;
  /** Slack bot configuration. */
  slack?: SlackChannelConfig;
}
