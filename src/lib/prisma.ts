import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  __resumeBuilderPrisma?: PrismaClient;
};

export function getPrismaClient(): PrismaClient {
  if (!globalForPrisma.__resumeBuilderPrisma) {
    globalForPrisma.__resumeBuilderPrisma = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
  }
  return globalForPrisma.__resumeBuilderPrisma;
}

export async function disconnectPrisma(): Promise<void> {
  if (globalForPrisma.__resumeBuilderPrisma) {
    await globalForPrisma.__resumeBuilderPrisma.$disconnect();
    globalForPrisma.__resumeBuilderPrisma = undefined;
  }
}
