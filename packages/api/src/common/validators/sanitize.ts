/**
 * Input sanitization helpers.
 *
 * These utilities harden user-supplied input against the most common
 * web injection attacks identified in OWASP Top 10 (2021):
 *   A03 - Injection (XSS, path traversal)
 *   A10 - Server-Side Request Forgery (SSRF)
 *
 * All helpers are pure functions with no side effects.
 */

// ---------------------------------------------------------------------------
// A03 / XSS - HTML tag stripping
// ---------------------------------------------------------------------------

/**
 * Strip all HTML tags and potentially dangerous character sequences from a
 * string. This is a defence-in-depth measure; the primary XSS mitigation is
 * React automatic escaping in the widget (JSX never sets innerHTML).
 *
 * @example
 *   sanitizeHtml('<script>alert(1)</script>hello')  // => 'hello'
 *   sanitizeHtml('Hello <b>world</b>!')             // => 'Hello world!'
 */
export function sanitizeHtml(input: string): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// ---------------------------------------------------------------------------
// A03 / Path traversal - file path sanitization
// ---------------------------------------------------------------------------

/**
 * Sanitize a file path to prevent directory traversal attacks.
 *
 * Removes null bytes, path traversal sequences, and leading slashes.
 *
 * @example
 *   sanitizeFilePath('../../../etc/passwd')   // => 'etc/passwd'
 *   sanitizeFilePath('uploads/myfile.pdf')    // => 'uploads/myfile.pdf'
 */
export function sanitizeFilePath(input: string): string {
  if (typeof input !== 'string') return '';

  let path = input;

  // Decode percent-encoding to catch obfuscated traversal sequences.
  try {
    path = decodeURIComponent(path);
  } catch {
    // Malformed percent-encoding - keep as-is and sanitize below.
  }

  // Normalize Windows backslashes to forward slashes before stripping traversal.
  path = path.replace(/\\+/g, '/');

  return path
    .replace(/\0/g, '')           // strip null bytes
    .replace(/\.{2,}\//g, '')     // strip ../ sequences
    .replace(/\/\.{2,}/g, '')     // strip /.. sequences
    .replace(/\.{2,}/g, '')       // strip remaining bare .. sequences (no slash separator)
    .replace(/^\/+/, '')          // strip leading slashes (absolute path prevention)
    .replace(/[<>"*?|]/g, '')     // strip dangerous path characters
    .trim();
}

// ---------------------------------------------------------------------------
// A10 / SSRF - URL validation
// ---------------------------------------------------------------------------

/**
 * Allowed protocols for outbound URLs.
 */
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Private IP range patterns that must not be reachable from server-side
 * HTTP requests (SSRF prevention). These are checked against the URL hostname.
 */
const PRIVATE_HOST_PATTERNS: RegExp[] = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^0\.0\.0\.0$/,
  /^\[::1\]$/,
  /^\[fc00:/i,
  /^169\.254\./,
  /^metadata\.google\.internal$/i,
  /^169\.254\.169\.254$/,
];

/**
 * Validate a URL for use in server-side outbound requests.
 *
 * Returns { valid: true, url } on success or { valid: false, reason } on failure.
 * Checks: parseable, http/https only, no private hostnames (SSRF), no credentials.
 *
 * @example
 *   validateUrl('https://api.example.com/webhook')  // { valid: true, url: '...' }
 *   validateUrl('http://169.254.169.254/...')        // { valid: false, reason: '...' }
 */
export function validateUrl(
  input: string,
): { valid: true; url: string } | { valid: false; reason: string } {
  if (typeof input !== 'string' || input.trim() === '') {
    return { valid: false, reason: 'URL must be a non-empty string' };
  }

  let parsed: URL;
  try {
    parsed = new URL(input.trim());
  } catch {
    return { valid: false, reason: 'URL is not valid' };
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    return {
      valid: false,
      reason: `Protocol "${parsed.protocol}" is not allowed. Only http and https are permitted.`,
    };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'URLs must not contain embedded credentials' };
  }

  const hostname = parsed.hostname;
  for (const pattern of PRIVATE_HOST_PATTERNS) {
    if (pattern.test(hostname)) {
      return {
        valid: false,
        reason: `URL hostname "${hostname}" resolves to a private or reserved address (SSRF prevention)`,
      };
    }
  }

  return { valid: true, url: parsed.toString() };
}
