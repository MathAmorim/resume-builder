import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../lib/db';
import { getAuthenticatedUser } from '../../../lib/session-cookies';
import {
  MAX_RESUME_PAYLOAD_BYTES,
  validateResumeData,
} from '../../../lib/resume-validation';

async function readBoundedText(
  req: NextRequest,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false; status: 413 }> {
  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return { ok: false, status: 413 };
    }
  }

  if (!req.body) {
    return { ok: true, text: '' };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = Buffer.concat(chunks, totalBytes);
  return { ok: true, text: combined.toString('utf8') };
}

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

    const bodyRead = await readBoundedText(req, MAX_RESUME_PAYLOAD_BYTES);
    if (!bodyRead.ok) {
      return NextResponse.json(
        { error: 'Payload do currículo excede o limite permitido.' },
        { status: 413 }
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(bodyRead.text);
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
