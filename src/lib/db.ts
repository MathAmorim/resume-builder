import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { type ResumeData, DEFAULT_PHOTO } from '../types/resume';
import { generateId } from './id';
import {
  hashPassword,
  hashPasswordSync,
  verifyPassword,
  verifyDummyPassword,
  isModernPasswordHash,
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
} from './password';

export {
  hashPassword,
  hashPasswordSync,
  verifyPassword,
  verifyDummyPassword,
  isModernPasswordHash,
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
};

// Arquivos locais de dados (ignorados pelo Git via .gitignore)
const DEFAULT_DATA_DIR = path.join(process.cwd(), 'data');
const LEGACY_JSON_FILE = path.join(process.cwd(), 'database.json');

export const MIN_ADMIN_PASSWORD_LENGTH = 12;
export const MAX_ADMIN_PASSWORD_LENGTH = 128;

const DISALLOWED_ADMIN_PASSWORDS = new Set([
  'admin',
  'administrator',
  'password',
  '123456',
  '123456789012',
  'admin1234567',
  'qwerty123456',
]);

export function validateAdminPassword(password: string): string | null {
  if (typeof password !== 'string') {
    return 'A senha do administrador é inválida.';
  }
  if (password !== password.trim()) {
    return 'A senha do administrador não deve começar nem terminar com espaços.';
  }
  if (password.length < MIN_ADMIN_PASSWORD_LENGTH) {
    return `A senha do administrador deve ter pelo menos ${MIN_ADMIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (password.length > MAX_ADMIN_PASSWORD_LENGTH) {
    return `A senha do administrador deve ter no máximo ${MAX_ADMIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (DISALLOWED_ADMIN_PASSWORDS.has(password.toLowerCase())) {
    return 'A senha do administrador não pode ser uma senha padrão ou previsível.';
  }
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumberOrSymbol = /[^a-zA-Z\s]/.test(password);
  if (!hasLetter || !hasNumberOrSymbol) {
    return 'A senha do administrador deve combinar letras e números ou símbolos.';
  }
  return null;
}

function resolveSqliteFile(): string {
  if (process.env.RESUME_DB_PATH) {
    return path.resolve(process.env.RESUME_DB_PATH);
  }
  return path.join(DEFAULT_DATA_DIR, 'resume.db');
}

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  isAdmin: boolean;
}

export type VersionSource = 'manual' | 'ai' | 'restore';

export const MAX_VERSIONS_PER_USER = 50;
export const MAX_VERSION_MESSAGE_LENGTH = 200;

export interface ResumeVersion {
  id: string;
  userId: string;
  message: string;
  source: VersionSource;
  createdAt: string;
  data: ResumeData;
}

interface ResumeVersionRow {
  id: string;
  user_id: string;
  data: string;
  message: string;
  source: string;
  created_at: string;
}

export interface ResumeRecord {
  userId: string;
  resume: ResumeData;
}

interface LegacySchema {
  users: User[];
  resumes: ResumeRecord[];
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  is_admin: number;
}

// Currículo em branco para contas novas (sem nenhum dado pessoal)
export const emptyResumeData = (): ResumeData => ({
  header: { photo: DEFAULT_PHOTO, name: '', email: '', currentRole: '' },
  personal: { age: 0, gender: '', lastUpdated: '', neighborhood: '', cityState: '', phone: '' },
  goals: { targetRoles: [], salaryMin: '', salaryDesired: '', period: '', hideSalaryOnPDF: false },
  summary: '',
  education: [],
  courses: [],
  experiences: [],
  languages: [],
  skills: [],
  template: 'classic',
  templateLanguage: 'pt',
});

const rowToUser = (row: UserRow): User => ({
  id: row.id,
  email: row.email,
  passwordHash: row.password_hash,
  isAdmin: row.is_admin === 1,
});

const rowToVersion = (row: ResumeVersionRow): ResumeVersion => ({
  id: row.id,
  userId: row.user_id,
  message: row.message,
  source:
    row.source === 'ai' || row.source === 'restore' ? row.source : 'manual',
  createdAt: row.created_at,
  data: JSON.parse(row.data) as ResumeData,
});

class SQLiteDatabase {
  private conn: Database.Database | null = null;
  private connPath: string | null = null;

  private get db(): Database.Database {
    const sqliteFile = resolveSqliteFile();
    if (this.conn && this.connPath === sqliteFile) return this.conn;

    if (this.conn) {
      this.conn.close();
      this.conn = null;
    }

    if (process.env.K_SERVICE && !process.env.RESUME_DB_PATH) {
      console.warn(
        '[AVISO DE PERSISTÊNCIA] Executando SQLite em disco local efêmero (Cloud Run) sem RESUME_DB_PATH configurado para volume persistente. Dados serão perdidos ao reiniciar ou reimplantar o serviço.'
      );
    }

    fs.mkdirSync(path.dirname(sqliteFile), { recursive: true });
    const conn = new Database(sqliteFile);
    conn.pragma('journal_mode = WAL');
    conn.pragma('foreign_keys = ON');

    conn.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        is_admin INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS resumes (
        user_id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

      CREATE TABLE IF NOT EXISTS resume_versions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        data TEXT NOT NULL,
        message TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'manual',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_resume_versions_user_created
        ON resume_versions(user_id, created_at DESC);
    `);

    try {
      this.seed(conn);
    } catch (err) {
      conn.close();
      throw err;
    }

    this.conn = conn;
    this.connPath = sqliteFile;
    return conn;
  }

  close(): void {
    if (this.conn) {
      this.conn.close();
      this.conn = null;
      this.connPath = null;
    }
  }

  // Migra dados legados e, opcionalmente, cria o primeiro admin via variáveis de ambiente
  private seed(conn: Database.Database) {
    const { count } = conn.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };

    const insertUser = conn.prepare(
      'INSERT INTO users (id, email, password_hash, is_admin) VALUES (?, ?, ?, ?)'
    );
    const insertResume = conn.prepare('INSERT INTO resumes (user_id, data) VALUES (?, ?)');

    // Migração única: importa o database.json legado, se existir localmente e o banco estiver vazio
    if (count === 0 && fs.existsSync(LEGACY_JSON_FILE)) {
      try {
        const legacy = JSON.parse(fs.readFileSync(LEGACY_JSON_FILE, 'utf-8')) as LegacySchema;
        const migrate = conn.transaction(() => {
          for (const u of legacy.users) {
            insertUser.run(u.id, u.email.trim().toLowerCase(), u.passwordHash, u.isAdmin ? 1 : 0);
          }
          for (const r of legacy.resumes) {
            const resume: ResumeData = {
              ...r.resume,
              template: r.resume.template || 'classic',
              templateLanguage: r.resume.templateLanguage || 'pt',
            };
            insertResume.run(r.userId, JSON.stringify(resume));
          }
        });
        migrate.immediate();
      } catch (err) {
        console.error('Falha ao migrar database.json para SQLite:', err);
      }
    }

    this.bootstrapAdminFromEnv(conn, insertUser, insertResume);
  }

  private bootstrapAdminFromEnv(
    conn: Database.Database,
    insertUser: Database.Statement,
    insertResume: Database.Statement
  ) {
    const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const envPassword = process.env.ADMIN_PASSWORD;

    if (!envEmail && !envPassword) {
      return;
    }

    if (!envEmail || !envPassword) {
      throw new Error(
        'Configuração incompleta: defina tanto ADMIN_EMAIL quanto ADMIN_PASSWORD para criar o administrador inicial.'
      );
    }

    const passwordError = validateAdminPassword(envPassword);
    if (passwordError) {
      throw new Error(`ADMIN_PASSWORD inválida: ${passwordError}`);
    }

    const seedAdmin = conn.transaction(() => {
      const { adminCount } = conn
        .prepare('SELECT COUNT(*) AS adminCount FROM users WHERE is_admin = 1')
        .get() as { adminCount: number };
      if (adminCount > 0) return;

      const existing = conn.prepare('SELECT id, is_admin FROM users WHERE email = ?').get(envEmail) as
        | { id: string; is_admin: number }
        | undefined;
      if (existing) {
        console.warn(
          `Aviso: ADMIN_EMAIL (${envEmail}) já está em uso por outra conta; bootstrap de administrador ignorado.`
        );
        return;
      }

      const adminId = `admin-${crypto.randomUUID()}`;
      insertUser.run(adminId, envEmail, hashPasswordSync(envPassword), 1);
      insertResume.run(adminId, JSON.stringify(emptyResumeData()));
    });
    seedAdmin.immediate();
  }

  async hasAnyUsers(): Promise<boolean> {
    const { count } = this.db.prepare('SELECT COUNT(*) AS count FROM users').get() as {
      count: number;
    };
    return count > 0;
  }

  async createInitialAdmin(email: string, passwordHash: string): Promise<User> {
    const normalizedEmail = email.trim().toLowerCase();
    const user: User = {
      id: `admin-${crypto.randomUUID()}`,
      email: normalizedEmail,
      passwordHash,
      isAdmin: true,
    };

    const create = this.db.transaction(() => {
      const { count } = this.db
        .prepare('SELECT COUNT(*) AS count FROM users WHERE is_admin = 1')
        .get() as { count: number };
      if (count > 0) {
        throw new Error('ADMIN_ALREADY_EXISTS');
      }

      this.db
        .prepare('INSERT INTO users (id, email, password_hash, is_admin) VALUES (?, ?, ?, 1)')
        .run(user.id, user.email, user.passwordHash);
      this.db
        .prepare('INSERT INTO resumes (user_id, data) VALUES (?, ?)')
        .run(user.id, JSON.stringify(emptyResumeData()));
    });

    create.immediate();
    return user;
  }

  // Users Auth API
  async findUserByEmail(email: string): Promise<User | null> {
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as UserRow | undefined;
    return row ? rowToUser(row) : null;
  }

  async findUserById(id: string): Promise<User | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
    return row ? rowToUser(row) : null;
  }

  async createUser(email: string, passwordHash: string): Promise<User> {
    const normalizedEmail = email.trim().toLowerCase();
    const user: User = {
      id: generateId('user'),
      email: normalizedEmail,
      passwordHash,
      isAdmin: false,
    };
    const create = this.db.transaction(() => {
      this.db
        .prepare('INSERT INTO users (id, email, password_hash, is_admin) VALUES (?, ?, ?, 0)')
        .run(user.id, user.email, user.passwordHash);
      this.db
        .prepare('INSERT INTO resumes (user_id, data) VALUES (?, ?)')
        .run(user.id, JSON.stringify(emptyResumeData()));
    });
    try {
      create.immediate();
    } catch (err: unknown) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE'
      ) {
        throw new Error('EMAIL_ALREADY_EXISTS');
      }
      throw err;
    }
    return user;
  }

  async updateUserPasswordHash(userId: string, passwordHash: string): Promise<void> {
    this.db
      .prepare('UPDATE users SET password_hash = ? WHERE id = ?')
      .run(passwordHash, userId);
  }

  // Sessions API
  async createSession(tokenHash: string, userId: string, expiresAt: number): Promise<void> {
    this.db
      .prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .run(tokenHash, userId, expiresAt);
  }

  async findUserBySessionTokenHash(tokenHash: string, now = Date.now()): Promise<User | null> {
    const row = this.db
      .prepare(
        `SELECT u.id, u.email, u.password_hash, u.is_admin, s.expires_at
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as (UserRow & { expires_at: number }) | undefined;

    if (!row) return null;

    if (row.expires_at <= now) {
      this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }

    return rowToUser(row);
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  async deleteSessionsByUserId(userId: string): Promise<void> {
    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  }

  async deleteExpiredSessions(now = Date.now()): Promise<void> {
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  }

  // Resume CRUD API
  async getResume(userId: string): Promise<ResumeData | null> {
    const row = this.db.prepare('SELECT data FROM resumes WHERE user_id = ?').get(userId) as
      | { data: string }
      | undefined;
    return row ? (JSON.parse(row.data) as ResumeData) : null;
  }

  async updateResume(
    userId: string,
    resume: ResumeData,
    options?: { message?: string; source?: VersionSource; skipSnapshot?: boolean }
  ): Promise<void> {
    const serialized = JSON.stringify(resume);
    const source: VersionSource =
      options?.source === 'ai' || options?.source === 'restore'
        ? options.source
        : 'manual';
    const message = (options?.message ?? '').trim().slice(0, MAX_VERSION_MESSAGE_LENGTH);

    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO resumes (user_id, data, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = CURRENT_TIMESTAMP`
        )
        .run(userId, serialized);

      if (!options?.skipSnapshot) {
        const latest = this.db
          .prepare(
            `SELECT data FROM resume_versions
             WHERE user_id = ?
             ORDER BY rowid DESC
             LIMIT 1`
          )
          .get(userId) as { data: string } | undefined;

        if (!latest || latest.data !== serialized || message.length > 0) {
          this.insertVersionRow(userId, serialized, message || 'Salvamento automático', source);
        }
      }
    });
    tx.immediate();
  }

  private insertVersionRow(
    userId: string,
    serializedData: string,
    message: string,
    source: VersionSource
  ): ResumeVersion {
    const id = generateId('ver');
    this.db
      .prepare(
        `INSERT INTO resume_versions (id, user_id, data, message, source)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(id, userId, serializedData, message, source);

    // Retenção: mantém apenas as últimas MAX_VERSIONS_PER_USER versões por usuário
    this.db
      .prepare(
        `DELETE FROM resume_versions
         WHERE user_id = ?
           AND rowid NOT IN (
             SELECT rowid FROM resume_versions
             WHERE user_id = ?
             ORDER BY rowid DESC
             LIMIT ?
           )`
      )
      .run(userId, userId, MAX_VERSIONS_PER_USER);

    const row = this.db
      .prepare('SELECT * FROM resume_versions WHERE id = ? AND user_id = ?')
      .get(id, userId) as ResumeVersionRow;
    return rowToVersion(row);
  }

  async createResumeVersion(
    userId: string,
    resume: ResumeData,
    message = '',
    source: VersionSource = 'manual'
  ): Promise<ResumeVersion> {
    const cleanMessage = message.trim().slice(0, MAX_VERSION_MESSAGE_LENGTH) || 'Snapshot salvo';
    const serialized = JSON.stringify(resume);
    const tx = this.db.transaction(() =>
      this.insertVersionRow(userId, serialized, cleanMessage, source)
    );
    return tx.immediate();
  }

  async listResumeVersions(userId: string, limit = MAX_VERSIONS_PER_USER): Promise<ResumeVersion[]> {
    const capped = Math.min(Math.max(1, limit), MAX_VERSIONS_PER_USER);
    const rows = this.db
      .prepare(
        `SELECT * FROM resume_versions
         WHERE user_id = ?
         ORDER BY rowid DESC
         LIMIT ?`
      )
      .all(userId, capped) as ResumeVersionRow[];
    return rows.map(rowToVersion);
  }

  async getResumeVersion(userId: string, versionId: string): Promise<ResumeVersion | null> {
    const row = this.db
      .prepare('SELECT * FROM resume_versions WHERE id = ? AND user_id = ?')
      .get(versionId, userId) as ResumeVersionRow | undefined;
    return row ? rowToVersion(row) : null;
  }

  async restoreResumeVersion(
    userId: string,
    versionId: string
  ): Promise<{ resume: ResumeData; version: ResumeVersion } | null> {
    const tx = this.db.transaction(() => {
      const targetRow = this.db
        .prepare('SELECT * FROM resume_versions WHERE id = ? AND user_id = ?')
        .get(versionId, userId) as ResumeVersionRow | undefined;
      if (!targetRow) return null;

      this.db
        .prepare(
          `INSERT INTO resumes (user_id, data, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = CURRENT_TIMESTAMP`
        )
        .run(userId, targetRow.data);

      const label = targetRow.message ? `Restaurado de: ${targetRow.message}` : 'Versão restaurada';
      const newVersion = this.insertVersionRow(
        userId,
        targetRow.data,
        label.slice(0, MAX_VERSION_MESSAGE_LENGTH),
        'restore'
      );

      return {
        resume: JSON.parse(targetRow.data) as ResumeData,
        version: newVersion,
      };
    });

    return tx.immediate();
  }
}

export const db = new SQLiteDatabase();
