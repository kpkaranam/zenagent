/**
 * @zenagent/config
 *
 * Shared configuration package for the ZenAgent monorepo.
 *
 * Available configs (no build step required — import directly):
 *
 *   ESLint:
 *     import config from '@zenagent/config/eslint';
 *
 *   TypeScript (extend in tsconfig.json):
 *     { "extends": "@zenagent/config/typescript/base" }
 *
 *   Vitest:
 *     import { baseVitestConfig } from '@zenagent/config/vitest';
 */

// Re-export vitest base config so it can be imported as a module
export { baseVitestConfig } from './vitest/config.js';
