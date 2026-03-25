/**
 * `zen rollback <version>` command.
 *
 * Re-activates a previously deployed agent version.
 *
 * TODO: implement in Sprint 1
 */

export interface RollbackCommandOptions {
  /** Version number to roll back to. */
  version: number;
  /** Agent ID. Inferred from zen.config.ts if omitted. */
  agentId?: string;
  /** Skip confirmation prompt. */
  yes?: boolean;
}

/**
 * Execute the `zen rollback` command.
 *
 * TODO: implement in Sprint 1
 */
export async function runRollback(_options: RollbackCommandOptions): Promise<void> {
  // TODO: implement in Sprint 1
  throw new Error('Not implemented');
}
