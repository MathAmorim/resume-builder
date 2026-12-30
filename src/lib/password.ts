import crypto from 'crypto';

const SCRYPT_PREFIX = 'scrypt';
const SALT_BYTES = 16;
const KEY_LENGTH = 64;
const DEFAULT_N = 32768; // 2^15 (~32 MiB)
const DEFAULT_R = 8;
const DEFAULT_P = 1;
const SCRYPT_MAXMEM = 64 * 1024 * 1024; // 64 MiB

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

const HEX_REGEX = /^[a-f0-9]+$/i;
const LEGACY_SHA256_REGEX = /^[a-f0-9]{64}$/i;
const PARAMS_REGEX = /^N=(\d+),r=(\d+),p=(\d+)$/;

// Hash dummy constante para equalizar tempo de resposta quando usuário não existe
const DUMMY_SALT = '00112233445566778899aabbccddeeff';
const DUMMY_KEY = '00'.repeat(KEY_LENGTH);
const DUMMY_SCRYPT_HASH = `${SCRYPT_PREFIX}$N=${DEFAULT_N},r=${DEFAULT_R},p=${DEFAULT_P}$${DUMMY_SALT}$${DUMMY_KEY}`;

export interface PasswordVerifyResult {
  valid: boolean;
  needsRehash: boolean;
}

function scryptAsync(
  password: string,
  salt: string,
  keylen: number,
  options: crypto.ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

function formatScryptHash(
  salt: string,
  derivedKeyHex: string,
  N = DEFAULT_N,
  r = DEFAULT_R,
  p = DEFAULT_P
): string {
  return `${SCRYPT_PREFIX}$N=${N},r=${r},p=${p}$${salt}$${derivedKeyHex}`;
}

export function isModernPasswordHash(storedHash: string): boolean {
  return storedHash.startsWith(`${SCRYPT_PREFIX}$`);
}

export function hashPasswordSync(password: string): string {
  if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error('Senha fora dos limites permitidos.');
  }
  const salt = crypto.randomBytes(SALT_BYTES).toString('hex');
  const derivedKey = crypto
    .scryptSync(password, salt, KEY_LENGTH, {
      N: DEFAULT_N,
      r: DEFAULT_R,
      p: DEFAULT_P,
      maxmem: SCRYPT_MAXMEM,
    })
    .toString('hex');
  return formatScryptHash(salt, derivedKey);
}

export async function hashPassword(password: string): Promise<string> {
  if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error('Senha fora dos limites permitidos.');
  }
  const salt = crypto.randomBytes(SALT_BYTES).toString('hex');
  const derivedKey = await scryptAsync(password, salt, KEY_LENGTH, {
    N: DEFAULT_N,
    r: DEFAULT_R,
    p: DEFAULT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return formatScryptHash(salt, derivedKey.toString('hex'));
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<PasswordVerifyResult> {
  if (
    typeof password !== 'string' ||
    typeof storedHash !== 'string' ||
    password.length === 0 ||
    password.length > MAX_PASSWORD_LENGTH ||
    storedHash.length === 0
  ) {
    return { valid: false, needsRehash: false };
  }

  if (isModernPasswordHash(storedHash)) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) {
      return { valid: false, needsRehash: false };
    }
    const [, paramsPart, salt, keyHex] = parts;
    const match = PARAMS_REGEX.exec(paramsPart);
    if (!match) {
      return { valid: false, needsRehash: false };
    }

    const N = Number(match[1]);
    const r = Number(match[2]);
    const p = Number(match[3]);

    // Limites seguros para impedir DoS por parâmetros adulterados no banco
    const isPowerOfTwo = N >= 16384 && N <= 65536 && (N & (N - 1)) === 0;
    if (!isPowerOfTwo || r < 8 || r > 16 || p < 1 || p > 4) {
      return { valid: false, needsRehash: false };
    }

    if (
      !salt ||
      !HEX_REGEX.test(salt) ||
      salt.length < SALT_BYTES * 2 ||
      !keyHex ||
      !HEX_REGEX.test(keyHex) ||
      keyHex.length !== KEY_LENGTH * 2
    ) {
      return { valid: false, needsRehash: false };
    }

    try {
      const expectedKey = Buffer.from(keyHex, 'hex');
      const derivedKey = await scryptAsync(password, salt, KEY_LENGTH, {
        N,
        r,
        p,
        maxmem: SCRYPT_MAXMEM,
      });
      const valid =
        derivedKey.length === expectedKey.length &&
        crypto.timingSafeEqual(derivedKey, expectedKey);
      const needsRehash = valid && (N < DEFAULT_N || r < DEFAULT_R || p < DEFAULT_P);
      return { valid, needsRehash };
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

export async function verifyDummyPassword(password: string): Promise<void> {
  const safeInput =
    typeof password === 'string' && password.length > 0
      ? password.slice(0, MAX_PASSWORD_LENGTH)
      : 'dummy-password-placeholder';
  await verifyPassword(safeInput, DUMMY_SCRYPT_HASH);
}
