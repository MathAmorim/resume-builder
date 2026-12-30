import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

process.umask(0o077);

const backupArg = process.argv[2];
if (!backupArg) {
  console.error('Uso: npm run db:restore -- <caminho-do-backup.db>');
  process.exit(1);
}

const backupPath = path.resolve(backupArg);
const targetPath = path.resolve(
  process.env.RESUME_DB_PATH || path.join(process.cwd(), 'data', 'resume.db')
);

if (!fs.existsSync(backupPath)) {
  console.error(`Erro: arquivo de backup não encontrado em ${backupPath}`);
  process.exit(1);
}

const realBackup = fs.realpathSync(backupPath);
if (fs.existsSync(targetPath)) {
  const targetStat = fs.lstatSync(targetPath);
  if (targetStat.isSymbolicLink()) {
    console.error(`Erro: banco de destino não pode ser symlink (${targetPath}).`);
    process.exit(1);
  }
  if (fs.realpathSync(targetPath) === realBackup) {
    console.error('Erro: arquivo de backup e banco de destino não podem ser o mesmo arquivo.');
    process.exit(1);
  }
}

const targetDir = path.dirname(targetPath);
fs.mkdirSync(targetDir, { recursive: true, mode: 0o700 });

const tempTarget = path.join(
  targetDir,
  `.resume-restore-${process.pid}-${crypto.randomBytes(8).toString('hex')}.tmp`
);

// Verifica integridade do arquivo de backup e gera cópia consolidada autocontida via SQLite backup()
const checkConn = new Database(realBackup, { readonly: true });
try {
  const result = checkConn.pragma('integrity_check', { simple: true });
  if (result !== 'ok') {
    console.error(`Erro: backup falhou no PRAGMA integrity_check (${String(result)}).`);
    process.exit(1);
  }
  await checkConn.backup(tempTarget);
  fs.chmodSync(tempTarget, 0o600);
} catch (err) {
  if (fs.existsSync(tempTarget)) {
    fs.rmSync(tempTarget, { force: true });
  }
  throw err;
} finally {
  checkConn.close();
}

try {
  fs.renameSync(tempTarget, targetPath);
  // Remove arquivos WAL/SHM residuais após substituição atômica do arquivo principal
  for (const suffix of ['-wal', '-shm']) {
    const walFile = `${targetPath}${suffix}`;
    if (fs.existsSync(walFile)) {
      fs.rmSync(walFile, { force: true });
    }
  }
  console.log(`Banco restaurado com sucesso em ${targetPath} a partir de ${backupPath}`);
} catch (err) {
  if (fs.existsSync(tempTarget)) {
    fs.rmSync(tempTarget, { force: true });
  }
  throw err;
}
