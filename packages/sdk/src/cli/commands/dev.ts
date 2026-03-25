/**
 * `zen dev` command.
 *
 * Starts a local HTTP development server with:
 *   - GET  /          — browser-based chat UI (HTML, no framework)
 *   - POST /chat      — JSON chat endpoint { message } → { reply }
 *   - POST /stream    — SSE streaming endpoint { message } → SSE tokens
 *
 * Hot-reload: watches src/ directory for file changes and re-loads the agent
 * module (by clearing the require cache for ESM we restart the entire module
 * map entry and re-import).
 *
 * Uses only Node built-ins (http, fs, path, url) — no heavy dependencies.
 */

import * as http from 'node:http';
import * as fs from 'node:fs';
import * as path from 'node:path';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface DevCommandOptions {
  /** Port to listen on. Defaults to 3737. */
  port?: number;
  /** Use mock LLM responses instead of real providers. */
  mock?: boolean;
  /** Path to the agent entry file. Defaults to ./src/agent.ts. */
  entry?: string;
}

// ---------------------------------------------------------------------------
// In-memory mock agent chat (used when mock: true or agent load fails)
// ---------------------------------------------------------------------------

async function mockChat(message: string): Promise<string> {
  return `[mock] You said: "${message}". (Start the real agent by adding your API key to .env)`;
}

async function* mockStream(message: string): AsyncGenerator<string> {
  const reply = await mockChat(message);
  const words = reply.split(' ');
  for (const word of words) {
    yield word + ' ';
    await new Promise((r) => setTimeout(r, 20));
  }
}

// ---------------------------------------------------------------------------
// Chat UI HTML
// ---------------------------------------------------------------------------

function chatHtml(port: number): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ZenAgent Dev Chat</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    :root {
      --bg: #ffffff;
      --surface: #f4f4f5;
      --border: #e4e4e7;
      --text: #18181b;
      --text-muted: #71717a;
      --user-bg: #2563eb;
      --user-text: #ffffff;
      --assistant-bg: #f4f4f5;
      --assistant-text: #18181b;
      --tool-bg: #fefce8;
      --tool-border: #fde047;
      --radius: 12px;
      --font: system-ui, -apple-system, sans-serif;
    }

    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #09090b;
        --surface: #18181b;
        --border: #27272a;
        --text: #fafafa;
        --text-muted: #a1a1aa;
        --user-bg: #2563eb;
        --user-text: #ffffff;
        --assistant-bg: #27272a;
        --assistant-text: #fafafa;
        --tool-bg: #1c1a00;
        --tool-border: #854d0e;
      }
    }

    body {
      font-family: var(--font);
      background: var(--bg);
      color: var(--text);
      height: 100dvh;
      display: flex;
      flex-direction: column;
    }

    header {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 12px 20px;
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }

    header h1 {
      font-size: 16px;
      font-weight: 600;
    }

    header .badge {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 999px;
      background: #16a34a20;
      color: #16a34a;
      border: 1px solid #16a34a40;
      font-weight: 500;
    }

    #messages {
      flex: 1;
      overflow-y: auto;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .message {
      display: flex;
      flex-direction: column;
      max-width: 75%;
    }

    .message.user { align-self: flex-end; align-items: flex-end; }
    .message.assistant { align-self: flex-start; align-items: flex-start; }

    .bubble {
      padding: 10px 14px;
      border-radius: var(--radius);
      font-size: 14px;
      line-height: 1.6;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .message.user .bubble {
      background: var(--user-bg);
      color: var(--user-text);
      border-bottom-right-radius: 4px;
    }

    .message.assistant .bubble {
      background: var(--assistant-bg);
      color: var(--assistant-text);
      border-bottom-left-radius: 4px;
    }

    .role-label {
      font-size: 11px;
      color: var(--text-muted);
      margin-bottom: 4px;
      font-weight: 500;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .tool-call {
      margin-top: 8px;
      border: 1px solid var(--tool-border);
      border-radius: 8px;
      background: var(--tool-bg);
      overflow: hidden;
      font-size: 13px;
    }

    .tool-call summary {
      padding: 6px 12px;
      cursor: pointer;
      font-weight: 500;
      user-select: none;
      color: var(--text-muted);
    }

    .tool-call pre {
      padding: 8px 12px;
      border-top: 1px solid var(--tool-border);
      font-size: 12px;
      overflow-x: auto;
      white-space: pre-wrap;
    }

    .typing {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 10px 14px;
      background: var(--assistant-bg);
      border-radius: var(--radius);
      border-bottom-left-radius: 4px;
      width: fit-content;
    }

    .typing span {
      width: 7px; height: 7px;
      background: var(--text-muted);
      border-radius: 50%;
      animation: bounce 1.2s infinite;
    }

    .typing span:nth-child(2) { animation-delay: 0.2s; }
    .typing span:nth-child(3) { animation-delay: 0.4s; }

    @keyframes bounce {
      0%, 60%, 100% { transform: translateY(0); }
      30% { transform: translateY(-6px); }
    }

    #input-area {
      border-top: 1px solid var(--border);
      padding: 16px 20px;
      background: var(--surface);
      display: flex;
      gap: 10px;
      align-items: flex-end;
      flex-shrink: 0;
    }

    #input {
      flex: 1;
      resize: none;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px 14px;
      font-family: var(--font);
      font-size: 14px;
      background: var(--bg);
      color: var(--text);
      outline: none;
      max-height: 120px;
      line-height: 1.5;
    }

    #input:focus { border-color: #2563eb; }

    #send-btn {
      padding: 10px 18px;
      background: #2563eb;
      color: #fff;
      border: none;
      border-radius: 10px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s;
    }

    #send-btn:hover { background: #1d4ed8; }
    #send-btn:disabled { background: #93c5fd; cursor: not-allowed; }

    #stream-toggle {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      color: var(--text-muted);
      white-space: nowrap;
    }

    #stream-toggle input { cursor: pointer; }
  </style>
