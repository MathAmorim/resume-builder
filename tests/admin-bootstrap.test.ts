import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { db, hashPassword, verifyPassword, validateAdminPassword } from '../src/lib/db';

function setupEnv(env: Record<string, string | undefined> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-admin-test-'));
  const prevEmail = process.env.ADMIN_EMAIL;
  const prevPassword = process.env.ADMIN_PASSWORD;

  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;
  if (env.ADMIN_EMAIL !== undefined) process.env.ADMIN_EMAIL = env.ADMIN_EMAIL;
  if (env.ADMIN_PASSWORD !== undefined) process.env.ADMIN_PASSWORD = env.ADMIN_PASSWORD;

  process.env.RESUME_DB_PATH = path.join(dir, 'test.db');
  db.close();

  return () => {
    db.close();
    delete process.env.RESUME_DB_PATH;
    if (prevEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevEmail;
    if (prevPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPassword;
    fs.rmSync(dir, { recursive: true, force: true });
  };
}

test('banco novo sem variáveis de ambiente não cria credencial padrão admin/admin', async () => {
  const cleanup = setupEnv();
  try {
    assert.equal(await db.hasAnyUsers(), false);
    assert.equal(await db.findUserByEmail('admin'), null);
  } finally {
    cleanup();
  }
});

test('bootstrap via ambiente rejeita senha fraca inclusive em chamadas repetidas', async () => {
  const cleanup = setupEnv({
    ADMIN_EMAIL: 'admin@empresa.com',
    ADMIN_PASSWORD: 'admin',
  });
  try {
    await assert.rejects(async () => db.hasAnyUsers(), /ADMIN_PASSWORD inválida/);
    // Segunda chamada não pode pular seed() silenciosamente
    await assert.rejects(async () => db.hasAnyUsers(), /ADMIN_PASSWORD inválida/);
  } finally {
    cleanup();
  }
});

test('bootstrap via ambiente cria admin forte de forma idempotente', async () => {
  const cleanup = setupEnv({
    ADMIN_EMAIL: 'Ops@Empresa.com',
    ADMIN_PASSWORD: 'Str0ng!AdminPassword#2026',
  });
  try {
    assert.equal(await db.hasAnyUsers(), true);
    const admin = await db.findUserByEmail('ops@empresa.com');
    assert.ok(admin);
    assert.equal(admin.isAdmin, true);
    assert.equal(admin.email, 'ops@empresa.com');
    assert.equal((await verifyPassword('Str0ng!AdminPassword#2026', admin.passwordHash)).valid, true);

    // Reinicializar conexão não duplica nem falha
    db.close();
    assert.equal(await db.hasAnyUsers(), true);
    assert.equal((await db.findUserByEmail('ops@empresa.com'))?.id, admin.id);
  } finally {
    cleanup();
  }
});

test('createInitialAdmin funciona mesmo se um usuário comum já existir, e bloqueia um segundo admin', async () => {
  const cleanup = setupEnv();
  try {
    await db.createUser('comum@empresa.com', await hashPassword('senha-comum'));

    const admin = await db.createInitialAdmin(
      'first-admin@empresa.com',
      await hashPassword('MyVeryStr0ng!SetupPass')
    );
    assert.equal(admin.isAdmin, true);

    await assert.rejects(
      async () =>
        db.createInitialAdmin(
          'attacker@empresa.com',
          await hashPassword('AnotherStr0ng!Pass123')
        ),
      /ADMIN_ALREADY_EXISTS/
    );
  } finally {
    cleanup();
  }
});

test('validateAdminPassword rejeita senhas curtas, longas demais, com espaços nas pontas ou sem complexidade', () => {
  assert.ok(validateAdminPassword('admin'));
  assert.ok(validateAdminPassword('apenasletraslongas'));
  assert.ok(validateAdminPassword(' Senh@Forte2026! '));
  assert.ok(validateAdminPassword('A1!'.repeat(50)));
  assert.equal(validateAdminPassword('Senh@Forte2026!'), null);
});
