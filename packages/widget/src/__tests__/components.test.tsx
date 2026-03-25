/**
 * Component tests for ChatBubble, ChatWindow, MessageList, InputBar, WidgetRoot.
 *
 * Covers TASK-049, TASK-050, TASK-051 acceptance criteria:
 *   - ChatBubble renders with correct position
 *   - ChatBubble shows unread badge
 *   - ChatWindow opens/closes with animation class
 *   - MessageList renders user and assistant messages
 *   - MessageList auto-scrolls on new message
 *   - Typing indicator shows when isTyping
 *   - InputBar sends on Enter
 *   - InputBar disables when responding
 *   - InputBar supports Shift+Enter for newline
 *   - WidgetRoot toggles open state
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ChatBubble } from '../components/ChatBubble.js';
import { ChatWindow } from '../components/ChatWindow.js';
import { MessageList } from '../components/MessageList.js';
import { InputBar } from '../components/InputBar.js';
import { WidgetRoot } from '../components/WidgetRoot.js';
import { resolveConfig } from '../core/config.js';
import { createWidgetStore, INITIAL_STATE } from '../core/state.js';
import { createConnectionManager } from '../core/connection.js';
import type { Message } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: `msg-${Math.random()}`,
    conversationId: 'conv-1',
    role: 'user',
    content: 'Hello',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

const defaultConfig = resolveConfig({
  agentId: 'agent-1',
  apiUrl: 'https://api.zenagent.dev',
  agentName: 'Test Agent',
  greeting: 'Hi! How can I help?',
});

// ---------------------------------------------------------------------------
// ChatBubble tests
// ---------------------------------------------------------------------------

describe('ChatBubble', () => {
  it('renders with bottom-right position by default (no left style)', () => {
    const { getByTestId } = render(
      <ChatBubble
        position="bottom-right"
        primaryColor="#6366f1"
        isOpen={false}
        unreadCount={0}
        onClick={() => {}}
      />,
    );

    const btn = getByTestId('chat-bubble');
    expect(btn).toBeInTheDocument();
    expect(btn).toHaveAttribute('data-position', 'bottom-right');
    // right is set, left is not
    expect(btn.style.right).toBe('24px');
    expect(btn.style.left).toBe('');
  });

  it('renders with bottom-left position when configured', () => {
    const { getByTestId } = render(
      <ChatBubble
        position="bottom-left"
        primaryColor="#6366f1"
        isOpen={false}
        unreadCount={0}
        onClick={() => {}}
      />,
    );

    const btn = getByTestId('chat-bubble');
    expect(btn).toHaveAttribute('data-position', 'bottom-left');
    expect(btn.style.left).toBe('24px');
    expect(btn.style.right).toBe('');
  });

  it('shows unread badge with correct count', () => {
    const { getByTestId } = render(
      <ChatBubble
        position="bottom-right"
        primaryColor="#6366f1"
        isOpen={false}
        unreadCount={5}
        onClick={() => {}}
      />,
    );

    const badge = getByTestId('unread-badge');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('5');
  });

  it('hides unread badge when window is open', () => {
    const { queryByTestId } = render(
      <ChatBubble
        position="bottom-right"
        primaryColor="#6366f1"
        isOpen={true}
        unreadCount={5}
        onClick={() => {}}
      />,
    );

    expect(queryByTestId('unread-badge')).toBeNull();
  });

  it('hides unread badge when count is 0', () => {
    const { queryByTestId } = render(
      <ChatBubble
        position="bottom-right"
        primaryColor="#6366f1"
        isOpen={false}
        unreadCount={0}
        onClick={() => {}}
      />,
    );

    expect(queryByTestId('unread-badge')).toBeNull();
  });

  it('caps badge at 99+', () => {
    const { getByTestId } = render(
      <ChatBubble
        position="bottom-right"
        primaryColor="#6366f1"
        isOpen={false}
        unreadCount={150}
        onClick={() => {}}
      />,
    );

    expect(getByTestId('unread-badge')).toHaveTextContent('99+');
  });

  it('calls onClick when clicked', async () => {
    const handleClick = vi.fn();
    const user = userEvent.setup();

    const { getByTestId } = render(
      <ChatBubble
        position="bottom-right"
        primaryColor="#6366f1"
        isOpen={false}
        unreadCount={0}
        onClick={handleClick}
      />,
    );

    await user.click(getByTestId('chat-bubble'));
    expect(handleClick).toHaveBeenCalledOnce();
  });

  it('has correct aria-label when closed', () => {
    const { getByRole } = render(
      <ChatBubble
        position="bottom-right"
        primaryColor="#6366f1"
        isOpen={false}
        unreadCount={0}
        onClick={() => {}}
      />,
    );

    expect(getByRole('button')).toHaveAttribute('aria-label', 'Open chat');
    expect(getByRole('button')).toHaveAttribute('aria-expanded', 'false');
  });

  it('has correct aria-label when open', () => {
    const { getByRole } = render(
      <ChatBubble
        position="bottom-right"
        primaryColor="#6366f1"
        isOpen={true}
        unreadCount={0}
        onClick={() => {}}
      />,
    );

    expect(getByRole('button')).toHaveAttribute('aria-label', 'Close chat');
    expect(getByRole('button')).toHaveAttribute('aria-expanded', 'true');
  });

  it('is keyboard focusable (has no tabIndex that prevents focus)', () => {
    const { getByTestId } = render(
      <ChatBubble
        position="bottom-right"
        primaryColor="#6366f1"
        isOpen={false}
        unreadCount={0}
        onClick={() => {}}
      />,
    );

    const btn = getByTestId('chat-bubble');
    // Buttons are focusable by default; must not have tabIndex="-1"
    expect(btn.getAttribute('tabindex')).not.toBe('-1');
  });
});

// ---------------------------------------------------------------------------
// ChatWindow tests
// ---------------------------------------------------------------------------

describe('ChatWindow', () => {
  it('renders agent name in the header', () => {
    render(
      <ChatWindow
        config={defaultConfig}
        messages={[]}
        isTyping={false}
        onSend={() => {}}
        onClose={() => {}}
      />,
    );

    expect(screen.getByText('Test Agent')).toBeInTheDocument();
  });

  it('calls onClose when close button is clicked', async () => {
    const handleClose = vi.fn();
    const user = userEvent.setup();

    render(
      <ChatWindow
        config={defaultConfig}
        messages={[]}
        isTyping={false}
        onSend={() => {}}
        onClose={handleClose}
      />,
    );

    await user.click(screen.getByTestId('close-button'));
    expect(handleClose).toHaveBeenCalledOnce();
  });

  it('has dialog role and is labelled with agent name', () => {
    render(
      <ChatWindow
        config={defaultConfig}
        messages={[]}
        isTyping={false}
        onSend={() => {}}
        onClose={() => {}}
      />,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-label', 'Chat with Test Agent');
  });

  it('has slide-up animation style on window container', () => {
    render(
      <ChatWindow
        config={defaultConfig}
        messages={[]}
        isTyping={false}
        onSend={() => {}}
        onClose={() => {}}
      />,
    );

    const win = screen.getByTestId('chat-window');
    // Animation should be set via inline style or css
    expect(win.style.animation).toContain('zen-slide-up');
  });
});

// ---------------------------------------------------------------------------
// MessageList tests
// ---------------------------------------------------------------------------

describe('MessageList', () => {
  it('renders empty state with greeting when no messages', () => {
    render(
      <MessageList messages={[]} isTyping={false} greeting="Hello! Start chatting." />,
    );

    expect(screen.getByTestId('empty-state')).toHaveTextContent('Hello! Start chatting.');
  });

  it('renders user messages right-aligned', () => {
    const msg = makeMessage({ role: 'user', content: 'Hi there!' });
    render(<MessageList messages={[msg]} isTyping={false} />);

    const userMsg = screen.getByTestId('message-user');
    expect(userMsg).toBeInTheDocument();
    expect(userMsg.style.justifyContent).toBe('flex-end');
  });

  it('renders assistant messages left-aligned', () => {
    const msg = makeMessage({ role: 'assistant', content: 'Hello back!' });
    render(<MessageList messages={[msg]} isTyping={false} />);

    const assistantMsg = screen.getByTestId('message-assistant');
    expect(assistantMsg).toBeInTheDocument();
    expect(assistantMsg.style.justifyContent).toBe('flex-start');
  });

  it('renders multiple messages in order', () => {
    const messages = [
      makeMessage({ id: 'a', role: 'user', content: 'First' }),
      makeMessage({ id: 'b', role: 'assistant', content: 'Second' }),
      makeMessage({ id: 'c', role: 'user', content: 'Third' }),
    ];

    render(<MessageList messages={messages} isTyping={false} />);

    expect(screen.getByText('First')).toBeInTheDocument();
    expect(screen.getByText('Second')).toBeInTheDocument();
    expect(screen.getByText('Third')).toBeInTheDocument();
  });

  it('shows typing indicator when isTyping is true', () => {
    render(<MessageList messages={[]} isTyping={true} />);

    expect(screen.getByTestId('typing-indicator')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Agent is typing');
  });

  it('hides typing indicator when isTyping is false', () => {
    render(<MessageList messages={[]} isTyping={false} />);

    expect(screen.queryByTestId('typing-indicator')).toBeNull();
  });

  it('auto-scrolls to bottom when a new message arrives', async () => {
    const scrollIntoViewMock = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;

    const initialMessages = [makeMessage({ id: 'a', content: 'First' })];
    const { rerender } = render(
      <MessageList messages={initialMessages} isTyping={false} />,
    );

    const newMessages = [
      ...initialMessages,
      makeMessage({ id: 'b', content: 'New message' }),
    ];

    await act(async () => {
      rerender(<MessageList messages={newMessages} isTyping={false} />);
    });

    expect(scrollIntoViewMock).toHaveBeenCalled();
  });

  it('renders markdown bold text', () => {
    const msg = makeMessage({ role: 'assistant', content: 'Hello **world**!' });
    render(<MessageList messages={[msg]} isTyping={false} />);

    const bold = screen.getByText('world');
    expect(bold.tagName).toBe('STRONG');
  });

  it('renders inline code', () => {
    const msg = makeMessage({ role: 'assistant', content: 'Use `npm install` to begin.' });
    render(<MessageList messages={[msg]} isTyping={false} />);

    const code = screen.getByText('npm install');
    expect(code.tagName).toBe('CODE');
  });
});

// ---------------------------------------------------------------------------
// InputBar tests
// ---------------------------------------------------------------------------

describe('InputBar', () => {
  it('renders with empty input initially', () => {
    render(<InputBar onSend={() => {}} disabled={false} />);

    const textarea = screen.getByTestId('message-input');
    expect(textarea).toHaveValue('');
  });

  it('send button is disabled when input is empty', () => {
    render(<InputBar onSend={() => {}} disabled={false} />);

    expect(screen.getByTestId('send-button')).toBeDisabled();
  });

  it('send button enables when input has content', async () => {
    const user = userEvent.setup();
    render(<InputBar onSend={() => {}} disabled={false} />);

    await user.type(screen.getByTestId('message-input'), 'Hello');
    expect(screen.getByTestId('send-button')).not.toBeDisabled();
  });

  it('calls onSend with trimmed value when Enter is pressed', async () => {
    const handleSend = vi.fn();
    const user = userEvent.setup();

    render(<InputBar onSend={handleSend} disabled={false} />);

    const textarea = screen.getByTestId('message-input');
    await user.type(textarea, 'Hello world');
    await user.keyboard('{Enter}');

    expect(handleSend).toHaveBeenCalledWith('Hello world');
  });

  it('clears input after send', async () => {
    const user = userEvent.setup();
    render(<InputBar onSend={() => {}} disabled={false} />);

    const textarea = screen.getByTestId('message-input');
    await user.type(textarea, 'Test message');
    await user.keyboard('{Enter}');

    expect(textarea).toHaveValue('');
  });

  it('inserts newline on Shift+Enter without sending', async () => {
    const handleSend = vi.fn();
    const user = userEvent.setup();

    render(<InputBar onSend={handleSend} disabled={false} />);

    const textarea = screen.getByTestId('message-input');
    await user.type(textarea, 'Line one');
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    await user.type(textarea, 'Line two');

    expect(handleSend).not.toHaveBeenCalled();
    expect(textarea).toHaveValue('Line one\nLine two');
  });

  it('disables textarea and send button when disabled prop is true', () => {
    render(<InputBar onSend={() => {}} disabled={true} />);

    expect(screen.getByTestId('message-input')).toBeDisabled();
    expect(screen.getByTestId('send-button')).toBeDisabled();
  });

  it('shows placeholder text indicating agent is responding when disabled', () => {
    render(<InputBar onSend={() => {}} disabled={true} />);

    expect(screen.getByPlaceholderText('Agent is responding…')).toBeInTheDocument();
  });

  it('does not call onSend when disabled and Enter is pressed', async () => {
    const handleSend = vi.fn();
    const user = userEvent.setup();

    render(<InputBar onSend={handleSend} disabled={true} />);

    const textarea = screen.getByTestId('message-input');
    // Can't type because textarea is disabled, but test that onSend is not called
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    expect(handleSend).not.toHaveBeenCalled();
  });

  it('calls onSend when send button is clicked', async () => {
    const handleSend = vi.fn();
    const user = userEvent.setup();

    render(<InputBar onSend={handleSend} disabled={false} />);

    await user.type(screen.getByTestId('message-input'), 'Click send');
    await user.click(screen.getByTestId('send-button'));

    expect(handleSend).toHaveBeenCalledWith('Click send');
  });

  it('attach button is present with correct aria-label', () => {
    render(<InputBar onSend={() => {}} disabled={false} />);

    const attachBtn = screen.getByTestId('attach-button');
    expect(attachBtn).toBeInTheDocument();
    expect(attachBtn).toHaveAttribute('aria-label', 'Attach file');
  });

  it('shows char count when input approaches limit', () => {
    render(<InputBar onSend={() => {}} disabled={false} />);

    const textarea = screen.getByTestId('message-input');
    // Simulate typing 801 characters using fireEvent (faster than userEvent for large text)
    fireEvent.change(textarea, { target: { value: 'a'.repeat(801) } });

    expect(screen.getByTestId('char-count')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// WidgetRoot tests
// ---------------------------------------------------------------------------

describe('WidgetRoot', () => {
  function makeWidgetRoot(stateOverrides = {}) {
    const config = defaultConfig;
    const store = createWidgetStore({ ...INITIAL_STATE, ...stateOverrides });
    const connection = createConnectionManager(config, store);

    return { config, store, connection };
  }

  it('renders ChatBubble when closed (no ChatWindow)', () => {
    const { config, store, connection } = makeWidgetRoot({ isOpen: false });

    render(
      <WidgetRoot
        config={config}
        state={store.getState()}
        store={store}
        connection={connection}
      />,
    );

    expect(screen.getByTestId('chat-bubble')).toBeInTheDocument();
    expect(screen.queryByTestId('chat-window')).toBeNull();
  });

  it('renders ChatWindow when isOpen is true', () => {
    const { config, store, connection } = makeWidgetRoot({ isOpen: true });

    render(
      <WidgetRoot
        config={config}
        state={store.getState()}
        store={store}
        connection={connection}
      />,
    );

    expect(screen.getByTestId('chat-window')).toBeInTheDocument();
  });

  it('toggles open state when bubble is clicked', async () => {
    const user = userEvent.setup();
    const { config, store, connection } = makeWidgetRoot({ isOpen: false });

    const { rerender } = render(
      <WidgetRoot
        config={config}
        state={store.getState()}
        store={store}
        connection={connection}
      />,
    );

    // Click the bubble to open
    await user.click(screen.getByTestId('chat-bubble'));

    // Store should now be open — re-render with updated state
    rerender(
      <WidgetRoot
        config={config}
        state={store.getState()}
        store={store}
        connection={connection}
      />,
    );

    expect(store.getState().isOpen).toBe(true);
    expect(screen.getByTestId('chat-window')).toBeInTheDocument();
  });

  it('closes window when close button is clicked', async () => {
    const user = userEvent.setup();
    const { config, store, connection } = makeWidgetRoot({ isOpen: true });

    const { rerender } = render(
      <WidgetRoot
        config={config}
        state={store.getState()}
        store={store}
        connection={connection}
      />,
    );

    await user.click(screen.getByTestId('close-button'));

    rerender(
      <WidgetRoot
        config={config}
        state={store.getState()}
        store={store}
        connection={connection}
      />,
    );

    expect(store.getState().isOpen).toBe(false);
    expect(screen.queryByTestId('chat-window')).toBeNull();
  });

  it('calls connection.connect on first open', async () => {
    const user = userEvent.setup();
    const { config, store, connection } = makeWidgetRoot({ isOpen: false });
    const connectSpy = vi.spyOn(connection, 'connect');

    const { rerender } = render(
      <WidgetRoot
        config={config}
        state={store.getState()}
        store={store}
        connection={connection}
      />,
    );

    await user.click(screen.getByTestId('chat-bubble'));

    rerender(
      <WidgetRoot
        config={config}
        state={store.getState()}
        store={store}
        connection={connection}
      />,
    );

    expect(connectSpy).toHaveBeenCalledOnce();
  });

  it('shows unread badge on bubble when there are unread messages', () => {
    const { config, store, connection } = makeWidgetRoot({
      isOpen: false,
      unreadCount: 3,
    });

    render(
      <WidgetRoot
        config={config}
        state={store.getState()}
        store={store}
        connection={connection}
      />,
    );

    expect(screen.getByTestId('unread-badge')).toHaveTextContent('3');
  });
});
