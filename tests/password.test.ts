import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  db,
  hashPassword,
  verifyPassword,
  verifyDummyPassword,
  isModernPasswordHash,
  MAX_PASSWORD_LENGTH,
} from '../src/lib/db';

function setupTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-password-test-'));
  process.env.RESUME_DB_PATH = path.join(dir, 'test.db');
  db.close();
  return () => {
    db.close();
    delete process.env.RESUME_DB_PATH;
    fs.rmSync(dir, { recursive: true, force: true });
  };
}

test('hashPassword usa scrypt assíncrono com parâmetros serializados e salt único', async () => {
  const hashA = await hashPassword('MinhaSenhaSecreta!123');
  const hashB = await hashPassword('MinhaSenhaSecreta!123');

  assert.equal(isModernPasswordHash(hashA), true);
  assert.match(hashA, /^scrypt\$N=32768,r=8,p=1\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
  assert.notEqual(hashA, hashB);
  assert.equal(hashA.includes('MinhaSenhaSecreta!123'), false);

  assert.deepEqual(await verifyPassword('MinhaSenhaSecreta!123', hashA), {
    valid: true,
    needsRehash: false,
  });
  assert.deepEqual(await verifyPassword('SenhaErrada', hashA), {
    valid: false,
    needsRehash: false,
  });
});

test('verifyPassword suporta hash SHA-256 legado e sinaliza migração transparente', async () => {
  const cleanup = setupTempDb();
  try {
    const legacyHash = crypto.createHash('sha256').update('SenhaLegada99').digest('hex');
    const user = await db.createUser('legado@example.com', legacyHash);

    const checkWrong = await verifyPassword('errada', user.passwordHash);
    assert.deepEqual(checkWrong, { valid: false, needsRehash: false });

    const checkRight = await verifyPassword('SenhaLegada99', user.passwordHash);
    assert.deepEqual(checkRight, { valid: true, needsRehash: true });

    const upgraded = await hashPassword('SenhaLegada99');
    await db.updateUserPasswordHash(user.id, upgraded);

    const refreshed = await db.findUserByEmail('legado@example.com');
    assert.ok(refreshed);
    assert.equal(isModernPasswordHash(refreshed.passwordHash), true);
    assert.deepEqual(await verifyPassword('SenhaLegada99', refreshed.passwordHash), {
      valid: true,
      needsRehash: false,
    });
  } finally {
    cleanup();
  }
});

test('verifyPassword sinaliza needsRehash para custo N inferior ao padrão atual', async () => {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync('SenhaAntiga123', salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  const olderHash = `scrypt$N=16384,r=8,p=1$${salt}$${key}`;

  assert.deepEqual(await verifyPassword('SenhaAntiga123', olderHash), {
    valid: true,
    needsRehash: true,
  });
});

test('rejeita senhas vazias, acima do limite e hashes malformados sem lançar erro', async () => {
  await assert.rejects(() => hashPassword(''));
  await assert.rejects(() => hashPassword('a'.repeat(MAX_PASSWORD_LENGTH + 1)));

  assert.deepEqual(await verifyPassword('a'.repeat(MAX_PASSWORD_LENGTH + 1), 'scrypt$N=32768,r=8,p=1$aa$bb'), {
    valid: false,
    needsRehash: false,
  });
  assert.deepEqual(await verifyPassword('qualquer', ''), { valid: false, needsRehash: false });
  assert.deepEqual(await verifyPassword('qualquer', 'texto-invalido'), {
    valid: false,
    needsRehash: false,
  });
  assert.deepEqual(await verifyPassword('qualquer', 'scrypt$N=32768,r=8,p=1$zzzz$zzzz'), {
    valid: false,
    needsRehash: false,
  });
  await verifyDummyPassword('qualquer');
});
