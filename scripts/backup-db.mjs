import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const sourcePath = path.resolve(
  process.env.RESUME_DB_PATH || path.join(process.cwd(), 'data', 'resume.db')
);

const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const destArg = process.argv[2];
const destPath = path.resolve(
  destArg || path.join(process.cwd(), 'data', 'backups', `resume-${timestamp}.db`)
);

if (!fs.existsSync(sourcePath)) {
  console.error(`Erro: banco SQLite não encontrado em ${sourcePath}`);
  process.exit(1);
}

fs.mkdirSync(path.dirname(destPath), { recursive: true });

const conn = new Database(sourcePath, { readonly: true });
try {
  // API nativa de backup online do SQLite: consistente mesmo com journal_mode=WAL ativo
  await conn.backup(destPath);
  fs.chmodSync(destPath, 0o600);
  console.log(`Backup consistente criado em ${destPath}`);
} finally {
  conn.close();
}
