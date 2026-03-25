/**
 * Type declaration for CSS files imported as plain strings.
 *
 * tsup/esbuild loads `.css` files as text strings (via `loader: { '.css': 'text' }`).
 * This declaration tells TypeScript to treat `import styles from './widget.css'`
 * as a `string` module so the typecheck passes.
 */
declare module '*.css' {
  const content: string;
  export default content;
}
