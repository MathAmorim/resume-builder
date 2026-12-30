import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { db, emptyResumeData, hashPassword } from '../src/lib/db';
import {
  createSessionForUser,
  getSessionCookieName,
  getSessionCookieOptions,
  resolveSessionUser,
  revokeSessionToken,
} from '../src/lib/session';

function setupTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-sessions-test-'));
  process.env.RESUME_DB_PATH = path.join(dir, 'test.db');
  db.close();
  return () => {
    db.close();
    delete process.env.RESUME_DB_PATH;
    fs.rmSync(dir, { recursive: true, force: true });
  };
}

test('sessão ausente ou ID de usuário forjado é rejeitado', async () => {
  const cleanup = setupTempDb();
  try {
    assert.equal(await resolveSessionUser(undefined), null);
    assert.equal(await resolveSessionUser(''), null);
    assert.equal(await resolveSessionUser('user-admin'), null);
    assert.equal(await resolveSessionUser('token-invalido-123456789012345678901234567890'), null);
  } finally {
    cleanup();
  }
});

test('sessão válida autentica o usuário dono e isola currículos entre contas', async () => {
  const cleanup = setupTempDb();
  try {
    const alice = await db.createUser('alice@example.com', await hashPassword('senha-alice'));
    const bob = await db.createUser('bob@example.com', await hashPassword('senha-bob'));

    const aliceResume = emptyResumeData();
    aliceResume.header.name = 'Alice Silva';
    await db.updateResume(alice.id, aliceResume);

    const bobResume = emptyResumeData();
    bobResume.header.name = 'Bob Souza';
    await db.updateResume(bob.id, bobResume);

    const aliceSession = await createSessionForUser(alice.id);
    const bobSession = await createSessionForUser(bob.id);

    assert.notEqual(aliceSession.token, alice.id);
    assert.notEqual(aliceSession.token, bobSession.token);

    const resolvedAlice = await resolveSessionUser(aliceSession.token);
    assert.equal(resolvedAlice?.id, alice.id);
    const fetchedAliceResume = await db.getResume(resolvedAlice!.id);
    assert.equal(fetchedAliceResume?.header.name, 'Alice Silva');

    const resolvedBob = await resolveSessionUser(bobSession.token);
    assert.equal(resolvedBob?.id, bob.id);
    const fetchedBobResume = await db.getResume(resolvedBob!.id);
    assert.equal(fetchedBobResume?.header.name, 'Bob Souza');
  } finally {
    cleanup();
  }
});

test('sessão expirada é rejeitada e removida', async () => {
  const cleanup = setupTempDb();
  try {
    const user = await db.createUser('exp@example.com', await hashPassword('senha-exp'));
    const now = Date.now();
    const { token } = await createSessionForUser(user.id, 60, now);

    assert.equal((await resolveSessionUser(token, now + 30_000))?.id, user.id);
    assert.equal(await resolveSessionUser(token, now + 61_000), null);
    assert.equal(await resolveSessionUser(token, now + 10_000), null);
  } finally {
    cleanup();
  }
});

test('logout e revogação global invalidam sessões e impedem reutilização', async () => {
  const cleanup = setupTempDb();
  try {
    const user = await db.createUser('logout@example.com', await hashPassword('senha-logout'));
    const s1 = await createSessionForUser(user.id);
    const s2 = await createSessionForUser(user.id);

    assert.equal((await resolveSessionUser(s1.token))?.id, user.id);
    await revokeSessionToken(s1.token);
    assert.equal(await resolveSessionUser(s1.token), null);
    assert.equal((await resolveSessionUser(s2.token))?.id, user.id);

    await db.deleteSessionsByUserId(user.id);
    assert.equal(await resolveSessionUser(s2.token), null);
  } finally {
    cleanup();
  }
});

test('cookie de sessão usa __Host-, HttpOnly, SameSite=strict e Secure em produção', () => {
  assert.equal(getSessionCookieName('production'), '__Host-session_token');
  assert.equal(getSessionCookieName('development'), 'session_token');

  const prodOpts = getSessionCookieOptions(3600, 'production');
  assert.equal(prodOpts.httpOnly, true);
  assert.equal(prodOpts.secure, true);
  assert.equal(prodOpts.sameSite, 'strict');
  assert.equal(prodOpts.maxAge, 3600);
  assert.equal(prodOpts.path, '/');

  const devOpts = getSessionCookieOptions(3600, 'development');
  assert.equal(devOpts.secure, false);
});
