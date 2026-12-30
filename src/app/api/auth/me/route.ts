import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '../../../../lib/session-cookies';
import { isAiTailoringEnabled } from '../../../../lib/features';

export async function GET() {
  try {
    const user = await getAuthenticatedUser();

    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    return NextResponse.json({
      id: user.id,
      email: user.email,
      isAdmin: user.isAdmin,
      aiTailoringEnabled: isAiTailoringEnabled(),
    });
  } catch (error: unknown) {
    console.error('Erro em GET /api/auth/me:', error);
    return NextResponse.json(
      { error: 'Erro interno no servidor' },
      { status: 500 }
    );
  }
}
