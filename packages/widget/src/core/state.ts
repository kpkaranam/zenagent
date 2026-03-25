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
 *
 * Pub/sub pattern: call `subscribe(listener)` to register; the returned
 * function unsubscribes.  Every state mutation fires all subscribers
 * synchronously with a new state snapshot.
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

/**
 * A message as stored inside the widget.
 * Matches @zenagent/shared `Message` shape; aliased here for clarity.
 */
export type WidgetMessage = Message;

/** Complete widget state snapshot. */
export interface WidgetState {
  /** Whether the chat window is visible. */
  isOpen: boolean;
  /** Whether the agent is currently generating a response. */
  isTyping: boolean;
  /** Current connection status. */
  connectionStatus: ConnectionStatus;
  /** Ordered list of messages in the active conversation. */
  messages: WidgetMessage[];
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
 * const unsubscribe = store.subscribe((state) => renderWidget(state));
 * store.open();
 * // ...later...
 * unsubscribe();
 * ```
 */
export function createWidgetStore(initial: WidgetState = INITIAL_STATE) {
  let state: WidgetState = { ...initial, messages: [...initial.messages] };
  const listeners = new Set<Listener>();

  function notify(): void {
    listeners.forEach((l) => l(state));
  }

  function update(patch: Partial<WidgetState>): void {
    state = { ...state, ...patch };
    notify();
  }

  return {
    // -------------------------------------------------------------------------
    // Read
    // -------------------------------------------------------------------------

    /** Read the current state snapshot (synchronous). */
    getState(): WidgetState {
      return state;
    },

    /** Register a listener that fires whenever state changes. Returns unsubscribe fn. */
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    // -------------------------------------------------------------------------
    // Window actions
    // -------------------------------------------------------------------------

    /** Open the chat window and clear unread count. */
    open(): void {
      update({ isOpen: true, unreadCount: 0 });
    },

    /** Close the chat window. */
    close(): void {
      update({ isOpen: false });
    },

    /** Toggle the chat window open/closed. */
    toggle(): void {
      if (state.isOpen) {
        update({ isOpen: false });
      } else {
        update({ isOpen: true, unreadCount: 0 });
      }
    },

    // -------------------------------------------------------------------------
    // Message actions
    // -------------------------------------------------------------------------

    /**
     * Append a user message to the message list.
     * Generates a temporary ID if none supplied.
     */
    addUserMessage(content: string, id?: string): void {
      const message: WidgetMessage = {
        id: id ?? `user-${Date.now()}`,
        conversationId: state.conversationId ?? '',
        role: 'user',
        content,
        createdAt: new Date().toISOString(),
      };
      update({ messages: [...state.messages, message] });
    },

    /**
     * Append an assistant message to the message list.
     * Increments unreadCount when the window is closed.
     */
    addAssistantMessage(
      content: string,
      toolCalls?: Message['toolCalls'],
      id?: string,
    ): void {
      const message: WidgetMessage = {
        id: id ?? `assistant-${Date.now()}`,
        conversationId: state.conversationId ?? '',
        role: 'assistant',
        content,
        ...(toolCalls && { toolCalls }),
        createdAt: new Date().toISOString(),
      };
      update({
        messages: [...state.messages, message],
        unreadCount: state.isOpen ? state.unreadCount : state.unreadCount + 1,
      });
    },

    /**
     * Append text to the last message in the list.
     * Used during streaming to accumulate chunks incrementally.
     * No-op if there are no messages.
     */
    appendToLastMessage(content: string): void {
      if (state.messages.length === 0) return;
      const messages = [...state.messages];
      const last = messages[messages.length - 1];
      messages[messages.length - 1] = { ...last, content: last.content + content };
      update({ messages });
    },

    /**
     * Append a raw Message object (e.g. from the connection layer).
     * Increments unreadCount for assistant messages received while closed.
     */
    addMessage(message: WidgetMessage): void {
      update({
        messages: [...state.messages, message],
        unreadCount:
          !state.isOpen && message.role === 'assistant'
            ? state.unreadCount + 1
            : state.unreadCount,
      });
    },

    // -------------------------------------------------------------------------
    // Status actions
    // -------------------------------------------------------------------------

    /** Update the typing indicator. */
    setTyping(isTyping: boolean): void {
      update({ isTyping });
    },

    /**
     * Update the connection state.
     * Optionally set an error message when transitioning to 'error'.
     */
    setConnectionState(connectionStatus: ConnectionStatus, errorMessage?: string): void {
      update({
        connectionStatus,
        errorMessage:
          errorMessage !== undefined
            ? errorMessage
            : connectionStatus === 'error'
              ? state.errorMessage
              : null,
      });
    },

    /**
     * @deprecated Prefer setConnectionState.  Kept for backward compat.
     */
    setConnectionStatus(connectionStatus: ConnectionStatus, errorMessage?: string): void {
      update({
        connectionStatus,
        errorMessage:
          errorMessage !== undefined
            ? errorMessage
            : connectionStatus === 'error'
              ? state.errorMessage
              : null,
      });
    },

    /** Set the active conversation ID. */
    setConversationId(conversationId: string): void {
      update({ conversationId });
    },

    /** Set or clear the error message. */
    setError(error: string | null): void {
      update({
        errorMessage: error,
        connectionStatus: error !== null ? 'error' : state.connectionStatus,
      });
    },

    // -------------------------------------------------------------------------
    // Utility
    // -------------------------------------------------------------------------

    /** Clear all messages from the conversation. */
    clearMessages(): void {
      update({ messages: [] });
    },

    /** Reset the unread count to zero. */
    markAllRead(): void {
      update({ unreadCount: 0 });
    },

    /** Reset to initial state. */
    reset(): void {
      update({ ...INITIAL_STATE, messages: [] });
    },

    // compat: expose setOpen for WidgetRoot
    setOpen(isOpen: boolean): void {
      update({
        isOpen,
        unreadCount: isOpen ? 0 : state.unreadCount,
      });
    },
  };
}

/** Singleton widget store type (returned by `createWidgetStore`). */
export type WidgetStore = ReturnType<typeof createWidgetStore>;