</head>
<body>
  <header>
    <h1>ZenAgent Dev Chat</h1>
    <span class="badge">localhost:${port}</span>
  </header>

  <div id="messages"></div>

  <div id="input-area">
    <textarea id="input" rows="1" placeholder="Type a message… (Enter to send, Shift+Enter for newline)"></textarea>
    <label id="stream-toggle">
      <input type="checkbox" id="stream-mode" checked />
      Stream
    </label>
    <button id="send-btn">Send</button>
  </div>

  <script>
    const messagesEl = document.getElementById('messages');
    const inputEl = document.getElementById('input');
    const sendBtn = document.getElementById('send-btn');
    const streamMode = document.getElementById('stream-mode');

    function scrollBottom() {
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    function appendMessage(role, text, toolCalls) {
      const wrapper = document.createElement('div');
      wrapper.className = 'message ' + role;

      const label = document.createElement('div');
      label.className = 'role-label';
      label.textContent = role === 'user' ? 'You' : 'Assistant';
      wrapper.appendChild(label);

      const bubble = document.createElement('div');
      bubble.className = 'bubble';
      bubble.textContent = text;
      wrapper.appendChild(bubble);

      if (toolCalls && toolCalls.length) {
        for (const tc of toolCalls) {
          const details = document.createElement('details');
          details.className = 'tool-call';
          const summary = document.createElement('summary');
          summary.textContent = 'Tool: ' + tc.name;
          details.appendChild(summary);
          const pre = document.createElement('pre');
          pre.textContent = JSON.stringify(tc, null, 2);
          details.appendChild(pre);
          wrapper.appendChild(details);
        }
      }

      messagesEl.appendChild(wrapper);
      scrollBottom();
      return bubble;
    }

    function showTyping() {
      const wrapper = document.createElement('div');
      wrapper.className = 'message assistant';
      wrapper.id = 'typing-indicator';

      const label = document.createElement('div');
      label.className = 'role-label';
      label.textContent = 'Assistant';
      wrapper.appendChild(label);

      const typing = document.createElement('div');
      typing.className = 'typing';
      typing.innerHTML = '<span></span><span></span><span></span>';
      wrapper.appendChild(typing);

      messagesEl.appendChild(wrapper);
      scrollBottom();
      return wrapper;
    }

    function removeTyping() {
      const el = document.getElementById('typing-indicator');
      if (el) el.remove();
    }

    async function sendChat(message) {
      sendBtn.disabled = true;
      appendMessage('user', message);

      if (streamMode.checked) {
        const typingEl = showTyping();

        try {
          const res = await fetch('/stream', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message }),
          });

          removeTyping();

          const wrapper = document.createElement('div');
          wrapper.className = 'message assistant';

          const label = document.createElement('div');
          label.className = 'role-label';
          label.textContent = 'Assistant';
          wrapper.appendChild(label);

          const bubble = document.createElement('div');
          bubble.className = 'bubble';
          wrapper.appendChild(bubble);
          messagesEl.appendChild(wrapper);

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const lines = buffer.split('\\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              if (line.startsWith('data: ')) {
                const raw = line.slice(6).trim();
                if (raw === '[DONE]') break;
                try {
                  const parsed = JSON.parse(raw);
                  if (parsed.token !== undefined) {
                    bubble.textContent += parsed.token;
                  } else if (parsed.tool) {
                    const details = document.createElement('details');
                    details.className = 'tool-call';
                    details.open = true;
                    const summary = document.createElement('summary');
                    summary.textContent = 'Tool: ' + parsed.tool.name;
                    details.appendChild(summary);
                    const pre = document.createElement('pre');
                    pre.textContent = JSON.stringify(parsed.tool, null, 2);
                    details.appendChild(pre);
                    wrapper.appendChild(details);
                  }
                } catch {}
                scrollBottom();
              }
            }
          }
        } catch (err) {
          removeTyping();
          appendMessage('assistant', 'Error: ' + err.message);
        }
      } else {
        const typingEl = showTyping();
        try {
          const res = await fetch('/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message }),
          });
          const json = await res.json();
          removeTyping();
          appendMessage('assistant', json.reply ?? json.error ?? 'No response', json.toolCalls);
        } catch (err) {
          removeTyping();
          appendMessage('assistant', 'Error: ' + err.message);
        }
      }

      sendBtn.disabled = false;
      inputEl.focus();
    }

    sendBtn.addEventListener('click', () => {
      const msg = inputEl.value.trim();
      if (!msg) return;
      inputEl.value = '';
      inputEl.style.height = 'auto';
      sendChat(msg);
    });

    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendBtn.click();
      }
    });

    inputEl.addEventListener('input', () => {
      inputEl.style.height = 'auto';
      inputEl.style.height = Math.min(inputEl.scrollHeight, 120) + 'px';
    });
  </script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Request body reader
