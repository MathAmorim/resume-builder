import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

process.umask(0o077);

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

const realSource = fs.realpathSync(sourcePath);

if (fs.existsSync(destPath)) {
  const destStat = fs.lstatSync(destPath);
  if (destStat.isSymbolicLink()) {
    console.error(`Erro: destino de backup não pode ser symlink (${destPath}).`);
    process.exit(1);
  }
  if (fs.realpathSync(destPath) === realSource) {
    console.error('Erro: destino do backup não pode ser o mesmo arquivo do banco ativo.');
    process.exit(1);
  }
}

const destDir = path.dirname(destPath);
fs.mkdirSync(destDir, { recursive: true, mode: 0o700 });

const tempPath = path.join(
  destDir,
  `.resume-backup-${process.pid}-${crypto.randomBytes(8).toString('hex')}.tmp`
);

const conn = new Database(realSource, { readonly: true });
try {
  // API nativa de backup online do SQLite: consistente mesmo com journal_mode=WAL ativo
  await conn.backup(tempPath);
  fs.chmodSync(tempPath, 0o600);
  fs.renameSync(tempPath, destPath);
  console.log(`Backup consistente criado em ${destPath}`);
} catch (err) {
  if (fs.existsSync(tempPath)) {
    fs.rmSync(tempPath, { force: true });
  }
  throw err;
} finally {
  conn.close();
}
