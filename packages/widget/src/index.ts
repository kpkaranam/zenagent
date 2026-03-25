/**
 * @zenagent/widget — public API
 *
 * This module is the library entry point used when the widget is consumed as
 * an npm package (e.g. in a Next.js host app that renders the widget
 * server-side or during testing).
 *
 * The embed-script entry point (`core/embed.ts`) is bundled separately by
 * tsup into a self-executing IIFE (`zenagent-widget.iife.js`) for CDN delivery
 * via a <script> tag.
 */

// Core types and utilities
export type { WidgetConfig, ResolvedWidgetConfig, WidgetTheme, WidgetPosition } from './core/config.js';
export { resolveConfig, DEFAULT_WIDGET_CONFIG, DEFAULT_THEME } from './core/config.js';

export type { WidgetState, ConnectionStatus, WidgetStore } from './core/state.js';
export { createWidgetStore, INITIAL_STATE } from './core/state.js';

export type { ConnectionManager, OutboundMessage, InboundMessage, MessageHandler } from './core/connection.js';
export { createConnectionManager } from './core/connection.js';

// Components (for embedding in React host apps)
export { ChatBubble } from './components/ChatBubble.js';
export type { ChatBubbleProps } from './components/ChatBubble.js';

export { ChatWindow } from './components/ChatWindow.js';
export type { ChatWindowProps } from './components/ChatWindow.js';

export { MessageList } from './components/MessageList.js';
export type { MessageListProps } from './components/MessageList.js';

export { InputBar } from './components/InputBar.js';
export type { InputBarProps } from './components/InputBar.js';

export { WidgetRoot } from './components/WidgetRoot.js';
export type { WidgetRootProps } from './components/WidgetRoot.js';
