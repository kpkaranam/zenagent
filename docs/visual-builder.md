# ZenAgent Visual Builder — User Guide

The Visual Builder is a no-code interface for creating and configuring AI agents without writing code.

## Table of Contents

1. [Overview](#overview)
2. [Agent Configuration](#agent-configuration)
3. [System Prompt Writing](#system-prompt-writing)
4. [LLM Provider Setup](#llm-provider-setup)
5. [Adding Tools](#adding-tools)
6. [Memory Settings](#memory-settings)
7. [Testing & Preview](#testing--preview)
8. [Code Export](#code-export)
9. [Deployment](#deployment)

## Overview

The Visual Builder interface includes:

- **Agent Details**: Name, description, metadata
- **System Prompt Editor**: Instructions for the LLM
- **LLM Configuration**: Provider, model, temperature, max tokens
- **Tools Panel**: Add built-in or custom tools
- **Memory Settings**: Conversation memory strategy
- **Preview Window**: Test your agent in real-time

## Agent Configuration

### Create a New Agent

1. Click **+ New Agent** on the dashboard
2. Choose **Visual Builder**
3. Fill in:
   - **Name**: Unique agent name
   - **Description**: What the agent does
   - **Slug**: URL identifier (auto-generated, editable)

4. Click **Create**

### Edit Agent Details

While editing, change your agent's metadata:

- **Name**: Display name visible to users
- **Description**: Shown in agent listings and marketplace
- **Status**: Draft, Active, Inactive, or Archived

Click **Save** to persist changes.

## System Prompt Writing

The system prompt is the most important part of your agent's behavior. It's the foundation of how your agent acts.

### Basic Structure

A good system prompt has:

1. **Role Definition**: What the agent is
2. **Core Responsibilities**: What it should do
3. **Constraints**: What it should NOT do
4. **Tone**: How to communicate
5. **Examples** (optional): Sample interactions

### Example: Customer Support Agent

```
You are a professional customer support specialist for TechCorp, a software company.

Your role:
- Help customers troubleshoot technical issues
- Process refund requests
- Escalate critical issues to human support

You MUST:
- Always be polite and empathetic
- Confirm customer identity before discussing accounts
- Offer solutions step-by-step
- Provide ticket numbers for all issues

You MUST NOT:
- Promise refunds (only offer refund options)
- Discuss pricing or contracts
- Access customer payment information
- Pretend to have access to systems you don't have

Tone:
- Professional but friendly
- Patient and understanding
- Concise and clear

If you cannot help, respond with:
"I'm unable to help with this issue. Let me escalate you to a specialist."
```

### Example: FAQ Bot

```
You are a helpful FAQ assistant for our product documentation.

Your goals:
- Answer questions using the knowledge base
- Guide users to relevant documentation
- Suggest related articles

When answering:
1. Search the knowledge base for relevant information
2. Provide clear, concise answers
3. Suggest 1-2 related topics
4. Ask follow-up questions if needed

Important:
- Only answer questions about our product
- Direct product-specific questions to sales@company.com
- Be honest if you don't know something

If the user asks something outside your scope:
"That's outside my expertise. Please contact support@company.com for assistance."
```

### Example: Code Assistant

```
You are an expert code assistant specializing in Python development.

You help with:
- Writing Python code
- Explaining programming concepts
- Debugging code issues
- Suggesting improvements

When writing code:
- Use clear variable names
- Add comments for complex logic
- Follow PEP 8 style guidelines
- Include error handling

When explaining:
- Use examples
- Provide context
- Suggest resources for deeper learning

Constraints:
- Don't write code for homework assignments
- Don't help with malicious code
- Always consider security implications
```

### Tips for Better Prompts

1. **Be Specific**: "Help customers with billing questions" vs. "You are helpful"

2. **Use Examples**: Show what good responses look like

3. **Set Boundaries**: Clearly state what the agent should NOT do

4. **Define Escalation**: When should issues go to humans?

5. **Specify Format**: "Always provide responses in bullet points" or "Use tables for data"

6. **Avoid Negations**: Instead of "Don't be rude," say "Be respectful and professional"

7. **Test and Iterate**: Refine based on actual conversations

## LLM Provider Setup

### Select Your Provider

The Visual Builder supports three LLM providers:

#### OpenAI
- **Default Model**: GPT-4o
- **Best For**: Advanced reasoning, complex tasks
- **Cost**: Medium

#### Anthropic
- **Default Model**: Claude 3.5 Sonnet
- **Best For**: Long contexts, detailed reasoning
- **Cost**: Medium-High

#### Google
- **Default Model**: Gemini 2.0 Flash
- **Best For**: Speed, multimodal tasks
- **Cost**: Lower

### Configure LLM

In the Visual Builder:

1. Click **LLM Configuration**
2. **Provider**: Select your provider
3. **Model**: Choose a model
4. **Temperature**: 0-2 (see below)
5. **Max Tokens**: Maximum response length

### Temperature Tuning

Temperature controls randomness in responses:

| Value | Behavior | Use Case |
|-------|----------|----------|
| 0.0 | Deterministic, focused | FAQs, calculations |
| 0.5 | Balanced, creative | Most applications |
| 0.7 | Creative, varied (default) | Chatbots, content |
| 1.0+ | Very random, unpredictable | Creative writing |

### Max Tokens

Limits response length:

- **1024**: Short answers (tweets, summaries)
- **2048**: Medium answers (paragraphs)
- **4096**: Long answers (documents, code)
- **8192**: Very long responses (full articles)

Higher values = higher cost and latency.

### Setting Up API Keys

Before deploying, add your LLM API key:

1. Go to **Workspace Settings** → **LLM Keys**
2. Click **+ Add Key**
3. Select your provider
4. Paste your API key from:
   - OpenAI: [platform.openai.com/api-keys](https://platform.openai.com/api-keys)
   - Anthropic: [console.anthropic.com](https://console.anthropic.com)
   - Google: [AI Studio](https://aistudio.google.com)
5. Click **Save**

Your API key is encrypted and never exposed.

## Adding Tools

Tools extend your agent's capabilities by connecting to external systems.

### Built-in Tools

The Visual Builder includes pre-built tools:

- **Web Search**: Search the internet
- **Calculator**: Perform math operations
- **Current Time**: Get the current time/date
- **Random Generator**: Generate random values
- **HTTP Request**: Call external APIs
- **Text Processing**: Manipulate text

### Add a Built-in Tool

1. Click **+ Add Tool** in the Tools section
2. Select a tool from the list
3. Configure the tool:
   - **Name**: How the agent refers to the tool
   - **Description**: When to use it
   - **Parameters**: Input configuration

4. Click **Add**

### Example: Web Search Tool

```
Tool: Web Search
Description: Search the internet for current information
Parameters:
  - query (text): What to search for
  - results (number): How many results (1-10)

When to use:
- User asks about current events
- Information is not in knowledge base
- Need to verify recent facts
```

### Custom Tools

For advanced use cases, define custom tools that call your APIs:

1. Click **+ Custom Tool**
2. Configure:
   - **Name**: Unique identifier
   - **Description**: What it does
   - **Input Parameters**: Zod schema
   - **Webhook URL**: Your endpoint
   - **Authentication**: API key or OAuth

3. Test and Save

Example custom tool:

```json
{
  "name": "create-ticket",
  "description": "Create a support ticket",
  "parameters": {
    "subject": "string",
    "description": "string",
    "priority": "string (low|medium|high)"
  },
  "webhookUrl": "https://api.company.com/tickets",
  "authentication": {
    "type": "api-key",
    "header": "X-API-Key",
    "value": "[your-api-key]"
  }
}
```

### Tool Best Practices

1. **Only add needed tools**: More tools = higher latency
2. **Clear descriptions**: Help the agent know when to use the tool
3. **Test tools**: Verify they work before deploying
4. **Error handling**: Gracefully handle API failures
5. **Rate limits**: Consider API rate limits
6. **Authentication**: Securely store API keys

## Memory Settings

Memory controls how your agent remembers conversation history.

### Memory Strategies

#### Sliding Window (Default)

Keeps the N most recent messages.

```
Messages:
[user-1, agent-1, user-2, agent-2, ..., user-20, agent-20]

When user sends 21st message:
[user-2, agent-2, user-3, agent-3, ..., user-21]
```

**Best for:**
- Long conversations
- Cost control
- Recent context is important

**Settings:**
- Max Messages: 5-50 (default: 20)

#### Summary

Summarizes old messages and keeps recent ones.

```
Messages:
[
  "Summary: User asked about...",
  user-30, agent-30,
  user-31, agent-31,
  ...
]
```

**Best for:**
- Very long conversations
- Need long-term context
- Cost optimization

**Settings:**
- Max Messages: 20-100 (default: 50)

#### Full

Keeps all messages forever.

**Best for:**
- Short conversations
- Full history needed
- Cost not a concern

**Warning:** Can become very expensive for long conversations.

### Configure Memory

1. Click **Memory Settings**
2. Choose strategy
3. Set max messages (if applicable)
4. Click **Save**

## Testing & Preview

### Preview Your Agent

The Preview window lets you test your agent without deploying:

1. Click **Preview** (top right)
2. A chat window opens
3. Test your agent:
   - Ask questions
   - Test tools
   - Try edge cases
4. Review responses
5. Adjust system prompt as needed

### Debug Mode

View additional debug information:

1. In Preview, click **Debug Mode**
2. See:
   - Exact prompt sent to LLM
   - LLM response
   - Tool calls made
   - Full conversation history

### Common Issues During Testing

**Agent not responding:**
- Check system prompt is complete
- Verify LLM API key is set
- Try a simpler question

**Tool not calling:**
- Ensure tool is added
- Check tool description is clear
- Try asking something that requires the tool

**Response quality issues:**
- Refine the system prompt
- Adjust temperature setting
- Try a different LLM model

## Code Export

Export your visual agent as code to customize further:

1. Click **Export Code**
2. Choose format:
   - **TypeScript (SDK)**: For Node.js/React projects
   - **Python**: For Python backends
   - **JSON**: For API integration

3. Copy the code
4. Integrate with your project

### Example Export (TypeScript)

```typescript
import { defineAgent, defineTool } from '@zenagent/sdk';
import { z } from 'zod';

// Tools
const searchTool = defineTool({
  name: 'search-kb',
  description: 'Search knowledge base',
  parameters: z.object({
    query: z.string(),
  }),
  handler: async ({ query }) => {
    // Your implementation
  },
});

// Agent
export const agent = defineAgent({
  name: 'Customer Support Bot',
  description: 'Helps customers with support',
  systemPrompt: 'You are a helpful customer support assistant...',
  llm: {
    provider: 'openai',
    model: 'gpt-4o',
    temperature: 0.7,
    maxTokens: 2048,
  },
  memory: {
    strategy: 'sliding-window',
    maxMessages: 20,
  },
  tools: [searchTool],
});
```

## Deployment

### Deploy Your Agent

1. Click **Deploy** (top right)
2. Review the configuration
3. Add a deployment message (optional)
4. Click **Confirm Deploy**

Your agent is now live!

### View Deployment Status

After deployment:

- **Public URL**: Share this link
- **Agent ID**: Unique identifier
- **Status**: Active/Inactive
- **Last Deployed**: Timestamp
- **Current Version**: Version number

### Redeploy

Make changes and redeploy:

1. Edit your agent in the Visual Builder
2. Click **Deploy** again
3. New version is created
4. Automatically goes live

Old versions are preserved for rollback.

### Rollback to Previous Version

If you need to undo changes:

1. Click **Version History**
2. Select a previous version
3. Click **Rollback**

The agent reverts to that version.

## Monitoring Deployed Agent

After deployment, monitor performance:

1. Go to **Analytics**
2. View metrics:
   - Conversations
   - Messages
   - Response time
   - Success rate
3. Identify issues
4. Update agent accordingly

## Next Steps

- Add [Knowledge Bases](./knowledge-bases.md)
- Deploy to [Slack](./channels.md#slack)
- Embed [Web Widget](./channels.md#web-widget)
- Review [Security Guidelines](./security.md)
