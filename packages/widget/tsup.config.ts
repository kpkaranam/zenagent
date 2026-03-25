/**
 * tsup build configuration for @zenagent/widget.
 *
 * Two build targets:
 *
 * 1. ESM library bundle (`dist/index.mjs` + `dist/index.js`)
 *    — consumed by React host apps that import the widget as a package.
 *    — React is kept as an external peer dependency (not bundled).
 *
 * 2. IIFE embed script (`dist/zenagent-widget.iife.js`)
 *    — a self-contained bundle delivered via CDN `<script>` tag.
 *    — React IS bundled here so the host page needs no dependencies.
 *    — Target: <50 KB gzipped (architecture constraint).
 *
 * Build command: `tsup` (reads this file automatically)
 */

import { defineConfig } from 'tsup';

export default defineConfig([
  // --- Library bundle (ESM + CJS) ------------------------------------------
  {
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: true,
    external: ['react', 'react-dom', '@zenagent/shared'],
    // Inline CSS as a string injected at runtime — Sprint 3 will implement
    // the shadow DOM style injection properly.
    loader: { '.css': 'text' },
    target: 'es2020',
    outDir: 'dist',
  },

  // --- Embed / IIFE bundle --------------------------------------------------
  {
    entry: { 'zenagent-widget.iife': 'src/core/embed.ts' },
    format: ['iife'],
    globalName: 'ZenAgentWidgetBundle',
    // Bundle React for the self-contained CDN script.
    noExternal: ['react', 'react-dom'],
    external: ['@zenagent/shared'],
    sourcemap: false,
    minify: true,
    loader: { '.css': 'text' },
    target: 'es2017', // broad browser compatibility for embed script
    outDir: 'dist',
  },
]);
