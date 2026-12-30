import test from 'node:test';
import assert from 'node:assert/strict';
import { db, emptyResumeData, hashPassword } from '../src/lib/db';
import { DEFAULT_PHOTO } from '../src/types/resume';
import { setupTestDb } from './test-db';

test('emptyResumeData fornece estrutura inicial válida sem dados pessoais', () => {
  const empty = emptyResumeData();
  assert.equal(empty.header.photo, DEFAULT_PHOTO);
  assert.equal(empty.header.name, '');
  assert.equal(empty.template, 'classic');
  assert.equal(empty.templateLanguage, 'pt');
  assert.deepEqual(empty.education, []);
  assert.deepEqual(empty.experiences, []);
  assert.deepEqual(empty.skills, []);
});

test('persistência de currículo sobrevive à reinicialização da conexão PostgreSQL', async () => {
  const cleanup = await setupTestDb();
  try {
    const user = await db.createUser('maria@example.com', await hashPassword('SenhaSegura!2026'));

    const initial = await db.getResume(user.id);
    assert.ok(initial);
    assert.equal(initial.header.name, '');

    const updated = {
      ...initial,
      header: {
        photo: DEFAULT_PHOTO,
        name: 'Maria Oliveira',
        email: 'maria@example.com',
        currentRole: 'Engenheira de Software',
      },
      summary: 'Experiência em sistemas distribuídos e TypeScript.',
      experiences: [
        {
          id: 'exp-1',
          role: 'Tech Lead',
          company: 'Acme Corp',
          sector: 'Tecnologia',
          salaryFinal: '',
          period: '2022 - Atual',
          description: 'Liderança técnica de squads.',
        },
      ],
      skills: ['TypeScript', 'Node.js', 'PostgreSQL'],
      template: 'modern' as const,
      templateLanguage: 'en' as const,
    };

    await db.updateResume(user.id, updated);

    // Fecha e reabre o Prisma Client para garantir persistência no PostgreSQL
    await db.close();
    const reloaded = await db.getResume(user.id);
    assert.deepEqual(reloaded, updated);
  } finally {
    await cleanup();
  }
});

test('isolamento entre contas impede que alterações de um usuário afetem outro', async () => {
  const cleanup = await setupTestDb();
  try {
    const userA = await db.createUser('a@example.com', await hashPassword('SenhaForteA!2026'));
    const userB = await db.createUser('b@example.com', await hashPassword('SenhaForteB!2026'));

    const resumeA = emptyResumeData();
    resumeA.header.name = 'Usuário A';
    resumeA.skills = ['Rust'];
    await db.updateResume(userA.id, resumeA);

    const resumeB = await db.getResume(userB.id);
    assert.ok(resumeB);
    assert.equal(resumeB.header.name, '');
    assert.deepEqual(resumeB.skills, []);

    assert.equal(await db.getResume('usuario-inexistente'), null);
  } finally {
    await cleanup();
  }
});
