import { NextResponse } from 'next/server';
import { destroySessionCookie } from '../../../../lib/session-cookies';

export async function POST() {
  try {
    await destroySessionCookie();
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error('Erro em POST /api/auth/logout:', error);
    return NextResponse.json(
      { error: 'Erro interno no servidor' },
      { status: 500 }
    );
  }
}