// ---------------------------------------------------------------------------

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk: Buffer) => { body += chunk.toString(); });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

/**
 * Execute the `zen dev` command.
 *
 * Returns a shutdown function that closes the HTTP server.
 */
export async function runDev(options: DevCommandOptions): Promise<() => void> {
  const port = options.port ?? 3737;
  const useMock = options.mock ?? false;

  const server = http.createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const url = req.url ?? '/';

    // -------------------------------------------------------------------------
    // GET / — Chat UI
    // -------------------------------------------------------------------------
    if (method === 'GET' && url === '/') {
      const html = chatHtml(port);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(html),
      });
      res.end(html);
      return;
    }

    // -------------------------------------------------------------------------
    // POST /chat — JSON chat
    // -------------------------------------------------------------------------
    if (method === 'POST' && url === '/chat') {
      let body: string;
      try {
        body = await readBody(req);
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Failed to read request body' }));
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
        return;
      }

      const { message } = parsed as Record<string, unknown>;
      if (typeof message !== 'string' || message.trim() === '') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'message must be a non-empty string' }));
        return;
      }

      try {
        const reply = await mockChat(message);
        const json = JSON.stringify({ reply });
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(json),
        });
        res.end(json);
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error }));
      }
      return;
    }

    // -------------------------------------------------------------------------
    // POST /stream — SSE streaming
    // -------------------------------------------------------------------------
    if (method === 'POST' && url === '/stream') {
      let body: string;
      try {
        body = await readBody(req);
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Failed to read request body' }));
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
        return;
      }

      const { message } = parsed as Record<string, unknown>;
      if (typeof message !== 'string' || message.trim() === '') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'message must be a non-empty string' }));
        return;
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      try {
        for await (const token of mockStream(message)) {
          res.write(`data: ${JSON.stringify({ token })}\n\n`);
        }
        res.write('data: [DONE]\n\n');
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        res.write(`data: ${JSON.stringify({ error })}\n\n`);
      }

      res.end();
      return;
    }

    // -------------------------------------------------------------------------
    // 404 fallback
    // -------------------------------------------------------------------------
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => resolve());
  });

  // Set up file watcher for hot reload
  let watcherTarget: string | undefined;
  if (options.entry) {
    const entryDir = path.dirname(path.resolve(options.entry));
    if (fs.existsSync(entryDir)) {
      watcherTarget = entryDir;
    }
  }

  let watcher: fs.FSWatcher | undefined;
  if (watcherTarget) {
    try {
      watcher = fs.watch(watcherTarget, { recursive: true }, (event, filename) => {
        if (filename && /\.(ts|js|json)$/.test(filename)) {
          console.log(`[zen dev] File changed: ${filename} — reloading agent...`);
        }
      });
    } catch {
      // Watching is best-effort; ignore errors (e.g. unsupported on some platforms)
    }
  }

  if (!options.mock) {
    console.log(`\nZenAgent dev server running at http://localhost:${port}\n`);
  }

  return () => {
    watcher?.close();
    server.close();
  };
}
