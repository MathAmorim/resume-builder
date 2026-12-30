import { getPrismaClient } from '../src/lib/prisma';
import { db } from '../src/lib/db';

const DEFAULT_TEST_DATABASE_URL =
  'postgresql://resume:resume_dev_password@localhost:5432/resume_builder?schema=public';

export async function setupTestDb(): Promise<() => Promise<void>> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('setupTestDb não pode ser executado com NODE_ENV=production.');
  }
  if (process.env.TEST_DATABASE_URL) {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  } else if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL = DEFAULT_TEST_DATABASE_URL;
  }

  const parsedUrl = new URL(process.env.DATABASE_URL);
  const allowedHosts = new Set(['localhost', '127.0.0.1', '::1']);
  if (!allowedHosts.has(parsedUrl.hostname)) {
    throw new Error(
      `setupTestDb recusou executar TRUNCATE em host não-local (${parsedUrl.hostname}).`
    );
  }

  await db.close();
  const prisma = getPrismaClient();
  await prisma.$executeRaw`TRUNCATE TABLE "resume_versions", "resumes", "sessions", "users" RESTART IDENTITY CASCADE`;

  return async () => {
    const cleanupPrisma = getPrismaClient();
    await cleanupPrisma.$executeRaw`TRUNCATE TABLE "resume_versions", "resumes", "sessions", "users" RESTART IDENTITY CASCADE`;
    await db.close();
  };
}
