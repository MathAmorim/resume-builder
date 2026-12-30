import { NextRequest, NextResponse } from 'next/server';
import { db, MAX_VERSION_MESSAGE_LENGTH, type VersionSource } from '../../../../lib/db';
import { getAuthenticatedUser } from '../../../../lib/session-cookies';

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    const versions = await db.listResumeVersions(user.id);
    return NextResponse.json({ versions });
  } catch (error: unknown) {
    console.error('Erro em GET /api/resume/versions:', error);
    return NextResponse.json({ error: 'Erro interno no servidor' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const rawMessage = typeof body?.message === 'string' ? body.message.trim() : '';
    if (rawMessage.length > MAX_VERSION_MESSAGE_LENGTH) {
      return NextResponse.json(
        { error: `A mensagem da versão deve ter no máximo ${MAX_VERSION_MESSAGE_LENGTH} caracteres.` },
        { status: 400 }
      );
    }

    const source: VersionSource =
      body?.source === 'ai' ? 'ai' : 'manual';

    const current = await db.getResume(user.id);
    if (!current) {
      return NextResponse.json({ error: 'Currículo não encontrado' }, { status: 404 });
    }

    const version = await db.createResumeVersion(
      user.id,
      current,
      rawMessage || 'Snapshot manual',
      source
    );

    return NextResponse.json({ version }, { status: 201 });
  } catch (error: unknown) {
    console.error('Erro em POST /api/resume/versions:', error);
    return NextResponse.json({ error: 'Erro interno no servidor' }, { status: 500 });
  }
}
