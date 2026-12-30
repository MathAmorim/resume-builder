import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../../lib/db';
import { getAuthenticatedUser } from '../../../../lib/session-cookies';
import { RateLimiter } from '../../../../lib/rate-limit';
import {
  AITailorError,
  listAvailableProviders,
  tailorResumeWithAI,
} from '../../../../lib/ai-tailor';

const MAX_TAILOR_BODY_BYTES = 32_768; // 32 KiB

const aiTailorLimiter = new RateLimiter({
  maxRequests: 10,
  windowMs: 60 * 60 * 1000, // 10 requests/hour per user
});

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    return NextResponse.json({
      providers: listAvailableProviders(),
    });
  } catch (error: unknown) {
    console.error('Erro em GET /api/resume/tailor:', error);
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

    const limit = aiTailorLimiter.check(`ai:user:${user.id}`);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Limite de personalizações com IA atingido. Tente novamente mais tarde.' },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      );
    }

    const contentLength = Number(req.headers.get('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_TAILOR_BODY_BYTES) {
      return NextResponse.json(
        { error: 'Corpo da requisição excede o limite permitido.' },
        { status: 413 }
      );
    }

    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_TAILOR_BODY_BYTES) {
      return NextResponse.json(
        { error: 'Corpo da requisição excede o limite permitido.' },
        { status: 413 }
      );
    }

    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('invalid');
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
    }

    const resume = await db.getResume(user.id);
    if (!resume) {
      return NextResponse.json(
        { error: 'Currículo não encontrado.' },
        { status: 404 }
      );
    }

    const result = await tailorResumeWithAI({
      resume,
      jobDescription: body.jobDescription,
      provider: body.provider,
      userApiKey: body.apiKey,
    });

    return NextResponse.json(result);
  } catch (error: unknown) {
    if (error instanceof AITailorError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Erro em POST /api/resume/tailor (detalhes sanitizados)');
    return NextResponse.json(
      { error: 'Serviço de IA indisponível no momento. Nenhuma alteração foi feita.' },
      { status: 503 }
    );
  }
}
