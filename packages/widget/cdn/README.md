# ZenAgent Widget — CDN Serving Guide

The ZenAgent chat widget can be embedded on any website via a single `<script>` tag.
The CDN bundle is self-contained — it includes React and all widget styles,
so no additional dependencies are required on the host page.

## Quick Start

Add the following snippet to any HTML page, just before `</body>`:

```html
<!-- Add to any website -->
<script src="https://cdn.zenagent.dev/widget.js"></script>
<script>
  ZenAgent.init({
    agentId: 'your-agent-id',
    theme: { primaryColor: '#0066FF' }
  });
</script>
```

## API

### `ZenAgent.init(config)`

Mounts the chat widget. Safe to call once per page load.

| Option | Type | Required | Description |
|--------|------|----------|-------------|
| `agentId` | `string` | Yes | Your ZenAgent agent identifier |
| `apiUrl` | `string` | No | Override the API base URL (defaults to production) |
| `theme.primaryColor` | `string` | No | Primary accent color (hex, e.g. `#0066FF`) |
| `theme.position` | `'right' \| 'left'` | No | Bubble position (default: `right`) |
| `theme.title` | `string` | No | Widget header title (default: `Chat with us`) |

### `ZenAgent.toggle()`

Programmatically open or close the chat window.

### `ZenAgent.destroy()`

Unmounts the widget and releases all resources. Call before re-initialising with new config.

## Versioned URLs

| Channel | URL |
|---------|-----|
| Latest stable | `https://cdn.zenagent.dev/widget.js` |
| Pinned version | `https://cdn.zenagent.dev/widget/v1/widget.js` |

Always pin to a versioned URL in production to avoid unexpected breaking changes.

## Bundle Size

The CDN bundle is enforced to stay under **50 KB gzipped**.
Run `pnpm check-size` from the `packages/widget` directory to verify locally.

## Content Security Policy (CSP)

If your site uses a strict CSP, add the following directives:

```
script-src 'self' https://cdn.zenagent.dev;
connect-src 'self' https://api.zenagent.dev wss://api.zenagent.dev;
```

## Shadow DOM Isolation

The widget renders entirely inside a Shadow DOM, so its styles never conflict
with your site's CSS. No class-name collisions, no global style leakage.
