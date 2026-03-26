# ZenAgent Channels — Deployment Guide

Deploy your agent across multiple communication channels.

## Table of Contents

1. [Web Widget](#web-widget)
2. [Slack](#slack)
3. [Webhooks](#webhooks)
4. [Email](#email)
5. [WhatsApp](#whatsapp)

## Web Widget

Embed an AI chat widget on your website.

### Quick Start

1. Go to your agent's **Settings** → **Channels**
2. Click **Web Widget**
3. Copy the embed code:

```html
<script src="https://cdn.zenagent.ai/widget.js"></script>
<script>
  ZenAgent.init({
    agentId: 'agent_xyz',
  });
</script>
```

4. Paste into your website's `<head>` or before `</body>`
5. Widget appears immediately

### Customization

#### Colors & Styling

```html
<script>
  ZenAgent.init({
    agentId: 'agent_xyz',
    theme: {
      primaryColor: '#0066cc',      // Button and accent color
      backgroundColor: '#ffffff',    // Chat window background
      textColor: '#333333',         // Message text color
      accentColor: '#0052a3',       // Active states
      borderRadius: '8px',          // Widget roundedness
    },
  });
</script>
```

#### Position & Size

```html
<script>
  ZenAgent.init({
    agentId: 'agent_xyz',
    position: 'bottom-right',  // bottom-right, bottom-left, top-right, top-left
    offset: {
      x: 20,  // Distance from edge (px)
      y: 20,
    },
    width: '380px',            // Widget width
    height: '600px',           // Widget height
  });
</script>
```

#### Messages & Copy

```html
<script>
  ZenAgent.init({
    agentId: 'agent_xyz',
    greeting: 'Hello! How can I help?',
    placeholder: 'Type your message...',
    buttonLabel: 'Chat with us',
    closeLabel: 'Close',
  });
</script>
```

#### Header & Branding

```html
<script>
  ZenAgent.init({
    agentId: 'agent_xyz',
    header: {
      title: 'Customer Support',
      subtitle: 'We typically reply within 1 minute',
      avatarUrl: 'https://company.com/avatar.png',
      showHeader: true,
    },
  });
</script>
```

### Advanced Configuration

#### Identify Users

Send user information for personalization:

```html
<script>
  ZenAgent.init({
    agentId: 'agent_xyz',
    user: {
      id: 'user_12345',
      name: 'John Doe',
      email: 'john@example.com',
      metadata: {
        accountType: 'premium',
        signupDate: '2024-01-15',
      },
    },
  });
</script>
```

Your agent can reference this in its system prompt:
```
The user is {{ user.name }}, a {{ user.metadata.accountType }} member.
Use their information to provide personalized support.
```

#### Pre-fill Messages

```html
<script>
  ZenAgent.init({
    agentId: 'agent_xyz',
    context: {
      page: window.location.pathname,
      referrer: document.referrer,
      product: 'Widget Pro',
    },
  });
</script>
```

Agent can use this context in conversations.

#### Event Handling

```html
<script>
  const chat = ZenAgent.init({ agentId: 'agent_xyz' });

  // When widget opens
  chat.on('open', () => {
    console.log('Chat opened');
  });

  // When message is sent
  chat.on('message', (msg) => {
    console.log('Message sent:', msg);
  });

  // When widget closes
  chat.on('close', () => {
    console.log('Chat closed');
  });

  // When conversation ends
  chat.on('end', (reason) => {
    console.log('Conversation ended:', reason);
  });
</script>
```

### Display Rules

Show/hide the widget based on conditions:

```html
<script>
  ZenAgent.init({
    agentId: 'agent_xyz',
    displayRules: {
      showOnPages: ['/support', '/help'],        // Only on certain pages
      hideOnPages: ['/checkout', '/admin'],      // Hide on these pages
      delay: 5000,                                // Show after 5 seconds
      showOnScrollTo: 0.5,                       // Show when user scrolls 50%
      showAfterInactivity: 30000,                // Show after 30s of inactivity
    },
  });
</script>
```

### Styling with CSS

Customize the widget appearance with CSS:

```css
/* Widget frame */
.zenagent-widget {
  border-radius: 12px;
  box-shadow: 0 4px 12px rgba(0,0,0,0.15);
}

/* Messages */
.zenagent-message-user {
  background: #0066cc;
  color: white;
  border-radius: 8px;
}

.zenagent-message-assistant {
  background: #f0f0f0;
  color: #333;
  border-radius: 8px;
}

/* Input area */
.zenagent-input {
  border: 1px solid #ddd;
  border-radius: 6px;
}
```

---

## Slack

Deploy your agent as a Slack bot in your workspace.

### Setup

#### 1. Create Slack App

1. Go to [api.slack.com/apps](https://api.slack.com/apps)
2. Click **Create New App**
3. Choose **From an app manifest**
4. Copy this manifest:

```yaml
display_information:
  name: ZenAgent Bot
features:
  bot_user:
    display_name: ZenAgent
    always_online: false
scopes:
  bot:
    - chat:write
    - commands
    - app_mentions:read
settings:
  org_deploy_enabled: false
  socket_mode_enabled: false
  token_rotation_enabled: false
```

5. Click **Create**

#### 2. Install to Workspace

1. Go to **Install App** in your Slack app settings
2. Click **Install to Workspace**
3. Authorize the app
4. You'll see:
   - **Bot Token**: `xoxb-...`
   - **Signing Secret**: `...`

#### 3. Configure in ZenAgent

1. Go to your agent's **Channels** → **Slack**
2. Enter:
   - **Bot Token**: Paste from Slack
   - **Signing Secret**: Paste from Slack
   - **Channels**: Select which channels the bot can access

3. Click **Save**

4. Your agent is now in Slack!

### Usage in Slack

#### Direct Messages

Users can DM the bot:

```
@ZenAgent Help, my order isn't arriving
```

The agent responds in the DM thread.

#### Channel Messages

In channels where the bot has access:

```
#support Hey @ZenAgent, how do I reset my password?
```

The bot responds in the thread.

#### Slash Commands

Create custom commands:

1. In Slack app settings, go to **Slash Commands**
2. Click **Create New Command**
3. Create `/agent-help`:
   - **Command**: `/agent-help`
   - **Request URL**: `https://api.zenagent.ai/slack/commands`
   - **Short Description**: "Ask ZenAgent for help"

4. Save
5. In Slack: `/agent-help What's your return policy?`

### Best Practices

1. **Set channel permissions**: Bot should only access support channels
2. **Use threads**: Replies stay organized
3. **Provide context**: Users should know what the bot can help with
4. **Monitor conversations**: Review Slack history for agent improvements
5. **Add to Slack Workflow Builder**: Trigger agent responses from other tools

### Slack Configuration Options

```json
{
  "channel": "slack",
  "enabled": true,
  "botToken": "xoxb-...",
  "signingSecret": "...",
  "channels": ["#support", "#sales"],
  "threadMode": true,
  "reactions": true,
  "appendStatusOnEnd": true
}
```

---

## Webhooks

Trigger agents via HTTP webhooks from external systems.

### Create a Webhook

1. Go to your agent's **Channels** → **Webhooks**
2. Click **+ New Webhook**
3. Configure:
   - **Name**: "Form Submissions"
   - **Trigger**: Select event type

4. Click **Create**

You'll receive:
- **Webhook URL**: Unique endpoint
- **Secret**: HMAC signing key

### Making Webhook Calls

Send a POST request:

```bash
curl -X POST https://webhooks.zenagent.ai/webhook_xyz \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Secret: whk_secret_..." \
  -d '{
    "userId": "user_123",
    "message": "I need help with my account",
    "metadata": {
      "page": "/products",
      "referrer": "google.com"
    }
  }'
```

### Verify Webhook Signature

Verify the request came from ZenAgent:

```typescript
import crypto from 'crypto';

function verifyWebhookSignature(
  body: string,
  signature: string,
  secret: string
): boolean {
  const computed = crypto
    .createHmac('sha256', secret)
    .update(body)
    .digest('hex');
  return computed === signature;
}

// In your webhook handler
const signature = req.headers['x-webhook-signature'];
const isValid = verifyWebhookSignature(
  req.body,
  signature,
  process.env.WEBHOOK_SECRET
);

if (!isValid) {
  res.status(401).send('Invalid signature');
  return;
}
```

### Webhook Response

The agent processes the message and responds:

```json
{
  "conversationId": "conv_123",
  "response": "How can I assist with your account today?",
  "status": "responded",
  "timestamp": "2025-03-26T12:00:00Z"
}
```

### Retry Logic

Webhooks are retried automatically:
- Retry Interval: Exponential backoff (1s, 2s, 4s, 8s)
- Max Retries: 5
- Timeout: 30 seconds

### Use Cases

1. **Form Submissions**: Process contact form data
2. **Support Tickets**: Augment ticket creation with AI
3. **Event Processing**: Trigger agents on system events
4. **Integration**: Connect with external tools

---

## Email

Deploy agents to email for asynchronous support.

### Setup Email Channel

1. Go to **Channels** → **Email**
2. Configure:
   - **Email Address**: support@yourcompany.com
   - **Response Prefix**: "[AUTO-RESPONSE]"
   - **Enable HTML**: Show formatted responses

3. Save

### How It Works

1. User sends email to support@yourcompany.com
2. Agent receives the message
3. Agent processes and responds
4. Reply is sent via email

### Configuration

```json
{
  "channel": "email",
  "enabled": true,
  "emailAddress": "support@company.com",
  "responsePrefix": "[AUTO-RESPONSE]",
  "includeOriginalMessage": true,
  "maxResponseLength": 5000,
  "htmlFormat": true
}
```

---

## WhatsApp

Deploy agents to WhatsApp Business API for mobile messaging.

### Setup

1. Register with **WhatsApp Business**
2. Get credentials:
   - **Phone Number ID**
   - **Business Account ID**
   - **Access Token**

3. In ZenAgent, go to **Channels** → **WhatsApp**
4. Enter credentials
5. Save

### Usage

Users message your WhatsApp Business number and get instant responses.

### Configuration

```json
{
  "channel": "whatsapp",
  "enabled": true,
  "phoneNumberId": "...",
  "businessAccountId": "...",
  "accessToken": "..."
}
```

---

## Multi-Channel Management

### View All Channels

In your agent settings, see all active channels:

```
Web Widget     ✓ Active
Slack          ✓ Active
Webhooks       ✓ Active (3 endpoints)
Email          ✓ Active
WhatsApp       ✗ Disabled
```

### Channel Analytics

View metrics per channel:

1. Go to **Analytics** → **By Channel**
2. See:
   - Conversations per channel
   - Response times
   - Success rates
   - User engagement

### Disable/Enable Channels

Temporarily pause channels without losing configuration:

1. Go to **Channels**
2. Click the toggle next to the channel
3. Configuration is saved for when you re-enable

---

## Cross-Channel Consistency

Your agent behaves consistently across all channels:

1. **Same System Prompt**: Used everywhere
2. **Same Tools**: Available on all channels
3. **Same Knowledge Base**: Accessed from any channel
4. **Same Memory**: Conversation history shared (if same user)

Override per-channel if needed:

```json
{
  "channels": {
    "web": {
      "enabled": true,
      "greeting": "Hello from our website!",
      "characterLimit": 8000
    },
    "slack": {
      "enabled": true,
      "greeting": "Hey there!",
      "characterLimit": 4000
    },
    "email": {
      "enabled": true,
      "greeting": "Thank you for your email",
      "characterLimit": 5000
    }
  }
}
```

---

## Troubleshooting

**Widget not appearing:**
- Check agent is deployed
- Clear browser cache
- Check embed code is correct

**Slack bot not responding:**
- Verify bot token is correct
- Check bot has channel access
- Review Slack app logs

**Webhook not working:**
- Check endpoint URL
- Verify request body format
- Check for timeouts
- Review agent logs

---

For more help, see the [API Reference](../packages/api/docs/api-reference.md#channels).
