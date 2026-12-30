import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../../lib/db';
import { getAuthenticatedUser } from '../../../../lib/session-cookies';
import { RateLimiter, getClientIp } from '../../../../lib/rate-limit';
import { readBoundedText } from '../../../../lib/http-body';
import {
  AITailorError,
  listAvailableProviders,
  tailorResumeWithAI,
} from '../../../../lib/ai-tailor';
import { isAiTailoringEnabled } from '../../../../lib/features';

const MAX_TAILOR_BODY_BYTES = 32_768; // 32 KiB

const aiTailorUserLimiter = new RateLimiter({
  maxRequests: 10,
  windowMs: 60 * 60 * 1000, // 10 requests/hour per user
});

const aiTailorIpLimiter = new RateLimiter({
  maxRequests: 20,
  windowMs: 60 * 60 * 1000, // 20 requests/hour per IP (prevents multi-account rotation abuse)
});

function disabledResponse() {
  return NextResponse.json(
    { error: 'Recurso de personalização com IA está desativado neste ambiente.' },
    { status: 404 }
  );
}

export async function GET() {
  if (!isAiTailoringEnabled()) {
    return disabledResponse();
  }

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
  if (!isAiTailoringEnabled()) {
    return disabledResponse();
  }

  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    const clientIp = getClientIp(req.headers);
    const ipLimit = aiTailorIpLimiter.check(`ai:ip:${clientIp}`);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: 'Limite de personalizações com IA atingido. Tente novamente mais tarde.' },
        {
          status: 429,
          headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) },
        }
      );
    }

    const userLimit = aiTailorUserLimiter.check(`ai:user:${user.id}`);
    if (!userLimit.allowed) {
      return NextResponse.json(
        { error: 'Limite de personalizações com IA atingido. Tente novamente mais tarde.' },
        {
          status: 429,
          headers: { 'Retry-After': String(userLimit.retryAfterSeconds) },
        }
      );
    }

    const bodyRead = await readBoundedText(req, MAX_TAILOR_BODY_BYTES);
    if (!bodyRead.ok) {
      return NextResponse.json(
        { error: 'Corpo da requisição excede o limite permitido.' },
        { status: 413 }
      );
    }

    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(bodyRead.text);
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
