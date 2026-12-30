import { registerHooks } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { db, hashPassword, validateAdminPassword } = await import('../src/lib/db.ts');

const email = process.env.ADMIN_EMAIL?.trim();
const password = process.env.ADMIN_PASSWORD;

if (!email || !password) {
  console.error('Erro: defina ADMIN_EMAIL e ADMIN_PASSWORD no ambiente antes de executar.');
  process.exit(1);
}

const passwordError = validateAdminPassword(password);
if (passwordError) {
  console.error(`Erro: ${passwordError}`);
  process.exit(1);
}

try {
  // Inicializa o banco (o bootstrap via env cria o admin de forma idempotente se ainda não existir)
  const admin = await db.findUserByEmail(email);
  if (admin && admin.isAdmin) {
    console.log(`Administrador configurado com sucesso para ${email}.`);
    process.exit(0);
  }

  await db.createInitialAdmin(email, await hashPassword(password));
  console.log(`Administrador inicial criado com sucesso para ${email}.`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Falha ao criar administrador: ${message}`);
  process.exit(1);
} finally {
  await db.close();
}
