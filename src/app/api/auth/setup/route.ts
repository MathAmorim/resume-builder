import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { db, hashPassword, validateAdminPassword } from '../../../../lib/db';

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET() {
  try {
    const hasUsers = await db.hasAnyUsers();
    return NextResponse.json({
      needsSetup: !hasUsers,
      requiresSetupToken: Boolean(process.env.ADMIN_SETUP_TOKEN),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erro interno no servidor';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const hasUsers = await db.hasAnyUsers();
    if (hasUsers) {
      return NextResponse.json(
        { error: 'A configuração inicial já foi concluída.' },
        { status: 403 }
      );
    }

    const { email, password, setupToken } = await req.json();

    const expectedToken = process.env.ADMIN_SETUP_TOKEN;
    if (expectedToken) {
      if (typeof setupToken !== 'string' || !timingSafeMatch(setupToken, expectedToken)) {
        return NextResponse.json(
          { error: 'Token de configuração inicial inválido.' },
          { status: 403 }
        );
      }
    }

    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      return NextResponse.json(
        { error: 'E-mail e senha são obrigatórios.' },
        { status: 400 }
      );
    }

    const passwordError = validateAdminPassword(password);
    if (passwordError) {
      return NextResponse.json({ error: passwordError }, { status: 400 });
    }

    const user = await db.createInitialAdmin(email.trim(), hashPassword(password));

    const cookieStore = await cookies();
    cookieStore.set('userId', user.id, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 60 * 60 * 24 * 7,
      path: '/',
    });

    return NextResponse.json(
      {
        id: user.id,
        email: user.email,
        isAdmin: user.isAdmin,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'ADMIN_ALREADY_EXISTS') {
      return NextResponse.json(
        { error: 'A configuração inicial já foi concluída.' },
        { status: 403 }
      );
    }
    const message = error instanceof Error ? error.message : 'Erro interno no servidor';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
