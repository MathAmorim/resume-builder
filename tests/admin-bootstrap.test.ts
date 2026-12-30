import test from 'node:test';
import assert from 'node:assert/strict';
import { db, hashPassword, verifyPassword, validateAdminPassword } from '../src/lib/db';
import { setupTestDb } from './test-db';

async function setupEnv(env: Record<string, string | undefined> = {}) {
  const prevEmail = process.env.ADMIN_EMAIL;
  const prevPassword = process.env.ADMIN_PASSWORD;

  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;
  if (env.ADMIN_EMAIL !== undefined) process.env.ADMIN_EMAIL = env.ADMIN_EMAIL;
  if (env.ADMIN_PASSWORD !== undefined) process.env.ADMIN_PASSWORD = env.ADMIN_PASSWORD;

  const cleanupDb = await setupTestDb();

  return async () => {
    await cleanupDb();
    if (prevEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevEmail;
    if (prevPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPassword;
  };
}

test('banco novo sem variáveis de ambiente não cria credencial padrão admin/admin', async () => {
  const cleanup = await setupEnv();
  try {
    assert.equal(await db.hasAnyUsers(), false);
    assert.equal(await db.findUserByEmail('admin'), null);
  } finally {
    await cleanup();
  }
});

test('bootstrap via ambiente rejeita senha fraca inclusive em chamadas repetidas', async () => {
  const cleanup = await setupEnv({
    ADMIN_EMAIL: 'admin@empresa.com',
    ADMIN_PASSWORD: 'admin',
  });
  try {
    await assert.rejects(async () => db.hasAnyUsers(), /ADMIN_PASSWORD inválida/);
    // Segunda chamada não pode pular bootstrap silenciosamente
    await assert.rejects(async () => db.hasAnyUsers(), /ADMIN_PASSWORD inválida/);
  } finally {
    await cleanup();
  }
});

test('bootstrap via ambiente cria admin forte de forma idempotente', async () => {
  const cleanup = await setupEnv({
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
    await db.close();
    assert.equal(await db.hasAnyUsers(), true);
    assert.equal((await db.findUserByEmail('ops@empresa.com'))?.id, admin.id);
  } finally {
    await cleanup();
  }
});

test('createInitialAdmin funciona mesmo se um usuário comum já existir, e bloqueia um segundo admin', async () => {
  const cleanup = await setupEnv();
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
    await cleanup();
  }
});

test('validateAdminPassword rejeita senhas curtas, longas demais, com espaços nas pontas ou sem complexidade', () => {
  assert.ok(validateAdminPassword('admin'));
  assert.ok(validateAdminPassword('apenasletraslongas'));
  assert.ok(validateAdminPassword(' Senh@Forte2026! '));
  assert.ok(validateAdminPassword('A1!'.repeat(50)));
  assert.equal(validateAdminPassword('Senh@Forte2026!'), null);
});
