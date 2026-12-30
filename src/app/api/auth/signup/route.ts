import { NextRequest, NextResponse } from 'next/server';
import {
  db,
  hashPassword,
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
} from '../../../../lib/db';
import { createSessionCookie } from '../../../../lib/session-cookies';

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return NextResponse.json(
        { error: 'E-mail e senha são obrigatórios' },
        { status: 400 }
      );
    }

    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json(
        {
          error: `A senha deve ter entre ${MIN_PASSWORD_LENGTH} e ${MAX_PASSWORD_LENGTH} caracteres`,
        },
        { status: 400 }
      );
    }

    const normalizedEmail = email.trim();
    const existingUser = await db.findUserByEmail(normalizedEmail);
    if (existingUser) {
      return NextResponse.json(
        { error: 'Este e-mail/usuário já está em uso' },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const user = await db.createUser(normalizedEmail, passwordHash);

    await createSessionCookie(user.id);

    return NextResponse.json({
      id: user.id,
      email: user.email,
      isAdmin: user.isAdmin,
    });
  } catch (error: unknown) {
    console.error('Erro em POST /api/auth/signup:', error);
    return NextResponse.json(
      { error: 'Erro interno no servidor' },
      { status: 500 }
    );
  }
}
