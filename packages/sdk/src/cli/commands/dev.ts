/**
 * `zen dev` command.
 *
 * Starts a local development server with a chat UI, hot-reload on file
 * changes, and direct LLM provider calls using the developer's API keys.
 *
 * TODO: implement in Sprint 1
 */

export interface DevCommandOptions {
  /** Port to listen on. Defaults to 3141. */
  port?: number;
  /** Use mock LLM responses instead of real providers. */
  mock?: boolean;
  /** Path to the agent entry file. Defaults to ./src/agent.ts. */
  entry?: string;
}

/**
 * Execute the `zen dev` command.
 *
 * TODO: implement in Sprint 1
 */
export async function runDev(_options: DevCommandOptions): Promise<void> {
  // TODO: implement in Sprint 1
  throw new Error('Not implemented');
}
