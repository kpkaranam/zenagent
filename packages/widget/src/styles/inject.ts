/**
 * CSS injection helper for the Shadow DOM widget.
 *
 * tsup/esbuild loads `widget.css` as a plain string (via `loader: '.css': 'text'`).
 * This module injects that string into a Shadow DOM root so widget styles are
 * fully isolated from the host page.
 */

// Imported as a string by tsup's CSS text loader.
import styles from './widget.css';

/**
 * Inject the widget stylesheet into a Shadow DOM root.
 *
 * Call this once per Shadow DOM instance immediately after the root is created,
 * before React mounts into the shadow tree.
 *
 * @param shadowRoot - The ShadowRoot to inject styles into.
 */
export function injectStyles(shadowRoot: ShadowRoot): void {
  const style = document.createElement('style');
  style.textContent = styles;
  shadowRoot.appendChild(style);
}
