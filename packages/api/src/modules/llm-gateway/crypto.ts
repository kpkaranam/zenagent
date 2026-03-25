/**
 * Cryptographic utilities for LLM provider API key encryption.
 *
 * Encryption scheme: AES-256-GCM with scrypt key derivation.
 * Each encryption generates a random 32-byte salt and 12-byte IV.
 * Stored format (base64): salt(32B) + iv(12B) + authTag(16B) + ciphertext(varB)
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

const SALT_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const KEY_BYTES = 32;

/**
 * scrypt parameters — N=32768 is memory-hard while remaining sub-second.
 * maxmem is set to 64 MiB (128 * N * r = 33,554,432 bytes) with a 2x safety
 * margin so that Node.js does not reject the call with ERR_CRYPTO_INVALID_SCRYPT_PARAMS.
 */
const SCRYPT_PARAMS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/**
 * Derive a 256-bit AES key from the master key and a per-encryption salt.
 */
function deriveKey(masterKey: string, salt: Buffer): Buffer {
  return scryptSync(masterKey, salt, KEY_BYTES, SCRYPT_PARAMS) as Buffer;
}

/**
 * Encrypt a plain-text API key using AES-256-GCM.
 * Generates a fresh random salt and IV on every call so identical plaintexts
 * produce different ciphertexts.
 *
 * @param plainKey   The raw API key string to protect.
 * @param masterKey  The application-level encryption secret (min 32 chars).
 * @returns          Base64-encoded blob: salt + iv + authTag + ciphertext.
 */
export function encryptApiKey(plainKey: string, masterKey: string): string {
  if (!masterKey || masterKey.length === 0) {
    throw new Error('masterKey must not be empty');
  }

  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = deriveKey(masterKey, salt);

  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainKey, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // Layout: [salt(32)] [iv(12)] [authTag(16)] [ciphertext(n)]
  const blob = Buffer.concat([salt, iv, authTag, encrypted]);
  return blob.toString('base64');
}

/**
 * Decrypt a base64 blob produced by {@link encryptApiKey}.
 *
 * @param encryptedKey  Base64 blob from encryptApiKey.
 * @param masterKey     The same application-level encryption secret used at encryption time.
 * @returns             The original plain-text API key.
 * @throws              If authentication fails (wrong key or tampered data).
 */
export function decryptApiKey(encryptedKey: string, masterKey: string): string {
  if (!masterKey || masterKey.length === 0) {
    throw new Error('masterKey must not be empty');
  }

  const blob = Buffer.from(encryptedKey, 'base64');

  const salt = blob.subarray(0, SALT_BYTES);
  const iv = blob.subarray(SALT_BYTES, SALT_BYTES + IV_BYTES);
  const authTag = blob.subarray(SALT_BYTES + IV_BYTES, SALT_BYTES + IV_BYTES + AUTH_TAG_BYTES);
  const ciphertext = blob.subarray(SALT_BYTES + IV_BYTES + AUTH_TAG_BYTES);

  const key = deriveKey(masterKey, salt);

  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Produce a redacted representation of an API key safe to display in the UI.
 * - Keys of 9 or more characters: first 4 chars + "..." + last 4 chars.
 * - Keys shorter than 9 characters: "****" (never reveal any chars).
 *
 * @param key  The raw (plain-text) API key.
 * @returns    Masked string.
 */
export function maskApiKey(key: string): string {
  if (key.length < 9) {
    return '****';
  }
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}
