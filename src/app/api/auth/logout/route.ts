import { NextResponse } from 'next/server';
import { destroySessionCookie } from '../../../../lib/session-cookies';

export async function POST() {
  try {
    await destroySessionCookie();
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Erro interno no servidor' },
      { status: 500 }
    );
  }
}
