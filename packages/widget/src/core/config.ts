/**
 * Widget configuration types and defaults.
 *
 * WidgetConfig is the public API surface that host pages pass to
 * `window.ZenAgent.init(config)`.  Keep this interface stable — it is
 * effectively a public contract embedded on third-party websites.
 */

/** Horizontal + vertical anchor for the chat bubble. */
export type WidgetPosition = 'bottom-right' | 'bottom-left';

/** Visual theme tokens that can be overridden by the host page. */
export interface WidgetTheme {
  /** Primary brand color used for the bubble, send button, and user messages. */
  primaryColor: string;
  /** Background color of the chat window. */
  backgroundColor: string;
  /** Primary text color used inside the chat window. */
  textColor: string;
  /** Font family applied inside the shadow DOM. */
  fontFamily: string;
}

/**
 * Full configuration object accepted by `window.ZenAgent.init()`.
 *
 * Only `agentId` and `apiUrl` are required; everything else falls back to
 * `DEFAULT_WIDGET_CONFIG`.
 */
export interface WidgetConfig {
  /** UUID of the deployed agent to chat with. */
  agentId: string;

  /** Base URL of the ZenAgent platform API, e.g. "https://api.zenagent.dev". */
  apiUrl: string;

  /**
   * Optional JWT for identifying the end-user.  When omitted the widget runs
   * in anonymous mode.
   */
  userToken?: string;

  /** Position of the floating bubble on screen.  Defaults to "bottom-right". */
  position?: WidgetPosition;

  /** Visual theme overrides. */
  theme?: Partial<WidgetTheme>;

  /** Greeting message shown in an empty conversation. */
  greeting?: string;

  /**
   * Name displayed in the chat window header.
   * Defaults to "AI Assistant".
   */
  agentName?: string;
}

/** Resolved config with all optional fields filled in. */
export type ResolvedWidgetConfig = Required<Omit<WidgetConfig, 'userToken'>> & {
  userToken?: string;
  theme: WidgetTheme;
};

export const DEFAULT_THEME: WidgetTheme = {
  primaryColor: '#6366f1',
  backgroundColor: '#ffffff',
  textColor: '#111827',
  fontFamily:
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
};

export const DEFAULT_WIDGET_CONFIG: Omit<
  ResolvedWidgetConfig,
  'agentId' | 'apiUrl' | 'userToken'
> = {
  position: 'bottom-right',
  theme: DEFAULT_THEME,
  greeting: 'Hi! How can I help you today?',
  agentName: 'AI Assistant',
};

/**
 * Merge a partial `WidgetConfig` with defaults to produce a fully-resolved
 * config ready for use by the widget runtime.
 */
export function resolveConfig(config: WidgetConfig): ResolvedWidgetConfig {
  return {
    ...DEFAULT_WIDGET_CONFIG,
    ...config,
    theme: {
      ...DEFAULT_THEME,
      ...config.theme,
    },
  };
}
