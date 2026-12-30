import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../lib/db';
import { getAuthenticatedUser } from '../../../lib/session-cookies';
import {
  MAX_RESUME_PAYLOAD_BYTES,
  validateResumeData,
} from '../../../lib/resume-validation';

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    const resume = await db.getResume(user.id);
    if (!resume) {
      return NextResponse.json({ error: 'Currículo não encontrado' }, { status: 404 });
    }

    return NextResponse.json(resume);
  } catch (error: unknown) {
    console.error('Erro em GET /api/resume:', error);
    return NextResponse.json(
      { error: 'Erro interno no servidor' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    const contentLengthHeader = req.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredLength = Number(contentLengthHeader);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_RESUME_PAYLOAD_BYTES) {
        return NextResponse.json(
          { error: 'Payload do currículo excede o limite permitido.' },
          { status: 413 }
        );
      }
    }

    const rawBody = await req.text();
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_RESUME_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Payload do currículo excede o limite permitido.' },
        { status: 413 }
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: 'JSON inválido no corpo da requisição.' },
        { status: 400 }
      );
    }

    const validation = validateResumeData(parsed);
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error, details: validation.details },
        { status: 400 }
      );
    }

    await db.updateResume(user.id, validation.data);

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error('Erro em POST /api/resume:', error);
    return NextResponse.json(
      { error: 'Erro interno no servidor' },
      { status: 500 }
    );
  }
}
