/**
 * tsup build configuration for @zenagent/widget.
 *
 * Two build targets:
 *
 * 1. ESM/CJS library bundle (`dist/index.mjs` + `dist/index.js`)
 *    — consumed by React host apps that import the widget as a package.
 *    — React is kept as an external peer dependency (not bundled).
 *
 * 2. IIFE embed script (`dist/cdn/embed.global.js`)
 *    — a self-contained bundle delivered via CDN <script> tag.
 *    — React IS bundled here so the host page needs no dependencies.
 *    — CSS is inlined as a string and injected into the Shadow DOM at runtime.
 *    — Target: <50 KB gzipped (enforced by scripts/check-size.ts).
 *
 * Build command: `tsup` (reads this file automatically)
 */

import { defineConfig } from 'tsup';

export default defineConfig([
  // --- Library bundle (ESM + CJS) -------------------------------------------
  {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: true,
    external: ['react', 'react-dom', '@zenagent/shared'],
    loader: { '.css': 'text' },
    target: 'es2020',
    outDir: 'dist',
  },

  // --- Embed / IIFE bundle (CDN self-contained) ------------------------------
  {
    entry: ['src/core/embed.ts'],
    format: ['iife'],
    globalName: 'ZenAgent',
    // Bundle React into the IIFE so the host page needs no dependencies.
    noExternal: ['react', 'react-dom'],
    external: ['@zenagent/shared'],
    sourcemap: false,
    minify: true,
    // Broad browser compatibility for embed scripts.
    target: 'es2017',
    outDir: 'dist/cdn',
    // Inline CSS as a string — styles are injected into Shadow DOM at runtime.
    esbuildOptions(options) {
      options.loader = { ...options.loader, '.css': 'text' };
    },
  },
]);
