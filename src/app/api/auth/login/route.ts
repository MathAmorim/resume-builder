import { NextRequest, NextResponse } from 'next/server';
import {
  db,
  hashPassword,
  verifyPassword,
  verifyDummyPassword,
} from '../../../../lib/db';
import { createSessionCookie } from '../../../../lib/session-cookies';
import { validateLoginInput } from '../../../../lib/auth-validation';
import { isAiTailoringEnabled } from '../../../../lib/features';
import {
  getClientIp,
  loginIpLimiter,
  loginIpAccountLimiter,
  loginGlobalAccountLimiter,
} from '../../../../lib/rate-limit';

export async function POST(req: NextRequest) {
  try {
    const clientIp = getClientIp(req.headers);
    const ipLimit = loginIpLimiter.check(`login:ip:${clientIp}`);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: 'Muitas tentativas de login. Tente novamente mais tarde.' },
        {
          status: 429,
          headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = validateLoginInput(body?.email, body?.password);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const { email, password } = parsed.value;
    const ipAccountKey = `login:ip-acct:${clientIp}:${email}`;
    const ipAccountLimit = loginIpAccountLimiter.check(ipAccountKey);
    if (!ipAccountLimit.allowed) {
      return NextResponse.json(
        { error: 'Muitas tentativas de login. Tente novamente mais tarde.' },
        {
          status: 429,
          headers: { 'Retry-After': String(ipAccountLimit.retryAfterSeconds) },
        }
      );
    }

    const globalAccountLimit = loginGlobalAccountLimiter.check(`login:acct:${email}`);
    if (!globalAccountLimit.allowed) {
      return NextResponse.json(
        { error: 'Muitas tentativas de login. Tente novamente mais tarde.' },
        {
          status: 429,
          headers: { 'Retry-After': String(globalAccountLimit.retryAfterSeconds) },
        }
      );
    }

    const user = await db.findUserByEmail(email);
    if (!user) {
      await verifyDummyPassword(password);
      return NextResponse.json(
        { error: 'Credenciais inválidas' },
        { status: 401 }
      );
    }

    const verification = await verifyPassword(password, user.passwordHash);
    if (!verification.valid) {
      return NextResponse.json(
        { error: 'Credenciais inválidas' },
        { status: 401 }
      );
    }

    loginIpAccountLimiter.reset(ipAccountKey);

    if (verification.needsRehash) {
      await db.updateUserPasswordHash(user.id, await hashPassword(password));
    }

    await createSessionCookie(user.id);

    return NextResponse.json({
      id: user.id,
      email: user.email,
      isAdmin: user.isAdmin,
      aiTailoringEnabled: isAiTailoringEnabled(),
    });
  } catch (error: unknown) {
    console.error('Erro em POST /api/auth/login:', error);
    return NextResponse.json(
      { error: 'Erro interno no servidor' },
      { status: 500 }
    );
  }
}
