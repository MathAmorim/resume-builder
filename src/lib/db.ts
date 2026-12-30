import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { type ResumeData, DEFAULT_PHOTO } from '../types/resume';
import { generateId } from './id';
import { getPrismaClient, disconnectPrisma } from './prisma';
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

// Lock lógico determinístico para serializar bootstrap de administrador em múltiplas instâncias
const ADMIN_BOOTSTRAP_LOCK_KEY = 918273645;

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

export interface ResumeRecord {
  userId: string;
  resume: ResumeData;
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

function toInputJson(data: ResumeData): Prisma.InputJsonValue {
  return data as unknown as Prisma.InputJsonValue;
}

function fromJson(value: Prisma.JsonValue): ResumeData {
  return value as unknown as ResumeData;
}

function normalizeSource(source: string): VersionSource {
  if (source === 'ai' || source === 'restore') return source;
  return 'manual';
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
  );
}

class PostgresDatabase {
  private bootstrapped = false;
  private bootstrapPromise: Promise<void> | null = null;

  private async ensureInitialized() {
    const prisma = getPrismaClient();
    if (!this.bootstrapped) {
      if (!this.bootstrapPromise) {
        this.bootstrapPromise = this.bootstrapAdminFromEnv(prisma)
          .then(() => {
            this.bootstrapped = true;
          })
          .catch((err) => {
            this.bootstrapPromise = null;
            throw err;
          });
      }
      await this.bootstrapPromise;
    }
    return prisma;
  }

  async close(): Promise<void> {
    this.bootstrapped = false;
    this.bootstrapPromise = null;
    await disconnectPrisma();
  }

