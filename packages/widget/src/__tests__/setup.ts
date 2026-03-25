/**
 * Vitest global test setup for the widget package.
 *
 * - Polyfills `crypto.randomUUID` in jsdom (not available by default)
 * - Polyfills `HTMLElement.prototype.attachShadow` for shadow DOM tests
 * - Provides a clean ResizeObserver stub
 */
import { vi } from 'vitest';
import '@testing-library/jest-dom';

// ---------------------------------------------------------------------------
// crypto.randomUUID polyfill
// ---------------------------------------------------------------------------
if (typeof crypto === 'undefined' || typeof crypto.randomUUID !== 'function') {
  let counter = 0;
  Object.defineProperty(globalThis, 'crypto', {
    value: {
      randomUUID: () => `test-uuid-${++counter}`,
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
        return arr;
      },
    },
    configurable: true,
  });
}

// ---------------------------------------------------------------------------
// attachShadow polyfill for jsdom
// ---------------------------------------------------------------------------
if (!HTMLElement.prototype.attachShadow) {
  HTMLElement.prototype.attachShadow = function (
    this: HTMLElement,
    _init: ShadowRootInit,
  ): ShadowRoot {
    // Minimal polyfill: create a div to hold shadow children
    const shadowHost = document.createElement('div');
    shadowHost.setAttribute('data-shadow-root', 'true');
    this.appendChild(shadowHost);

    // Return a minimal ShadowRoot-like object
    const shadowRoot = shadowHost as unknown as ShadowRoot;
    return shadowRoot;
  };
}

// ---------------------------------------------------------------------------
// ResizeObserver stub (jsdom doesn't implement this)
// ---------------------------------------------------------------------------
if (!globalThis.ResizeObserver) {
  (globalThis as typeof globalThis & { ResizeObserver: unknown }).ResizeObserver = vi.fn().mockImplementation(() => ({
    observe: vi.fn(),
    unobserve: vi.fn(),
    disconnect: vi.fn(),
  }));
}

// ---------------------------------------------------------------------------
// fetch stub (jsdom may not provide fetch — tests override it per-test)
// ---------------------------------------------------------------------------
if (!globalThis.fetch) {
  (globalThis as typeof globalThis & { fetch: unknown }).fetch = vi.fn();
}

// ---------------------------------------------------------------------------
// scrollIntoView polyfill (jsdom doesn't implement it)
// ---------------------------------------------------------------------------
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = vi.fn();
}
