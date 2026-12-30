import test from 'node:test';
import assert from 'node:assert/strict';
import { generateId } from '../src/lib/id';
import { db, emptyResumeData, hashPassword } from '../src/lib/db';
import { setupTestDb } from './test-db';

test('generateId produz IDs distintos em 200 chamadas consecutivas', () => {
  const ids = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const id = generateId('exp');
    assert.match(id, /^exp-[0-9a-f-]{36}$/);
    ids.add(id);
  }
  assert.equal(ids.size, 200);
});

test('criações simultâneas de usuários geram IDs únicos com currículos vinculados e rejeitam e-mail duplicado', async () => {
  const cleanup = await setupTestDb();
  try {
    const passwordHash = await hashPassword('SenhaTeste!123');
    const created = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        db.createUser(`user${idx}@example.com`, passwordHash)
      )
    );

    const uniqueIds = new Set(created.map((u) => u.id));
    assert.equal(uniqueIds.size, 10);

    for (const user of created) {
      assert.match(user.id, /^user-[0-9a-f-]{36}$/);
      const resume = await db.getResume(user.id);
      assert.ok(resume);
    }

    await assert.rejects(
      () => db.createUser('user0@example.com', passwordHash),
      /EMAIL_ALREADY_EXISTS/
    );
  } finally {
    await cleanup();
  }
});

test('IDs legados baseados em timestamp continuam sendo lidos e atualizados normalmente', async () => {
  const cleanup = await setupTestDb();
  try {
    const user = await db.createUser('legacy@example.com', await hashPassword('SenhaLegado!123'));
    const resume = emptyResumeData();
    resume.education.push({
      id: 'edu-1700000000000',
      institution: 'USP',
      degree: 'Ciência da Computação',
      period: '2018 - 2022',
    });
    await db.updateResume(user.id, resume);

    const loaded = await db.getResume(user.id);
    assert.equal(loaded?.education[0]?.id, 'edu-1700000000000');
  } finally {
    await cleanup();
  }
});
