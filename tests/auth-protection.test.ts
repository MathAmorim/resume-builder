import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateEmail,
  validateSignupPassword,
  validateLoginInput,
  MAX_EMAIL_LENGTH,
} from '../src/lib/auth-validation';
import { RateLimiter, getClientIp } from '../src/lib/rate-limit';

test('validateEmail normaliza e-mails válidos e rejeita formatos inválidos ou longos demais', () => {
  const valid = validateEmail('  Usuario.Teste@Exemplo.COM.br  ');
  assert.deepEqual(valid, { ok: true, value: 'usuario.teste@exemplo.com.br' });

  assert.equal(validateEmail('').ok, false);
  assert.equal(validateEmail('sem-arroba').ok, false);
  assert.equal(validateEmail('a@b').ok, false);
  assert.equal(validateEmail('a@b.c').ok, false);
  assert.equal(validateEmail(`a@${'x'.repeat(MAX_EMAIL_LENGTH)}.com`).ok, false);
  assert.equal(validateEmail('user@example.com\r\n').ok, false);
});

test('validateSignupPassword aplica tamanho mínimo/máximo e complexidade', () => {
  assert.equal(validateSignupPassword('curta1').ok, false);
  assert.equal(validateSignupPassword('apenasletras').ok, false);
  assert.equal(validateSignupPassword(' Senha123 ').ok, false);
  assert.equal(validateSignupPassword('A1'.repeat(100)).ok, false);
  assert.deepEqual(validateSignupPassword('SenhaSegura1'), {
    ok: true,
    value: 'SenhaSegura1',
  });
});

test('validateLoginInput normaliza e-mail e rejeita payloads fora do limite', () => {
  const ok = validateLoginInput('  USER@Example.com ', 'qualquerSenha');
  assert.deepEqual(ok, {
    ok: true,
    value: { email: 'user@example.com', password: 'qualquerSenha' },
  });
  assert.equal(validateLoginInput(123, 'abc').ok, false);
  assert.equal(validateLoginInput('a@b.com', 'x'.repeat(200)).ok, false);
});

test('RateLimiter limita tentativas repetidas, retorna retryAfterSeconds e libera após janela', () => {
  const limiter = new RateLimiter({ maxRequests: 3, windowMs: 60_000, maxEntries: 5 });
  const t0 = 1_000_000;

  assert.equal(limiter.check('ip:1', t0).allowed, true);
  assert.equal(limiter.check('ip:1', t0 + 1000).allowed, true);
  assert.equal(limiter.check('ip:1', t0 + 2000).allowed, true);

  const blocked = limiter.check('ip:1', t0 + 3000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 57 && blocked.retryAfterSeconds <= 60);

  // Após expirar a janela, volta a permitir
  const afterWindow = limiter.check('ip:1', t0 + 61_000);
  assert.equal(afterWindow.allowed, true);

  // Respeita limite máximo de entradas (proteção contra memory exhaustion)
  for (let i = 0; i < 20; i++) {
    limiter.check(`ip:flood:${i}`, t0 + 62_000);
  }
  assert.ok(limiter.size <= 5);
});

test('getClientIp ignora headers sem TRUST_PROXY e usa o hop mais à direita quando atrás de proxy confiável', () => {
  const h1 = new Headers({ 'x-forwarded-for': '1.2.3.4, 203.0.113.10' });
  assert.equal(getClientIp(h1, false), 'direct');
  assert.equal(getClientIp(h1, true), '203.0.113.10');

  const h2 = new Headers({ 'x-real-ip': '198.51.100.2' });
  assert.equal(getClientIp(h2, true), '198.51.100.2');

  assert.equal(getClientIp(new Headers(), true), 'unknown');
});
