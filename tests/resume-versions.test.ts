import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  db,
  emptyResumeData,
  hashPassword,
  MAX_VERSIONS_PER_USER,
} from '../src/lib/db';
import { diffResumes } from '../src/lib/resume-diff';

function setupTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-versions-test-'));
  process.env.RESUME_DB_PATH = path.join(dir, 'test.db');
  db.close();
  return () => {
    db.close();
    delete process.env.RESUME_DB_PATH;
    fs.rmSync(dir, { recursive: true, force: true });
  };
}

test('cada alteração salva gera snapshot recuperável e restauração é não destrutiva', async () => {
  const cleanup = setupTempDb();
  try {
    const user = await db.createUser('hist@example.com', await hashPassword('SenhaHist!2026'));

    const v1 = emptyResumeData();
    v1.header.name = 'João v1';
    v1.skills = ['TypeScript'];
    await db.updateResume(user.id, v1, { message: 'Versão inicial', source: 'manual' });

    const v2 = { ...v1, header: { ...v1.header, name: 'João v2' }, skills: ['TypeScript', 'Node.js'] };
    await db.updateResume(user.id, v2, { message: 'Sugestão IA', source: 'ai' });

    const versionsBefore = await db.listResumeVersions(user.id);
    assert.equal(versionsBefore.length, 2);
    assert.equal(versionsBefore[0].source, 'ai');
    assert.equal(versionsBefore[1].message, 'Versão inicial');

    // Diff entre v1 e v2
    const diffs = diffResumes(versionsBefore[1].data, versionsBefore[0].data);
    assert.ok(diffs.some((d) => d.field === 'header.name' && d.status === 'changed'));
    assert.ok(diffs.some((d) => d.field === 'skills' && d.status === 'changed'));

    // Restaurar v1 cria uma 3ª entrada sem apagar v1 nem v2
    const restored = await db.restoreResumeVersion(user.id, versionsBefore[1].id);
    assert.ok(restored);
    assert.equal(restored.resume.header.name, 'João v1');
    assert.equal(restored.version.source, 'restore');

    const versionsAfter = await db.listResumeVersions(user.id);
    assert.equal(versionsAfter.length, 3);
    assert.equal((await db.getResume(user.id))?.header.name, 'João v1');
  } finally {
    cleanup();
  }
});

test('isolamento entre contas impede leitura ou restauração de versão de outro usuário (anti-IDOR)', async () => {
  const cleanup = setupTempDb();
  try {
    const alice = await db.createUser('alice-v@example.com', await hashPassword('SenhaAlice!2026'));
    const bob = await db.createUser('bob-v@example.com', await hashPassword('SenhaBob!2026'));

    const aliceResume = emptyResumeData();
    aliceResume.header.name = 'Alice Privada';
    await db.updateResume(alice.id, aliceResume, { message: 'Privado' });

    const aliceVersions = await db.listResumeVersions(alice.id);
    assert.equal(aliceVersions.length, 1);

    assert.equal(await db.getResumeVersion(bob.id, aliceVersions[0].id), null);
    assert.equal(await db.restoreResumeVersion(bob.id, aliceVersions[0].id), null);
  } finally {
    cleanup();
  }
});

test('retenção limita o histórico por usuário a MAX_VERSIONS_PER_USER', async () => {
  const cleanup = setupTempDb();
  try {
    const user = await db.createUser('cap@example.com', await hashPassword('SenhaCap!2026'));
    const base = emptyResumeData();
    for (let i = 0; i < MAX_VERSIONS_PER_USER + 10; i++) {
      await db.createResumeVersion(
        user.id,
        { ...base, summary: `Resumo ${i}` },
        `Snap ${i}`
      );
    }

    const list = await db.listResumeVersions(user.id, 100);
    assert.equal(list.length, MAX_VERSIONS_PER_USER);
    assert.equal(list[0].message, `Snap ${MAX_VERSIONS_PER_USER + 9}`);
  } finally {
    cleanup();
  }
});
