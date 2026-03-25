/**
 * Widget state management.
 *
 * A minimal observable state container — no external library dependency.
 * The widget is small (<50 KB gzipped) so we avoid Redux / Zustand here.
 *
 * State machine:
 *
 *   idle ──► connecting ──► connected ──► error
 *                              │
 *                              ▼
 *                          disconnected
 */

import type { Message } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Connection lifecycle states for the widget. */
export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

/** Complete widget state snapshot. */
export interface WidgetState {
  /** Whether the chat window is visible. */
  isOpen: boolean;
  /** Whether the agent is currently generating a response. */
  isTyping: boolean;
  /** Current connection status. */
  connectionStatus: ConnectionStatus;
  /** Ordered list of messages in the active conversation. */
  messages: Message[];
  /** Active conversation ID, set after the first message is sent. */
  conversationId: string | null;
  /** Number of messages the user has not yet seen (while the window is closed). */
  unreadCount: number;
  /** Last error message, populated when connectionStatus === 'error'. */
  errorMessage: string | null;
}

type Listener = (state: WidgetState) => void;

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

export const INITIAL_STATE: WidgetState = {
  isOpen: false,
  isTyping: false,
  connectionStatus: 'idle',
  messages: [],
  conversationId: null,
  unreadCount: 0,
  errorMessage: null,
};

// ---------------------------------------------------------------------------
// State store
// ---------------------------------------------------------------------------

/**
 * Minimal reactive state store for the chat widget.
 *
 * Usage:
 * ```ts
 * const store = createWidgetStore();
 * store.subscribe((state) => renderWidget(state));
 * store.setOpen(true);
 * ```
 */
export function createWidgetStore(initial: WidgetState = INITIAL_STATE) {
  let state: WidgetState = { ...initial };
  const listeners = new Set<Listener>();

  function notify(): void {
    listeners.forEach((l) => l(state));
  }

  function update(patch: Partial<WidgetState>): void {
    state = { ...state, ...patch };
    notify();
  }

  return {
    /** Read the current state snapshot (synchronous). */
    getState(): WidgetState {
      return state;
    },

    /** Register a listener that fires whenever state changes. */
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    // -- Actions -------------------------------------------------------------

    setOpen(isOpen: boolean): void {
      update({
        isOpen,
        // Clear unread count when the window is opened.
        unreadCount: isOpen ? 0 : state.unreadCount,
      });
    },

    setTyping(isTyping: boolean): void {
      update({ isTyping });
    },

    setConnectionStatus(connectionStatus: ConnectionStatus, errorMessage?: string): void {
      update({
        connectionStatus,
        errorMessage: errorMessage ?? (connectionStatus === 'error' ? state.errorMessage : null),
      });
    },

    setConversationId(conversationId: string): void {
      update({ conversationId });
    },

    addMessage(message: Message): void {
      update({
        messages: [...state.messages, message],
        // Increment unread count for assistant messages received while closed.
        unreadCount:
          !state.isOpen && message.role === 'assistant'
            ? state.unreadCount + 1
            : state.unreadCount,
      });
    },

    reset(): void {
      update({ ...INITIAL_STATE });
    },
  };
}

/** Singleton widget store type (returned by `createWidgetStore`). */
export type WidgetStore = ReturnType<typeof createWidgetStore>;
