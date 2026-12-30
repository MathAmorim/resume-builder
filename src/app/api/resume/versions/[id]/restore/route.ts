import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../../../../lib/db';
import { getAuthenticatedUser } from '../../../../../../lib/session-cookies';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    const { id } = await context.params;
    if (!id || id.length > 100) {
      return NextResponse.json({ error: 'Versão inválida.' }, { status: 400 });
    }

    const restored = await db.restoreResumeVersion(user.id, id);
    if (!restored) {
      return NextResponse.json({ error: 'Versão não encontrada.' }, { status: 404 });
    }

    return NextResponse.json(restored);
  } catch (error: unknown) {
    console.error('Erro em POST /api/resume/versions/[id]/restore:', error);
    return NextResponse.json({ error: 'Erro interno no servidor' }, { status: 500 });
  }
}
