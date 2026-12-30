import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyResumeData } from '../src/lib/db';
import {
  listAvailableProviders,
  tailorResumeWithAI,
  AITailorError,
} from '../src/lib/ai-tailor';

test('listAvailableProviders indica configuração do servidor sem expor chaves', () => {
  const list = listAvailableProviders({
    GEMINI_API_KEY: 'super-secret-gemini-key',
    OPENAI_API_KEY: '',
  });

  const serialized = JSON.stringify(list);
  assert.equal(serialized.includes('super-secret-gemini-key'), false);

  const gemini = list.find((p) => p.id === 'gemini');
  const openai = list.find((p) => p.id === 'openai');
  assert.equal(gemini?.serverConfigured, true);
  assert.equal(gemini?.supportsUserKey, true);
  assert.equal(openai?.serverConfigured, false);
});

test('rejeita provedor fora da allowlist (anti-SSRF), descrição curta e ausência de chave', async () => {
  const resume = emptyResumeData();

  await assert.rejects(
    () =>
      tailorResumeWithAI({
        resume,
        jobDescription: 'Vaga de Engenheiro Backend Node.js com TypeScript e SQL.',
        provider: 'http://169.254.169.254/latest',
      }),
    (err: unknown) => err instanceof AITailorError && err.code === 'INVALID_PROVIDER'
  );

  await assert.rejects(
    () =>
      tailorResumeWithAI({
        resume,
        jobDescription: 'curta',
        provider: 'gemini',
      }),
    (err: unknown) => err instanceof AITailorError && err.code === 'INVALID_INPUT'
  );

  await assert.rejects(
    () =>
      tailorResumeWithAI({
        resume,
        jobDescription: 'Vaga de Engenheiro Backend Node.js com TypeScript e SQL.',
        provider: 'openai',
        env: {},
      }),
    (err: unknown) =>
      err instanceof AITailorError &&
      err.code === 'PROVIDER_NOT_CONFIGURED' &&
      err.status === 503
  );
});

test('aceita chave BYOK, não envia PII à IA e ignora experiências inventadas pela resposta', async () => {
  const resume = emptyResumeData();
  resume.header.name = 'Carlos Silva';
  resume.header.email = 'carlos.privado@example.com';
  resume.personal.phone = '11999998888';
  resume.experiences = [
    {
      id: 'exp-real-1',
      role: 'Desenvolvedor Fullstack',
      company: 'Tech Ltda',
      sector: 'TI',
      salaryFinal: '',
      period: '2021 - 2025',
      description: 'Desenvolvimento em React e Node.js.',
    },
  ];

  let capturedBody = '';
  let capturedAuth = '';
  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    capturedBody = String(init?.body ?? '');
    const headers = init?.headers as Record<string, string>;
    capturedAuth = headers?.Authorization ?? '';
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: 'Engenheiro Fullstack focado em React e Node.js.',
                skills: ['TypeScript', 'Node.js', 'React'],
                experiences: [
                  { id: 'exp-real-1', description: 'Liderou entregas em React e Node.js.' },
                  { id: 'exp-inventada', description: 'CEO da NASA (fabricado)' },
                ],
                notes: 'Destacados termos de React e Node.js.',
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const result = await tailorResumeWithAI({
    resume,
    jobDescription: 'Buscamos pessoa desenvolvedora Fullstack com foco em React e Node.js.',
    provider: 'openai',
    userApiKey: 'sk-byok-test-key',
    env: {},
    fetchImpl: mockFetch,
  });

  assert.equal(capturedAuth, 'Bearer sk-byok-test-key');
  assert.equal(capturedBody.includes('11999998888'), false);
  assert.equal(capturedBody.includes('carlos.privado@example.com'), false);

  assert.equal(result.proposal.experiences.length, 1);
  assert.equal(result.proposal.experiences[0].id, 'exp-real-1');
  assert.equal(
    result.proposal.experiences[0].suggestedDescription,
    'Liderou entregas em React e Node.js.'
  );
  // Original não foi mutado
  assert.equal(resume.experiences[0].description, 'Desenvolvimento em React e Node.js.');
});

test('rejeita saída malformada da IA sem alterar o currículo', async () => {
  const resume = emptyResumeData();
  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'resposta não JSON' }] } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  await assert.rejects(
    () =>
      tailorResumeWithAI({
        resume,
        jobDescription: 'Vaga de Engenheiro Backend Node.js com TypeScript e SQL.',
        provider: 'gemini',
        userApiKey: 'gemini-byok-key',
        env: {},
        fetchImpl: mockFetch,
      }),
    (err: unknown) => err instanceof AITailorError && err.code === 'INVALID_RESPONSE'
  );
});
