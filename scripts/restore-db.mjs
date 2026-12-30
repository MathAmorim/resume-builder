import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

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

// Verifica integridade do arquivo de backup antes de tocar no banco ativo
const checkConn = new Database(backupPath, { readonly: true });
try {
  const result = checkConn.pragma('integrity_check', { simple: true });
  if (result !== 'ok') {
    console.error(`Erro: backup falhou no PRAGMA integrity_check (${String(result)}).`);
    process.exit(1);
  }
} finally {
  checkConn.close();
}

fs.mkdirSync(path.dirname(targetPath), { recursive: true });

const tempTarget = `${targetPath}.restoring-${process.pid}`;
fs.copyFileSync(backupPath, tempTarget);
fs.chmodSync(tempTarget, 0o600);

// Remove arquivos WAL/SHM antigos antes de substituir o banco principal
for (const suffix of ['-wal', '-shm']) {
  const walFile = `${targetPath}${suffix}`;
  if (fs.existsSync(walFile)) {
    fs.rmSync(walFile, { force: true });
  }
}

fs.renameSync(tempTarget, targetPath);
console.log(`Banco restaurado com sucesso em ${targetPath} a partir de ${backupPath}`);
