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
  isModernPasswordHash,
} from '../src/lib/db.ts';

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

test('hashPassword usa scrypt com salt único por senha e nunca armazena texto puro', () => {
  const hashA = hashPassword('MinhaSenhaSecreta!123');
  const hashB = hashPassword('MinhaSenhaSecreta!123');

  assert.equal(isModernPasswordHash(hashA), true);
  assert.equal(isModernPasswordHash(hashB), true);
  assert.notEqual(hashA, hashB);
  assert.equal(hashA.includes('MinhaSenhaSecreta!123'), false);

  assert.deepEqual(verifyPassword('MinhaSenhaSecreta!123', hashA), {
    valid: true,
    needsRehash: false,
  });
  assert.deepEqual(verifyPassword('SenhaErrada', hashA), {
    valid: false,
    needsRehash: false,
  });
});

test('verifyPassword suporta hash SHA-256 legado e sinaliza migração transparente', async () => {
  const cleanup = setupTempDb();
  try {
    const legacyHash = crypto.createHash('sha256').update('SenhaLegada99').digest('hex');
    const user = await db.createUser('legado@example.com', legacyHash);

    const checkWrong = verifyPassword('errada', user.passwordHash);
    assert.deepEqual(checkWrong, { valid: false, needsRehash: false });

    const checkRight = verifyPassword('SenhaLegada99', user.passwordHash);
    assert.deepEqual(checkRight, { valid: true, needsRehash: true });

    // Simula o rehash automático realizado no login
    const upgraded = hashPassword('SenhaLegada99');
    await db.updateUserPasswordHash(user.id, upgraded);

    const refreshed = await db.findUserByEmail('legado@example.com');
    assert.ok(refreshed);
    assert.equal(isModernPasswordHash(refreshed.passwordHash), true);
    assert.deepEqual(verifyPassword('SenhaLegada99', refreshed.passwordHash), {
      valid: true,
      needsRehash: false,
    });
  } finally {
    cleanup();
  }
});

test('verifyPassword rejeita hashes corrompidos ou incompatíveis sem lançar erro', () => {
  assert.deepEqual(verifyPassword('qualquer', ''), { valid: false, needsRehash: false });
  assert.deepEqual(verifyPassword('qualquer', 'texto-invalido'), {
    valid: false,
    needsRehash: false,
  });
  assert.deepEqual(verifyPassword('qualquer', 'scrypt$salt-sem-chave'), {
    valid: false,
    needsRehash: false,
  });
  assert.deepEqual(verifyPassword('qualquer', 'scrypt$abcd$zz'), {
    valid: false,
    needsRehash: false,
  });
});
