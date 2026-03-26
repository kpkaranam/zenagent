# ZenAgent SDK — Quick Start

Get a working AI agent running in 5 minutes.

## 1. Install the SDK

```bash
npm install @zenagent/sdk
```

## 2. Create Your Agent Configuration

Create a new file `src/agent.ts`:

```typescript
import { defineAgent, OpenAIProvider } from '@zenagent/sdk';

export const agent = defineAgent({
  name: 'Helpful Assistant',
  description: 'A friendly AI assistant',
  systemPrompt: 'You are a helpful AI assistant. Answer questions concisely and accurately.',
  llm: {
    provider: 'openai',
    model: 'gpt-4o',
    temperature: 0.7,
    maxTokens: 2048,
  },
});
```

## 3. Add Tools (Optional)

Tools allow your agent to interact with external systems:

```typescript
import { defineAgent, defineTool, OpenAIProvider } from '@zenagent/sdk';
import { z } from 'zod';

// Define a tool
const weatherTool = defineTool({
  name: 'get-weather',
  description: 'Get the current weather for a city',
  parameters: z.object({
    city: z.string().describe('The city name'),
  }),
  handler: async ({ city }) => {
    // Call your weather API
    const response = await fetch(`https://api.weather.com/current?q=${city}`);
    return response.json();
  },
});

export const agent = defineAgent({
  name: 'Weather Assistant',
  description: 'Provides weather information',
  systemPrompt: 'You are a weather assistant. Use the get-weather tool to answer questions.',
  llm: {
    provider: 'openai',
    model: 'gpt-4o',
  },
  tools: [weatherTool],
});
```

## 4. Run Locally

Start the development server:

```bash
npx zen dev --port 3737
```

This starts a local server at `http://localhost:3737` with:
- Interactive conversation interface
- Real-time streaming responses
- WebSocket support

Test your agent by visiting the URL in your browser.

### Development Flags

- `--port 3000` — Custom port (default: 3737)
- `--path ./src/custom-agent.ts` — Custom entry file (default: ./src/agent.ts)
- `--mock` — Use mock LLM responses (no API key needed)

## 5. Deploy

When you're ready to deploy:

```bash
npx zen deploy --message "Initial deployment"
```

This:
1. Validates your agent configuration
2. Creates an immutable version
3. Deploys to the ZenAgent platform
4. Returns a unique agent ID and URL

## 6. Full Working Example

```typescript
// src/agent.ts
import { defineAgent, defineTool, OpenAIProvider } from '@zenagent/sdk';
import { z } from 'zod';

// Tool: Get current time
const getTimeTool = defineTool({
  name: 'get-time',
  description: 'Get the current time',
  parameters: z.object({}),
  handler: async () => {
    return { time: new Date().toISOString() };
  },
});

// Tool: Calculate
const calculateTool = defineTool({
  name: 'calculate',
  description: 'Perform basic math operations',
  parameters: z.object({
    operation: z.enum(['add', 'subtract', 'multiply', 'divide']),
    a: z.number(),
    b: z.number(),
  }),
  handler: async ({ operation, a, b }) => {
    let result: number;
    switch (operation) {
      case 'add': result = a + b; break;
      case 'subtract': result = a - b; break;
      case 'multiply': result = a * b; break;
      case 'divide': result = a / b; break;
    }
    return { result };
  },
});

// Define your agent
export const agent = defineAgent({
  name: 'Math & Time Assistant',
  description: 'Helps with calculations and tells the time',
  systemPrompt: `You are a helpful assistant that can tell time and perform math.
When asked to calculate, use the calculate tool.
When asked for the time, use the get-time tool.
Always provide clear explanations.`,
  llm: {
    provider: 'openai',
    model: 'gpt-4o',
    temperature: 0.7,
    maxTokens: 1024,
  },
  memory: {
    strategy: 'sliding-window',
    maxMessages: 20,
  },
  tools: [getTimeTool, calculateTool],
});
```

Run it:

```bash
# Development
npx zen dev

# Deploy to production
npx zen deploy --message "Math and time assistant"
```

## API Keys

Before running `zen dev` or `zen deploy`, set your LLM provider API key:

```bash
# OpenAI
export OPENAI_API_KEY=sk-...

# Anthropic
export ANTHROPIC_API_KEY=sk-ant-...

# Google
export GOOGLE_API_KEY=AIzaSy...
```

For mock responses during development:

```bash
npx zen dev --mock
```

## Next Steps

- Read the [SDK Guide](./guide.md) for detailed configuration options
- Check the [API Reference](./api.md) for all available classes and methods
- Deploy your agent to the [ZenAgent Platform](https://zenagent.ai)
- Explore the [Marketplace](https://zenagent.ai/marketplace) for templates

## Troubleshooting

**"Provider not found"**

The Agent requires an LLM provider. Ensure you:
1. Pass a provider when instantiating: `new Agent(config, { provider })`
2. Or set the corresponding environment variable

**"Tool validation failed"**

Check that tool input matches the Zod schema. Enable debug logging:

```bash
npx zen dev --verbose
```

**"Command not found: zen"**

Install the SDK globally:

```bash
npm install -g @zenagent/sdk
```

Or use `npx` to run directly:

```bash
npx @zenagent/sdk@latest dev
```
