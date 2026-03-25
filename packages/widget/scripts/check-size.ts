/**
 * Widget bundle size budget check.
 *
 * Verifies that the CDN embed bundle (dist/cdn/embed.global.js) is within the
 * 50 KB gzipped budget defined in the architecture constraints.
 *
 * Run via: pnpm check-size (uses tsx for zero-compile execution)
 *
 * This script is also called in CI after the widget build step.
 */

import { gzipSync } from 'zlib';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const BUDGET_BYTES = 50_000; // 50 KB gzipped
const BUNDLE_PATH = resolve(import.meta.dirname, '../dist/cdn/embed.global.js');

let bundle: Buffer;
try {
  bundle = readFileSync(BUNDLE_PATH);
} catch {
  console.error(`ERROR: Could not read bundle at ${BUNDLE_PATH}`);
  console.error('Run "pnpm build" or "pnpm build:cdn" first.');
  process.exit(1);
}

const gzipped = gzipSync(bundle);
const rawKb = (bundle.length / 1024).toFixed(2);
const gzKb = (gzipped.length / 1024).toFixed(2);
const budgetKb = (BUDGET_BYTES / 1024).toFixed(0);

console.log(`Widget bundle: ${rawKb} KB raw | ${gzKb} KB gzipped (budget: ${budgetKb} KB)`);

if (gzipped.length > BUDGET_BYTES) {
  console.error(
    `ERROR: Widget bundle exceeds ${budgetKb} KB gzipped budget! ` +
    `Actual: ${gzKb} KB. Reduce dependencies or enable more aggressive tree-shaking.`,
  );
  process.exit(1);
}

console.log('Bundle size check passed.');
