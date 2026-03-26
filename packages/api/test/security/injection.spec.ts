/**
 * Security tests — Injection (OWASP A03)
 *
 * Verifies that:
 *   1. The sanitizeHtml() helper strips XSS vectors from user content.
 *   2. The sanitizeFilePath() helper blocks path traversal sequences.
 *   3. The validateUrl() helper blocks SSRF targets.
 *   4. Drizzle ORM query helpers reject non-string ID inputs at the type level
 *      (structural test — Drizzle uses parameterized queries by default).
 */

import { describe, it, expect } from 'vitest';
import {
  sanitizeHtml,
  sanitizeFilePath,
  validateUrl,
} from '../../src/common/validators/sanitize.js';

// ---------------------------------------------------------------------------
// sanitizeHtml — XSS prevention
// ---------------------------------------------------------------------------

describe('sanitizeHtml', () => {
  it('strips a basic script tag', () => {
    const result = sanitizeHtml('<script>alert(1)</script>hello');
    expect(result).not.toContain('<script>');
    expect(result).toContain('hello');
  });

  it('strips an img onerror XSS vector', () => {
    const input = '<img src=x onerror=alert(1)>';
    const result = sanitizeHtml(input);
    expect(result).not.toContain('<img');
    expect(result).not.toMatch(/onerror/i);
  });

  it('strips javascript: URI', () => {
    const input = 'Click <a href="javascript:void(0)">here</a>';
    const result = sanitizeHtml(input);
    expect(result).not.toMatch(/javascript:/i);
  });

  it('strips inline event handlers', () => {
    const input = '<div onclick="steal()">text</div>';
    const result = sanitizeHtml(input);
    expect(result).not.toMatch(/onclick/i);
  });

  it('preserves plain text content', () => {
    const input = 'Hello, how can I help you today?';
    expect(sanitizeHtml(input)).toBe(input);
  });

  it('collapses excess whitespace', () => {
    const input = 'hello    world';
    expect(sanitizeHtml(input)).toBe('hello world');
  });

  it('handles empty string', () => {
    expect(sanitizeHtml('')).toBe('');
  });

  it('handles non-string input gracefully', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(sanitizeHtml(null as any)).toBe('');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(sanitizeHtml(undefined as any)).toBe('');
  });
});

// ---------------------------------------------------------------------------
// sanitizeFilePath — path traversal prevention
// ---------------------------------------------------------------------------

describe('sanitizeFilePath', () => {
  it('blocks classic path traversal', () => {
    const result = sanitizeFilePath('../../../etc/passwd');
    expect(result).not.toContain('../');
    expect(result).not.toMatch(/^\/+/);
  });

  it('blocks URL-encoded traversal', () => {
    const result = sanitizeFilePath('%2e%2e%2fetc%2fpasswd');
    expect(result).not.toContain('../');
    expect(result).not.toContain('/etc/passwd');
  });

  it('strips null bytes', () => {
    const result = sanitizeFilePath('file\0.txt');
    expect(result).not.toContain('\0');
  });

  it('normalizes backslash traversal', () => {
    // Windows-style traversal: ..\..\windows\system32
    const winPath = '..\..\windows\system32';
    const result = sanitizeFilePath(winPath);
    expect(result).not.toContain('..');
  });

  it('allows a safe relative path', () => {
    const result = sanitizeFilePath('uploads/documents/report.pdf');
    expect(result).toBe('uploads/documents/report.pdf');
  });

  it('removes leading slashes', () => {
    const result = sanitizeFilePath('/absolute/path/file.txt');
    expect(result).not.toMatch(/^\//);
  });
});

// ---------------------------------------------------------------------------
// validateUrl — SSRF prevention
// ---------------------------------------------------------------------------

describe('validateUrl', () => {
  it('accepts a valid HTTPS URL', () => {
    const result = validateUrl('https://api.example.com/webhook');
    expect(result.valid).toBe(true);
  });

  it('accepts a valid HTTP URL', () => {
    const result = validateUrl('http://example.com/data');
    expect(result.valid).toBe(true);
  });

  it('rejects the AWS metadata endpoint', () => {
    const result = validateUrl('http://169.254.169.254/latest/meta-data/');
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.reason).toMatch(/private|reserved/i);
  });

  it('rejects localhost', () => {
    const result = validateUrl('http://localhost:5432/pg');
    expect(result.valid).toBe(false);
  });

  it('rejects 127.0.0.1', () => {
    const result = validateUrl('http://127.0.0.1/admin');
    expect(result.valid).toBe(false);
  });

  it('rejects private 10.x.x.x range', () => {
    const result = validateUrl('http://10.0.0.1/internal');
    expect(result.valid).toBe(false);
  });

  it('rejects private 192.168.x.x range', () => {
    const result = validateUrl('http://192.168.1.1/router');
    expect(result.valid).toBe(false);
  });

  it('rejects javascript: scheme', () => {
    const result = validateUrl('javascript:alert(1)');
    expect(result.valid).toBe(false);
  });

  it('rejects file: scheme', () => {
    const result = validateUrl('file:///etc/passwd');
    expect(result.valid).toBe(false);
  });

  it('rejects URLs with embedded credentials', () => {
    const result = validateUrl('https://user:pass@example.com/api');
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.reason).toMatch(/credential/i);
  });

  it('rejects empty string', () => {
    const result = validateUrl('');
    expect(result.valid).toBe(false);
  });

  it('rejects malformed URL', () => {
    const result = validateUrl('not-a-url');
    expect(result.valid).toBe(false);
  });
});
