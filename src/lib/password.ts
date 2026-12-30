import crypto from 'crypto';

const SCRYPT_PREFIX = 'scrypt';
const SALT_BYTES = 16;
const KEY_LENGTH = 64;
const SCRYPT_OPTIONS = {
  N: 16384,
  r: 8,
  p: 1,
} as const;

const LEGACY_SHA256_REGEX = /^[a-f0-9]{64}$/i;

export interface PasswordVerifyResult {
  valid: boolean;
  needsRehash: boolean;
}

export function isModernPasswordHash(storedHash: string): boolean {
  return storedHash.startsWith(`${SCRYPT_PREFIX}$`);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(SALT_BYTES).toString('hex');
  const derivedKey = crypto
    .scryptSync(password, salt, KEY_LENGTH, SCRYPT_OPTIONS)
    .toString('hex');
  return `${SCRYPT_PREFIX}$${salt}$${derivedKey}`;
}

export function verifyPassword(
  password: string,
  storedHash: string
): PasswordVerifyResult {
  if (!password || !storedHash) {
    return { valid: false, needsRehash: false };
  }

  if (isModernPasswordHash(storedHash)) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) {
      return { valid: false, needsRehash: false };
    }
    const [, salt, keyHex] = parts;
    if (!salt || !keyHex || keyHex.length % 2 !== 0) {
      return { valid: false, needsRehash: false };
    }

    try {
      const expectedKey = Buffer.from(keyHex, 'hex');
      if (expectedKey.length === 0) {
        return { valid: false, needsRehash: false };
      }
      const derivedKey = crypto.scryptSync(
        password,
        salt,
        expectedKey.length,
        SCRYPT_OPTIONS
      );
      if (derivedKey.length !== expectedKey.length) {
        return { valid: false, needsRehash: false };
      }
      return {
        valid: crypto.timingSafeEqual(derivedKey, expectedKey),
        needsRehash: false,
      };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }

  // Compatibilidade com hashes SHA-256 legados para migração transparente no login
  if (LEGACY_SHA256_REGEX.test(storedHash)) {
    const expected = Buffer.from(storedHash.toLowerCase(), 'hex');
    const actual = crypto.createHash('sha256').update(password).digest();
    const valid =
      expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
    return { valid, needsRehash: valid };
  }

  return { valid: false, needsRehash: false };
}
