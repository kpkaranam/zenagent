/**
 * Tests for the AES-256-GCM crypto utilities used to protect LLM provider API keys.
 *
 * Coverage:
 * - encrypt / decrypt round-trip (happy path)
 * - Different master keys produce different ciphertexts
 * - Wrong master key fails decryption (GCM authentication error)
 * - Random salt: same plaintext encrypted twice yields different ciphertexts
 * - maskApiKey: normal key (>= 9 chars) shows first 4 + "..." + last 4
 * - maskApiKey: short key (< 9 chars) returns "****" regardless of content
 * - maskApiKey: exactly 9 chars (boundary) shows masked form
 * - encryptApiKey throws when masterKey is empty
 * - decryptApiKey throws when masterKey is empty
 * - Empty string plaintext can be round-tripped without error
 * - Tampered ciphertext fails authentication
 * - Long key round-trips correctly
 */
import { describe, it, expect } from 'vitest';
import { encryptApiKey, decryptApiKey, maskApiKey } from '../crypto.js';

const MASTER_KEY = 'super-secret-32-character-key!!!'; // exactly 32 chars

describe('encryptApiKey / decryptApiKey', () => {
  it('round-trips a typical API key', () => {
    const plain = 'sk-abcdefghijklmnopqrstuvwxyz1234567890';
    const encrypted = encryptApiKey(plain, MASTER_KEY);
    expect(decryptApiKey(encrypted, MASTER_KEY)).toBe(plain);
  });

  it('round-trips an empty string plaintext', () => {
    const encrypted = encryptApiKey('', MASTER_KEY);
    expect(decryptApiKey(encrypted, MASTER_KEY)).toBe('');
  });

  it('round-trips a long API key', () => {
    const plain = 'sk-ant-' + 'a'.repeat(200);
    const encrypted = encryptApiKey(plain, MASTER_KEY);
    expect(decryptApiKey(encrypted, MASTER_KEY)).toBe(plain);
  });

  it('produces base64 output containing only valid base64 characters', () => {
    const encrypted = encryptApiKey('test-key', MASTER_KEY);
    // base64 chars are A-Z, a-z, 0-9, +, /, = (padding)
    expect(encrypted).toMatch(/^[A-Za-z0-9+/=]+$/);
  });

  it('different master keys produce different ciphertexts', () => {
    const plain = 'sk-shared-plaintext';
    const enc1 = encryptApiKey(plain, MASTER_KEY);
    const enc2 = encryptApiKey(plain, 'another-secret-key-32-chars-xxxx');
    expect(enc1).not.toBe(enc2);
  });

  it('same plaintext encrypted twice produces different ciphertexts (random salt)', () => {
    const plain = 'sk-determinism-test';
    const enc1 = encryptApiKey(plain, MASTER_KEY);
    const enc2 = encryptApiKey(plain, MASTER_KEY);
    // Random salt + IV means each encryption is unique
    expect(enc1).not.toBe(enc2);
  });

  it('decryption with the wrong master key throws', () => {
    const plain = 'sk-secret-key-value';
    const encrypted = encryptApiKey(plain, MASTER_KEY);
    expect(() =>
      decryptApiKey(encrypted, 'wrong-master-key-32-chars-xxxxxxx'),
    ).toThrow();
  });

  it('decryption with tampered ciphertext throws (GCM auth tag mismatch)', () => {
    const plain = 'sk-tamper-test';
    const encrypted = encryptApiKey(plain, MASTER_KEY);

    // Flip a byte near the end (ciphertext region, after the 60-byte header)
    const buf = Buffer.from(encrypted, 'base64');
    buf[buf.length - 1] ^= 0xff;
    const tampered = buf.toString('base64');

    expect(() => decryptApiKey(tampered, MASTER_KEY)).toThrow();
  });

  it('encryptApiKey throws when masterKey is an empty string', () => {
    expect(() => encryptApiKey('some-key', '')).toThrow(
      'masterKey must not be empty',
    );
  });

  it('decryptApiKey throws when masterKey is an empty string', () => {
    const encrypted = encryptApiKey('some-key', MASTER_KEY);
    expect(() => decryptApiKey(encrypted, '')).toThrow(
      'masterKey must not be empty',
    );
  });
});

describe('maskApiKey', () => {
  it('masks a normal key (>= 9 chars) showing first 4 + "..." + last 4', () => {
    expect(maskApiKey('sk-abcdefgh')).toBe('sk-a...efgh');
  });

  it('masks the exact 9-char boundary key correctly', () => {
    // 9 chars: first 4 = "abcd", last 4 = "fghi"
    expect(maskApiKey('abcdefghi')).toBe('abcd...fghi');
  });

  it('returns "****" for a short key of 8 characters', () => {
    expect(maskApiKey('12345678')).toBe('****');
  });

  it('returns "****" for a very short key (1 char)', () => {
    expect(maskApiKey('x')).toBe('****');
  });

  it('returns "****" for an empty key', () => {
    expect(maskApiKey('')).toBe('****');
  });

  it('returns "****" for a 5-char key', () => {
    expect(maskApiKey('hello')).toBe('****');
  });

  it('masks a typical OpenAI key correctly', () => {
    const key = 'sk-proj-abcdefghijklmnopqrstuvwxyz1234';
    const masked = maskApiKey(key);
    expect(masked).toBe('sk-p...1234');
  });

  it('does not expose internal characters of short keys', () => {
    const masked = maskApiKey('secret8!');
    expect(masked).toBe('****');
    // None of the actual characters should appear
    expect(masked).not.toContain('s');
    expect(masked).not.toContain('8');
  });
});
