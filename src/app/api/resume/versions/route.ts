import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { db, MAX_VERSION_MESSAGE_LENGTH, type VersionSource } from '../../../../lib/db';
import { getAuthenticatedUser } from '../../../../lib/session-cookies';
import { RateLimiter } from '../../../../lib/rate-limit';
import { readBoundedText } from '../../../../lib/http-body';

const MAX_VERSION_BODY_BYTES = 4096;

const snapshotLimiter = new RateLimiter({
  maxRequests: 30,
  windowMs: 15 * 60 * 1000,
});

function summarizePhotoForList(photo: string): string {
  if (!photo || photo.startsWith('/')) return photo;
  // Substitui Base64 potencialmente grande por hash curto na listagem (o banco preserva a foto real para restore)
  const digest = crypto.createHash('sha256').update(photo).digest('hex').slice(0, 12);
  return `[photo:${digest}]`;
}

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    const rawVersions = await db.listResumeVersions(user.id);
    const versions = rawVersions.map((v) => ({
      ...v,
      data: {
        ...v.data,
        header: {
          ...v.data.header,
          photo: summarizePhotoForList(v.data.header.photo),
        },
      },
    }));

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

    const limit = snapshotLimiter.check(`versions:user:${user.id}`);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Muitos snapshots criados em pouco tempo. Tente novamente mais tarde.' },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      );
    }

    const bodyRead = await readBoundedText(req, MAX_VERSION_BODY_BYTES);
    if (!bodyRead.ok) {
      return NextResponse.json(
        { error: 'Corpo da requisição excede o limite permitido.' },
        { status: 413 }
      );
    }

    let body: Record<string, unknown> = {};
    if (bodyRead.text.trim()) {
      try {
        const parsed = JSON.parse(bodyRead.text);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          body = parsed as Record<string, unknown>;
        }
      } catch {
        return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
      }
    }

    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (rawMessage.length > MAX_VERSION_MESSAGE_LENGTH) {
      return NextResponse.json(
        { error: `A mensagem da versão deve ter no máximo ${MAX_VERSION_MESSAGE_LENGTH} caracteres.` },
        { status: 400 }
      );
    }

    const source: VersionSource = body.source === 'ai' ? 'ai' : 'manual';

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

    return NextResponse.json(
      {
        version: {
          ...version,
          data: {
            ...version.data,
            header: {
              ...version.data.header,
              photo: summarizePhotoForList(version.data.header.photo),
            },
          },
        },
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    console.error('Erro em POST /api/resume/versions:', error);
    return NextResponse.json({ error: 'Erro interno no servidor' }, { status: 500 });
  }
}
