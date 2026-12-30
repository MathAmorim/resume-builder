import { NextRequest, NextResponse } from 'next/server';
import { db, hashPassword } from '../../../../lib/db';
import { createSessionCookie } from '../../../../lib/session-cookies';
import {
  validateEmail,
  validateSignupPassword,
} from '../../../../lib/auth-validation';
import { getClientIp, signupIpLimiter } from '../../../../lib/rate-limit';

export async function POST(req: NextRequest) {
  try {
    const clientIp = getClientIp(req.headers);
    const ipLimit = signupIpLimiter.check(`signup:ip:${clientIp}`);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: 'Muitas tentativas de cadastro. Tente novamente mais tarde.' },
        {
          status: 429,
          headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json().catch(() => null);
    const emailResult = validateEmail(body?.email);
    if (!emailResult.ok) {
      return NextResponse.json({ error: emailResult.error }, { status: 400 });
    }

    const passwordResult = validateSignupPassword(body?.password);
    if (!passwordResult.ok) {
      return NextResponse.json({ error: passwordResult.error }, { status: 400 });
    }

    const normalizedEmail = emailResult.value;
    const existingUser = await db.findUserByEmail(normalizedEmail);
    if (existingUser) {
      return NextResponse.json(
        { error: 'Não foi possível concluir o cadastro com os dados informados.' },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(passwordResult.value);
    const user = await db.createUser(normalizedEmail, passwordHash);

    await createSessionCookie(user.id);

    return NextResponse.json(
      {
        id: user.id,
        email: user.email,
        isAdmin: user.isAdmin,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const isDuplicate =
      (error instanceof Error && error.message === 'EMAIL_ALREADY_EXISTS') ||
      (typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE');
    if (isDuplicate) {
      return NextResponse.json(
        { error: 'Não foi possível concluir o cadastro com os dados informados.' },
        { status: 409 }
      );
    }
    console.error('Erro em POST /api/auth/signup:', error);
    return NextResponse.json(
      { error: 'Erro interno no servidor' },
      { status: 500 }
    );
  }
}
