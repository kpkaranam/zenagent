/**
 * Tests for WidgetStore (TASK-052 state management)
 *
 * Verifies state transitions, message management, unread count tracking,
 * and pub/sub subscription behaviour.
 */

import { describe, it, expect, vi } from 'vitest';
import { createWidgetStore, INITIAL_STATE } from '../core/state.js';
import type { WidgetMessage } from '../core/state.js';

function makeMessage(
  overrides: Partial<WidgetMessage> = {},
): WidgetMessage {
  return {
    id: 'msg-1',
    conversationId: 'conv-1',
    role: 'user',
    content: 'Hello',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('WidgetStore', () => {
  // -------------------------------------------------------------------------
  // Initial state
  // -------------------------------------------------------------------------

  it('starts with correct initial state', () => {
    const store = createWidgetStore();
    const state = store.getState();
    expect(state.isOpen).toBe(false);
    expect(state.isTyping).toBe(false);
    expect(state.connectionStatus).toBe('idle');
    expect(state.messages).toEqual([]);
    expect(state.unreadCount).toBe(0);
    expect(state.errorMessage).toBeNull();
    expect(state.conversationId).toBeNull();
  });

  // -------------------------------------------------------------------------
  // Window open/close/toggle
  // -------------------------------------------------------------------------

  it('open() sets isOpen to true and clears unreadCount', () => {
    const store = createWidgetStore({
      ...INITIAL_STATE,
      unreadCount: 3,
    });
    store.open();
    const state = store.getState();
    expect(state.isOpen).toBe(true);
    expect(state.unreadCount).toBe(0);
  });

  it('close() sets isOpen to false', () => {
    const store = createWidgetStore({ ...INITIAL_STATE, isOpen: true });
    store.close();
    expect(store.getState().isOpen).toBe(false);
  });

  it('toggle() switches isOpen and clears unread when opening', () => {
    const store = createWidgetStore({ ...INITIAL_STATE, unreadCount: 5 });
    // Currently closed — toggle opens and clears unread
    store.toggle();
    expect(store.getState().isOpen).toBe(true);
    expect(store.getState().unreadCount).toBe(0);
    // Currently open — toggle closes, preserves unread (still 0)
    store.toggle();
    expect(store.getState().isOpen).toBe(false);
  });

  // -------------------------------------------------------------------------
  // addUserMessage
  // -------------------------------------------------------------------------

  it('addUserMessage() appends a user message', () => {
    const store = createWidgetStore();
    store.addUserMessage('Hello there');
    const { messages } = store.getState();
    expect(messages).toHaveLength(1);
    expect(messages[0].role).toBe('user');
    expect(messages[0].content).toBe('Hello there');
  });

  it('addUserMessage() does not increment unreadCount', () => {
    const store = createWidgetStore();
    store.addUserMessage('Hey');
    expect(store.getState().unreadCount).toBe(0);
  });

  // -------------------------------------------------------------------------
  // addAssistantMessage
  // -------------------------------------------------------------------------

  it('addAssistantMessage() appends an assistant message', () => {
    const store = createWidgetStore();
    store.addAssistantMessage('Hi back!');
    const { messages } = store.getState();
    expect(messages).toHaveLength(1);
    expect(messages[0].role).toBe('assistant');
    expect(messages[0].content).toBe('Hi back!');
  });

  it('addAssistantMessage() increments unreadCount when window is closed', () => {
    const store = createWidgetStore(); // isOpen defaults to false
    store.addAssistantMessage('Unread message');
    expect(store.getState().unreadCount).toBe(1);
    store.addAssistantMessage('Another unread');
    expect(store.getState().unreadCount).toBe(2);
  });

  it('addAssistantMessage() does NOT increment unreadCount when window is open', () => {
    const store = createWidgetStore({ ...INITIAL_STATE, isOpen: true });
    store.addAssistantMessage('Seen immediately');
    expect(store.getState().unreadCount).toBe(0);
  });

  it('addAssistantMessage() accepts toolCalls', () => {
    const store = createWidgetStore();
    const toolCalls = [{ id: 'tc-1', name: 'search', arguments: { query: 'x' } }];
    store.addAssistantMessage('Searching...', toolCalls);
    const { messages } = store.getState();
    expect(messages[0].toolCalls).toEqual(toolCalls);
  });

  // -------------------------------------------------------------------------
  // appendToLastMessage — streaming
  // -------------------------------------------------------------------------

  it('appendToLastMessage() concatenates content on the last message', () => {
    const store = createWidgetStore();
    store.addAssistantMessage('Hello');
    store.appendToLastMessage(' world');
    store.appendToLastMessage('!');
    const { messages } = store.getState();
    expect(messages[0].content).toBe('Hello world!');
  });

  it('appendToLastMessage() is a no-op when there are no messages', () => {
    const store = createWidgetStore();
    expect(() => store.appendToLastMessage('nothing')).not.toThrow();
    expect(store.getState().messages).toHaveLength(0);
  });

  it('appendToLastMessage() only modifies the last message', () => {
    const store = createWidgetStore();
    store.addUserMessage('First');
    store.addAssistantMessage('Second');
    store.appendToLastMessage(' appended');
    const { messages } = store.getState();
    expect(messages[0].content).toBe('First');
    expect(messages[1].content).toBe('Second appended');
  });

  // -------------------------------------------------------------------------
  // setTyping
  // -------------------------------------------------------------------------

  it('setTyping() updates the isTyping flag', () => {
    const store = createWidgetStore();
    store.setTyping(true);
    expect(store.getState().isTyping).toBe(true);
    store.setTyping(false);
    expect(store.getState().isTyping).toBe(false);
  });

  // -------------------------------------------------------------------------
  // setConnectionState
  // -------------------------------------------------------------------------

  it('setConnectionState() transitions through connection states', () => {
    const store = createWidgetStore();
    store.setConnectionState('connecting');
    expect(store.getState().connectionStatus).toBe('connecting');
    store.setConnectionState('connected');
    expect(store.getState().connectionStatus).toBe('connected');
    expect(store.getState().errorMessage).toBeNull();
  });

  it('setConnectionState("error") preserves existing errorMessage if none provided', () => {
    const store = createWidgetStore({
      ...INITIAL_STATE,
      connectionStatus: 'connected',
      errorMessage: 'existing error',
    });
    store.setConnectionState('error');
    expect(store.getState().errorMessage).toBe('existing error');
  });

  it('setConnectionState("error") sets error message when provided', () => {
    const store = createWidgetStore();
    store.setConnectionState('error', 'connection refused');
    expect(store.getState().errorMessage).toBe('connection refused');
    expect(store.getState().connectionStatus).toBe('error');
  });

  it('setConnectionState clears errorMessage on non-error transition', () => {
    const store = createWidgetStore({
      ...INITIAL_STATE,
      connectionStatus: 'error',
      errorMessage: 'something broke',
    });
    store.setConnectionState('connected');
    expect(store.getState().errorMessage).toBeNull();
  });

  // -------------------------------------------------------------------------
  // setError
  // -------------------------------------------------------------------------

  it('setError() sets errorMessage and moves to error state', () => {
    const store = createWidgetStore();
    store.setError('fetch failed');
    expect(store.getState().errorMessage).toBe('fetch failed');
    expect(store.getState().connectionStatus).toBe('error');
  });

  it('setError(null) clears errorMessage without changing connectionStatus', () => {
    const store = createWidgetStore({
      ...INITIAL_STATE,
      connectionStatus: 'connected',
      errorMessage: 'old error',
    });
    store.setError(null);
    expect(store.getState().errorMessage).toBeNull();
    expect(store.getState().connectionStatus).toBe('connected');
  });

  // -------------------------------------------------------------------------
  // clearMessages / markAllRead / reset
  // -------------------------------------------------------------------------

  it('clearMessages() removes all messages', () => {
    const store = createWidgetStore();
    store.addUserMessage('msg1');
    store.addAssistantMessage('msg2');
    store.clearMessages();
    expect(store.getState().messages).toHaveLength(0);
  });

  it('markAllRead() resets unreadCount to zero', () => {
    const store = createWidgetStore({ ...INITIAL_STATE, unreadCount: 7 });
    store.markAllRead();
    expect(store.getState().unreadCount).toBe(0);
  });

  it('reset() restores full initial state', () => {
    const store = createWidgetStore();
    store.open();
    store.addUserMessage('hello');
    store.setConnectionState('connected');
    store.reset();
    const state = store.getState();
    expect(state).toMatchObject({ ...INITIAL_STATE, messages: [] });
  });

  // -------------------------------------------------------------------------
  // Pub/sub
  // -------------------------------------------------------------------------

  it('subscribe() fires listener on every state change', () => {
    const store = createWidgetStore();
    const listener = vi.fn();
    store.subscribe(listener);

    store.open();
    store.setTyping(true);
    store.addUserMessage('hello');

    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('subscribe() returns an unsubscribe function that stops notifications', () => {
    const store = createWidgetStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.open();
    unsubscribe();
    store.close();

    expect(listener).toHaveBeenCalledTimes(1); // Only the open() call
  });

  it('listeners receive the new state snapshot', () => {
    const store = createWidgetStore();
    let lastState = store.getState();
    store.subscribe((state) => {
      lastState = state;
    });

    store.setConnectionState('connecting');

    expect(lastState.connectionStatus).toBe('connecting');
  });

  // -------------------------------------------------------------------------
  // unreadCount edge cases
  // -------------------------------------------------------------------------

  it('unreadCount increments when assistant messages arrive while closed', () => {
    const store = createWidgetStore(); // closed by default
    store.addMessage(makeMessage({ role: 'assistant', content: 'msg1' }));
    store.addMessage(makeMessage({ role: 'assistant', content: 'msg2' }));
    expect(store.getState().unreadCount).toBe(2);
  });

  it('unreadCount does NOT increment for user messages', () => {
    const store = createWidgetStore();
    store.addMessage(makeMessage({ role: 'user', content: 'my msg' }));
    expect(store.getState().unreadCount).toBe(0);
  });

  it('opening the widget clears unreadCount', () => {
    const store = createWidgetStore({ ...INITIAL_STATE, unreadCount: 10 });
    store.open();
    expect(store.getState().unreadCount).toBe(0);
  });
});