  private async bootstrapAdminFromEnv(prisma: ReturnType<typeof getPrismaClient>): Promise<void> {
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

    const passwordHash = await hashPassword(envPassword);

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADMIN_BOOTSTRAP_LOCK_KEY})`;

      const adminCount = await tx.user.count({ where: { isAdmin: true } });
      if (adminCount > 0) return;

      const existing = await tx.user.findUnique({
        where: { email: envEmail },
        select: { id: true, isAdmin: true },
      });
      if (existing) {
        console.warn(
          `Aviso: ADMIN_EMAIL (${envEmail}) já está em uso por outra conta; bootstrap de administrador ignorado.`
        );
        return;
      }

      const adminId = `admin-${crypto.randomUUID()}`;
      await tx.user.create({
        data: {
          id: adminId,
          email: envEmail,
          passwordHash,
          isAdmin: true,
          resumes: {
            create: {
              id: generateId('res'),
              data: toInputJson(emptyResumeData()),
            },
          },
        },
      });
    });
  }

  async hasAnyUsers(): Promise<boolean> {
    const prisma = await this.ensureInitialized();
    const count = await prisma.user.count();
    return count > 0;
  }

  async createInitialAdmin(email: string, passwordHash: string): Promise<User> {
    const prisma = await this.ensureInitialized();
    const normalizedEmail = email.trim().toLowerCase();
    const adminId = `admin-${crypto.randomUUID()}`;

    const created = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADMIN_BOOTSTRAP_LOCK_KEY})`;

      const count = await tx.user.count({ where: { isAdmin: true } });
      if (count > 0) {
        throw new Error('ADMIN_ALREADY_EXISTS');
      }

      return tx.user.create({
        data: {
          id: adminId,
          email: normalizedEmail,
          passwordHash,
          isAdmin: true,
          resumes: {
            create: {
              id: generateId('res'),
              data: toInputJson(emptyResumeData()),
            },
          },
        },
      });
    });

    return {
      id: created.id,
      email: created.email,
      passwordHash: created.passwordHash,
      isAdmin: created.isAdmin,
    };
  }

  // Users Auth API
  async findUserByEmail(email: string): Promise<User | null> {
    const prisma = await this.ensureInitialized();
    const row = await prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      passwordHash: row.passwordHash,
      isAdmin: row.isAdmin,
    };
  }

  async findUserById(id: string): Promise<User | null> {
    const prisma = await this.ensureInitialized();
    const row = await prisma.user.findUnique({ where: { id } });
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      passwordHash: row.passwordHash,
      isAdmin: row.isAdmin,
    };
  }

  async createUser(email: string, passwordHash: string): Promise<User> {
    const prisma = await this.ensureInitialized();
    const normalizedEmail = email.trim().toLowerCase();
    const userId = generateId('user');

    try {
      const created = await prisma.user.create({
        data: {
          id: userId,
          email: normalizedEmail,
          passwordHash,
          isAdmin: false,
          resumes: {
            create: {
              id: generateId('res'),
              data: toInputJson(emptyResumeData()),
            },
          },
        },
      });
      return {
        id: created.id,
        email: created.email,
        passwordHash: created.passwordHash,
        isAdmin: created.isAdmin,
      };
    } catch (err: unknown) {
      if (isUniqueConstraintError(err)) {
        throw new Error('EMAIL_ALREADY_EXISTS');
      }
      throw err;
    }
  }

  async updateUserPasswordHash(userId: string, passwordHash: string): Promise<void> {
    const prisma = await this.ensureInitialized();
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
  }

  // Sessions API
  async createSession(tokenHash: string, userId: string, expiresAt: number): Promise<void> {
    const prisma = await this.ensureInitialized();
    await prisma.session.create({
      data: {
        tokenHash,
        userId,
        expiresAt: new Date(expiresAt),
      },
    });
  }

  async findUserBySessionTokenHash(tokenHash: string, now = Date.now()): Promise<User | null> {
    const prisma = await this.ensureInitialized();
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!session) return null;

    if (session.expiresAt.getTime() <= now) {
      await prisma.session.deleteMany({ where: { tokenHash } });
      return null;
    }

    return {
      id: session.user.id,
      email: session.user.email,
      passwordHash: session.user.passwordHash,
      isAdmin: session.user.isAdmin,
    };
  }

  async deleteSession(tokenHash: string): Promise<void> {
    const prisma = await this.ensureInitialized();
    await prisma.session.deleteMany({ where: { tokenHash } });
  }

  async deleteSessionsByUserId(userId: string): Promise<void> {
    const prisma = await this.ensureInitialized();
    await prisma.session.deleteMany({ where: { userId } });
  }

  async deleteExpiredSessions(now = Date.now()): Promise<void> {
    const prisma = await this.ensureInitialized();
    await prisma.session.deleteMany({
      where: { expiresAt: { lte: new Date(now) } },
    });
  }

  // Resume CRUD API
  async getResume(userId: string): Promise<ResumeData | null> {
    const prisma = await this.ensureInitialized();
    const row = await prisma.resume.findFirst({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'asc' }],
      select: { data: true },
    });
    return row ? fromJson(row.data) : null;
  }

  async updateResume(
    userId: string,
    resume: ResumeData,
    options?: { message?: string; source?: VersionSource; skipSnapshot?: boolean }
  ): Promise<void> {
    const prisma = await this.ensureInitialized();
    const source = normalizeSource(options?.source ?? 'manual');
    const message = (options?.message ?? '').trim().slice(0, MAX_VERSION_MESSAGE_LENGTH);
    const serialized = JSON.stringify(resume);

    await prisma.$transaction(async (tx) => {
      let primary = await tx.resume.findFirst({
        where: { userId },
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'asc' }],
        select: { id: true },
      });

      if (!primary) {
        primary = await tx.resume.create({
          data: {
            id: generateId('res'),
            userId,
            data: toInputJson(resume),
          },
          select: { id: true },
        });
      } else {
        await tx.resume.updateMany({
          where: { id: primary.id, userId },
          data: { data: toInputJson(resume) },
        });
      }

      if (!options?.skipSnapshot) {
        const latest = await tx.resumeVersion.findFirst({
          where: { resumeId: primary.id, userId },
          orderBy: { seq: 'desc' },
          select: { data: true },
        });

        const latestSerialized = latest ? JSON.stringify(latest.data) : null;
        if (!latest || latestSerialized !== serialized || message.length > 0) {
          await this.insertVersionInTx(
            tx,
            primary.id,
            userId,
            resume,
            message || 'Salvamento automático',
            source
          );
        }
      }
    });
  }

  private async insertVersionInTx(
    tx: Prisma.TransactionClient,
    resumeId: string,
    userId: string,
    resume: ResumeData,
    message: string,
    source: VersionSource
  ): Promise<ResumeVersion> {
    const created = await tx.resumeVersion.create({
      data: {
        id: generateId('ver'),
        resumeId,
        userId,
        data: toInputJson(resume),
        message,
        source,
      },
    });

    // Retenção: mantém apenas as últimas MAX_VERSIONS_PER_USER versões por usuário/currículo
    const keepRows = await tx.resumeVersion.findMany({
      where: { resumeId, userId },
      orderBy: { seq: 'desc' },
      take: MAX_VERSIONS_PER_USER,
      select: { seq: true },
    });

    if (keepRows.length === MAX_VERSIONS_PER_USER) {
      const minSeqToKeep = keepRows[keepRows.length - 1].seq;
      await tx.resumeVersion.deleteMany({
        where: {
          resumeId,
          userId,
          seq: { lt: minSeqToKeep },
        },
      });
    }

    return {
      id: created.id,
      userId: created.userId,
      message: created.message,
      source: normalizeSource(created.source),
      createdAt: created.createdAt.toISOString(),
      data: fromJson(created.data),
    };
  }

  async createResumeVersion(
    userId: string,
    resume: ResumeData,
    message = '',
    source: VersionSource = 'manual'
  ): Promise<ResumeVersion> {
    const prisma = await this.ensureInitialized();
    const cleanMessage = message.trim().slice(0, MAX_VERSION_MESSAGE_LENGTH) || 'Snapshot salvo';

    return prisma.$transaction(async (tx) => {
      let primary = await tx.resume.findFirst({
        where: { userId },
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'asc' }],
        select: { id: true },
      });

      if (!primary) {
        primary = await tx.resume.create({
          data: {
            id: generateId('res'),
            userId,
            data: toInputJson(resume),
          },
          select: { id: true },
        });
      }

      return this.insertVersionInTx(tx, primary.id, userId, resume, cleanMessage, source);
    });
  }

  async listResumeVersions(userId: string, limit = MAX_VERSIONS_PER_USER): Promise<ResumeVersion[]> {
    const prisma = await this.ensureInitialized();
    const safeLimit = Number.isFinite(limit) ? Math.trunc(limit) : MAX_VERSIONS_PER_USER;
    const capped = Math.min(Math.max(1, safeLimit), MAX_VERSIONS_PER_USER);
    const rows = await prisma.resumeVersion.findMany({
      where: { userId },
      orderBy: { seq: 'desc' },
      take: capped,
    });
    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      message: row.message,
      source: normalizeSource(row.source),
      createdAt: row.createdAt.toISOString(),
      data: fromJson(row.data),
    }));
  }

  async getResumeVersion(userId: string, versionId: string): Promise<ResumeVersion | null> {
    const prisma = await this.ensureInitialized();
    const row = await prisma.resumeVersion.findFirst({
      where: { id: versionId, userId },
    });
    if (!row) return null;
    return {
      id: row.id,
      userId: row.userId,
      message: row.message,
      source: normalizeSource(row.source),
      createdAt: row.createdAt.toISOString(),
      data: fromJson(row.data),
    };
  }

  async restoreResumeVersion(
    userId: string,
    versionId: string
  ): Promise<{ resume: ResumeData; version: ResumeVersion } | null> {
    const prisma = await this.ensureInitialized();

    return prisma.$transaction(async (tx) => {
      const targetRow = await tx.resumeVersion.findFirst({
        where: { id: versionId, userId },
      });
      if (!targetRow) return null;

      const resumeData = fromJson(targetRow.data);

      const updated = await tx.resume.updateMany({
        where: { id: targetRow.resumeId, userId },
        data: { data: toInputJson(resumeData) },
      });
      if (updated.count !== 1) return null;

      const label = targetRow.message ? `Restaurado de: ${targetRow.message}` : 'Versão restaurada';
      const newVersion = await this.insertVersionInTx(
        tx,
        targetRow.resumeId,
        userId,
        resumeData,
        label.slice(0, MAX_VERSION_MESSAGE_LENGTH),
        'restore'
      );

      return {
        resume: resumeData,
        version: newVersion,
      };
    });
  }
}

export const db = new PostgresDatabase();
