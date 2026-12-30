import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  db,
  hashPassword,
  verifyPassword,
  verifyDummyPassword,
  MAX_PASSWORD_LENGTH,
} from '../../../../lib/db';

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();

    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password ||
      password.length > MAX_PASSWORD_LENGTH
    ) {
      return NextResponse.json(
        { error: 'E-mail e senha são obrigatórios' },
        { status: 400 }
      );
    }

    const user = await db.findUserByEmail(email.trim());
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

    if (verification.needsRehash) {
      await db.updateUserPasswordHash(user.id, await hashPassword(password));
    }

    const cookieStore = await cookies();
    cookieStore.set('userId', user.id, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 60 * 60 * 24 * 7, // 1 week
      path: '/',
    });

    return NextResponse.json({
      id: user.id,
      email: user.email,
      isAdmin: user.isAdmin,
    });
  } catch (error: unknown) {
    console.error('Erro em POST /api/auth/login:', error);
    return NextResponse.json(
      { error: 'Erro interno no servidor' },
      { status: 500 }
    );
  }
}
