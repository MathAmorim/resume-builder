import { MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH } from './password';

export const MAX_EMAIL_LENGTH = 254;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateEmail(email: unknown): ValidationResult<string> {
  if (typeof email !== 'string' || CONTROL_CHAR_REGEX.test(email)) {
    return { ok: false, error: 'Informe um e-mail válido.' };
  }
  const normalized = normalizeEmail(email);
  if (!normalized || normalized.length > MAX_EMAIL_LENGTH) {
    return {
      ok: false,
      error: `O e-mail deve ter entre 1 e ${MAX_EMAIL_LENGTH} caracteres.`,
    };
  }
  if (!EMAIL_REGEX.test(normalized)) {
    return { ok: false, error: 'Informe um endereço de e-mail válido.' };
  }
  return { ok: true, value: normalized };
}

export function validateSignupPassword(password: unknown): ValidationResult<string> {
  if (typeof password !== 'string' || !password) {
    return { ok: false, error: 'A senha é obrigatória.' };
  }
  if (password !== password.trim()) {
    return {
      ok: false,
      error: 'A senha não deve começar nem terminar com espaços.',
    };
  }
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `A senha deve ter entre ${MIN_PASSWORD_LENGTH} e ${MAX_PASSWORD_LENGTH} caracteres.`,
    };
  }
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumberOrSymbol = /[^a-zA-Z\s]/.test(password);
  if (!hasLetter || !hasNumberOrSymbol) {
    return {
      ok: false,
      error: 'A senha deve combinar letras com pelo menos um número ou símbolo.',
    };
  }
  return { ok: true, value: password };
}

export function validateLoginInput(
  email: unknown,
  password: unknown
): ValidationResult<{ email: string; password: string }> {
  if (typeof email !== 'string' || typeof password !== 'string') {
    return { ok: false, error: 'E-mail e senha são obrigatórios.' };
  }
  const normalizedEmail = normalizeEmail(email);
  if (
    !normalizedEmail ||
    normalizedEmail.length > MAX_EMAIL_LENGTH ||
    CONTROL_CHAR_REGEX.test(normalizedEmail)
  ) {
    return { ok: false, error: 'E-mail e senha são obrigatórios.' };
  }
  if (!password || password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, error: 'Credenciais inválidas.' };
  }
  return { ok: true, value: { email: normalizedEmail, password } };
}
