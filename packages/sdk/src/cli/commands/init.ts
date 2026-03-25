/**
 * `zen init <project-name>` command.
 *
 * Scaffolds a new agent project directory with a package.json, tsconfig,
 * example agent definition, and .env.example.
 *
 * TODO: implement in Sprint 1
 */

export interface InitCommandOptions {
  /** Target directory name / project name. */
  name: string;
  /** Template to use from the marketplace. Defaults to "default". */
  template?: string;
}

/**
 * Execute the `zen init` command.
 *
 * TODO: implement in Sprint 1
 */
export async function runInit(_options: InitCommandOptions): Promise<void> {
  // TODO: implement in Sprint 1
  throw new Error('Not implemented');
}
