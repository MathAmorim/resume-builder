import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { db, emptyResumeData, hashPassword } from '../src/lib/db';

test('backup e restauração do SQLite preservam dados em WAL com permissão 0600', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-backup-test-'));
  const dbPath = path.join(dir, 'resume.db');
  const backupPath = path.join(dir, 'backup.db');
  process.env.RESUME_DB_PATH = dbPath;
  db.close();

  try {
    const user = await db.createUser('backup@example.com', await hashPassword('SenhaBackup!2026'));
    const resume = emptyResumeData();
    resume.header.name = 'Candidato Backup';
    await db.updateResume(user.id, resume);

    // Faz backup online enquanto a conexão WAL está aberta
    execFileSync(process.execPath, ['scripts/backup-db.mjs', backupPath], {
      cwd: process.cwd(),
      env: { ...process.env, RESUME_DB_PATH: dbPath },
    });

    assert.equal(fs.existsSync(backupPath), true);
    const mode = fs.statSync(backupPath).mode & 0o777;
    assert.equal(mode, 0o600);

    // Simula perda/sobrescrita de dados no banco ativo
    const overwritten = emptyResumeData();
    overwritten.header.name = 'Dados Perdidos';
    await db.updateResume(user.id, overwritten);
    db.close();

    // Restaura a partir do backup
    execFileSync(process.execPath, ['scripts/restore-db.mjs', backupPath], {
      cwd: process.cwd(),
      env: { ...process.env, RESUME_DB_PATH: dbPath },
    });

    const restored = await db.getResume(user.id);
    assert.equal(restored?.header.name, 'Candidato Backup');
  } finally {
    db.close();
    delete process.env.RESUME_DB_PATH;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
