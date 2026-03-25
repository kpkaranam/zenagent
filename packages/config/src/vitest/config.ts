import { defineConfig } from 'vitest/config';

/**
 * Shared base Vitest configuration for all ZenAgent packages.
 * Extend this in each package's vitest.config.ts:
 *
 *   import { baseVitestConfig } from '@zenagent/config/vitest';
 *   export default defineConfig({ ...baseVitestConfig });
 */
export const baseVitestConfig = defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['**/*.test.ts', '**/*.spec.ts'],
    exclude: ['node_modules', 'dist', '.turbo', 'coverage'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/**',
        'dist/**',
        '.turbo/**',
        'coverage/**',
        '**/*.test.ts',
        '**/*.spec.ts',
        '**/*.config.ts',
        '**/*.config.js',
      ],
    },
  },
});

export default baseVitestConfig;
