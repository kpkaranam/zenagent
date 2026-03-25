/**
 * `zen deploy` command.
 *
 * Validates the agent config, bundles the agent source, uploads it to the
 * ZenAgent platform, and activates a new version.
 *
 * TODO: implement in Sprint 1
 */

export interface DeployCommandOptions {
  /** Path to the agent entry file. Defaults to ./src/agent.ts. */
  entry?: string;
  /** Optional human-readable commit message for this deployment. */
  message?: string;
  /** Deploy to a specific environment (e.g. "staging", "production"). */
  env?: string;
}

/**
 * Execute the `zen deploy` command.
 *
 * TODO: implement in Sprint 1
 */
export async function runDeploy(_options: DeployCommandOptions): Promise<void> {
  // TODO: implement in Sprint 1
  throw new Error('Not implemented');
}
