#!/usr/bin/env node
/**
 * `zen` CLI binary entry point.
 *
 * This file is compiled to bin/zen.js and referenced by the `bin` field in
 * package.json.  It simply delegates to the CLI module.
 *
 * TODO: implement in Sprint 1
 */

import { runCli } from '../src/cli/index.js';

runCli().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
