# ZenAgent Platform — Getting Started

Welcome to ZenAgent! This guide will help you create your first AI agent in 5 minutes.

## 1. Sign Up / Sign In

Visit [https://zenagent.ai](https://zenagent.ai)

- Click **Sign Up** to create a new account
- Enter your email and password
- Verify your email address
- Or use **Sign In** if you already have an account

You'll be taken to the dashboard.

## 2. Create Your First Workspace

A workspace is your organization space where you build and deploy agents.

1. Click **Create Workspace** on the dashboard
2. Enter a name (e.g., "My Company")
3. Optionally enter a URL slug
4. Click **Create**

You're now the owner of your workspace.

## 3. Create an Agent

### Option A: Visual Builder (No Coding)

1. Click **+ New Agent**
2. Select **Visual Builder**
3. Enter agent details:
   - **Name**: "Customer Support Bot"
   - **Description**: "Helps customers with support requests"

4. Configure your agent:
   - **System Prompt**: Instructions for the agent
   - **LLM Provider**: Choose OpenAI, Anthropic, or Google
   - **Model**: Select a model (e.g., GPT-4o)

5. Click **Create & Configure**

### Option B: SDK (For Developers)

Use the ZenAgent SDK to build agents programmatically.

1. Install the SDK:
   ```bash
   npm install @zenagent/sdk
   ```

2. Create your agent (`src/agent.ts`):
   ```typescript
   import { defineAgent } from '@zenagent/sdk';

   export const agent = defineAgent({
     name: 'Customer Support Bot',
     description: 'Helps customers with support requests',
     systemPrompt: 'You are a helpful customer support assistant.',
     llm: {
       provider: 'openai',
       model: 'gpt-4o',
     },
   });
   ```

3. Start development server:
   ```bash
   npx zen dev
   ```

4. Deploy:
   ```bash
   npx zen deploy
   ```

## 4. Configure Your Agent

### System Prompt

This is where you define your agent's behavior, personality, and instructions.

**Example for a Support Bot:**

```
You are a professional customer support assistant for an e-commerce company.

Your responsibilities:
- Answer customer questions about products and orders
- Help with returns and refunds
- Provide friendly, helpful responses
- Escalate complex issues to human support
- Use the customer's order history when available

Tone: Polite, professional, empathetic
```

### LLM Provider Setup

Before you can use your agent, you need to provide API keys for your chosen LLM provider.

#### OpenAI
1. Go to your workspace **Settings**
2. Click **LLM Keys**
3. Click **Add New Key**
4. Select **OpenAI**
5. Paste your API key from [platform.openai.com](https://platform.openai.com)
6. Click **Save**

#### Anthropic
1. Get your API key from [console.anthropic.com](https://console.anthropic.com)
2. In workspace **Settings** → **LLM Keys**
3. Click **Add New Key**
4. Select **Anthropic**
5. Paste your API key
6. Click **Save**

#### Google
1. Get your API key from [AI Studio](https://aistudio.google.com)
2. In workspace **Settings** → **LLM Keys**
3. Click **Add New Key**
4. Select **Google**
5. Paste your API key
6. Click **Save**

### Add Tools (Optional)

Tools allow your agent to interact with external systems.

In the **Visual Builder**:
1. Click **+ Add Tool**
2. Select a pre-built tool or create custom
3. Configure tool parameters
4. Save

Tools can:
- Query databases
- Call external APIs
- Send emails
- Create tickets
- Search knowledge bases

## 5. Deploy Your Agent

### Via Visual Builder

1. Click **Preview** to test your agent
2. Click **Deploy** when ready
3. Your agent gets a unique URL
4. Share the URL to start conversations

### Via SDK

```bash
npx zen deploy --message "Initial deployment"
```

You'll get:
- Agent ID: `agent_xyz`
- Public URL: `https://zenagent.ai/agent/agent_xyz`

## 6. Add to Your Website

### Web Widget

Embed a chat widget on your website:

1. Go to your agent's **Settings**
2. Click **Embed Widget**
3. Copy the embed code:

```html
<script src="https://cdn.zenagent.ai/widget.js"></script>
<script>
  ZenAgent.init({
    agentId: 'agent_xyz',
    theme: {
      primaryColor: '#0066cc',
      position: 'bottom-right',
    },
  });
</script>
```

4. Paste into your website's HTML
5. The chat widget appears on your site

### Customize the Widget

In the dashboard, go to **Widget Customization**:

- **Colors**: Match your brand
- **Position**: Bottom-right, bottom-left, etc.
- **Greeting Message**: Initial message shown to users
- **Avatar**: Custom bot avatar

## Next Steps

### 1. Add Knowledge Bases

Connect documents so your agent can search and reference them:

1. Click **Knowledge Bases** in your agent
2. Click **+ New Knowledge Base**
3. Upload documents (PDF, TXT, DOCX)
4. Enable in your agent

Your agent can now search these documents when answering questions.

### 2. Integrate with Slack

Deploy your agent as a Slack bot:

1. Go to **Integrations** → **Slack**
2. Click **Connect**
3. Authorize the Slack app
4. Select channels where the bot will be active
5. Done! Bot is now in your Slack workspace

### 3. Monitor with Analytics

View agent performance:

1. Go to **Analytics**
2. See metrics:
   - **Conversations**: Total and active
   - **Messages**: Total processed
   - **Avg Response Time**: Performance
   - **Success Rate**: Conversation completion

### 4. Explore the Marketplace

Find pre-built agent templates:

1. Click **Marketplace** in the sidebar
2. Browse templates by category
3. Click **Install** on any template
4. It creates a new agent in your workspace

### 5. Manage Collaborators

Invite team members:

1. Go to **Workspace Settings**
2. Click **Members**
3. Click **+ Invite**
4. Enter their email
5. Choose role (Owner, Editor, Viewer)
6. Send invitation

## Troubleshooting

### "Agent not responding"

1. Check your LLM API key is valid
2. Check your OpenAI/Anthropic account has credits
3. Review agent logs in **Activity** tab
4. Try a simpler prompt

### "Widget not appearing"

1. Clear your browser cache
2. Check the embed code is correct
3. Check the agent is deployed (not in draft)
4. Check browser console for errors

### "Tool not working"

1. Check tool input parameters
2. Verify external API is accessible
3. Check API credentials are correct
4. Review tool execution logs

## Tips for Success

1. **Write clear system prompts**: Be specific about behavior
2. **Test thoroughly**: Use the preview before deploying
3. **Monitor analytics**: Watch how users interact
4. **Iterate**: Update prompts based on user feedback
5. **Use tools wisely**: Add only tools the agent needs
6. **Keep context reasonable**: Use sliding-window memory for long conversations
7. **Version control**: Use meaningful deploy messages

## Resources

- **Documentation**: [docs.zenagent.ai](https://docs.zenagent.ai)
- **SDK Guide**: [SDK Documentation](../packages/sdk/docs/guide.md)
- **API Reference**: [API Docs](../packages/api/docs/api-reference.md)
- **Community**: [Discord Community](https://discord.gg/zenagent)
- **Status**: [Status Page](https://status.zenagent.ai)

## Getting Help

- Check the [FAQ](https://zenagent.ai/faq)
- Browse [Community Discussions](https://community.zenagent.ai)
- Email support: [support@zenagent.ai](mailto:support@zenagent.ai)
- Schedule a demo: [calendly.com/zenagent](https://calendly.com/zenagent)

---

**You're all set!** Your first agent is deployed. Start sharing it with users and watch it learn from interactions.
