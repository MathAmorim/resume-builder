'use client';

import React, { useEffect, useState } from 'react';
import { Sparkles, X, KeyRound, Trash2, Check, AlertCircle } from 'lucide-react';
import type { ResumeData } from '../types/resume';
import type { AIProviderId, AIProviderInfo, TailorProposal } from '../lib/ai-tailor';

interface AiTailorModalProps {
  currentResume: ResumeData;
  onApply: (updated: ResumeData) => void;
  onClose: () => void;
}

const SESSION_KEY_PREFIX = 'resume-builder-byok:';

function readSessionKey(provider: AIProviderId): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(`${SESSION_KEY_PREFIX}${provider}`) || '';
  } catch {
    return '';
  }
}

function writeSessionKey(provider: AIProviderId, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (value) {
      window.sessionStorage.setItem(`${SESSION_KEY_PREFIX}${provider}`, value);
    } else {
      window.sessionStorage.removeItem(`${SESSION_KEY_PREFIX}${provider}`);
    }
  } catch {
    // Ignora indisponibilidade de sessionStorage
  }
}

export default function AiTailorModal({
  currentResume,
  onApply,
  onClose,
}: AiTailorModalProps) {
  const [providers, setProviders] = useState<AIProviderInfo[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<AIProviderId>('gemini');
  const [userApiKey, setUserApiKey] = useState(() => readSessionKey('gemini'));
  const [jobDescription, setJobDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Proposta editável retornada pela IA
  const [proposal, setProposal] = useState<TailorProposal | null>(null);
  const [editedSummary, setEditedSummary] = useState('');
  const [editedSkills, setEditedSkills] = useState('');
  const [editedExperiences, setEditedExperiences] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    fetch('/api/resume/tailor')
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!active || !body?.providers) return;
        const list = body.providers as AIProviderInfo[];
        setProviders(list);
        const firstConfigured = list.find((p) => p.serverConfigured);
        if (firstConfigured) {
          setSelectedProvider(firstConfigured.id);
          setUserApiKey(readSessionKey(firstConfigured.id));
        }
      })
      .catch(() => {
        // Fallback mantém lista padrão
      });
    return () => {
      active = false;
    };
  }, []);

  const currentProviderInfo = providers.find((p) => p.id === selectedProvider);

  const handleProviderChange = (providerId: AIProviderId) => {
    setSelectedProvider(providerId);
    setUserApiKey(readSessionKey(providerId));
    setError(null);
  };

  const handleApiKeyChange = (value: string) => {
    setUserApiKey(value);
    writeSessionKey(selectedProvider, value);
  };

  const handleClearKey = () => {
    setUserApiKey('');
    writeSessionKey(selectedProvider, '');
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/resume/tailor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: selectedProvider,
          jobDescription,
          ...(userApiKey.trim() ? { apiKey: userApiKey.trim() } : {}),
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error || 'Não foi possível gerar sugestões.');
      }
      const generated = body.proposal as TailorProposal;
      setProposal(generated);
      setEditedSummary(generated.summary);
      setEditedSkills(generated.skills.join(', '));
      const expMap: Record<string, string> = {};
      for (const exp of generated.experiences) {
        expMap[exp.id] = exp.suggestedDescription;
      }
      setEditedExperiences(expMap);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao consultar a IA.');
    } finally {
      setLoading(false);
    }
  };

  const handleAccept = () => {
    if (!proposal) return;
    const skillsArray = editedSkills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const updated: ResumeData = {
      ...currentResume,
      summary: editedSummary,
      skills: skillsArray.length > 0 ? skillsArray : currentResume.skills,
      experiences: currentResume.experiences.map((exp) => ({
        ...exp,
        description: editedExperiences[exp.id] ?? exp.description,
      })),
    };
    onApply(updated);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-orange-500" />
            <h2 className="text-lg font-bold text-gray-800">Personalizar Currículo com IA</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 text-xs px-4 py-3 rounded-lg" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {!proposal ? (
            <form onSubmit={handleGenerate} className="space-y-4">
              {/* Provider selector */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Escolha o provedor de IA
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(providers.length > 0
                    ? providers
                    : [
                        { id: 'gemini' as const, label: 'Google Gemini', defaultModel: 'gemini-2.5-flash', serverConfigured: false, supportsUserKey: true as const },
                        { id: 'openai' as const, label: 'OpenAI', defaultModel: 'gpt-4o-mini', serverConfigured: false, supportsUserKey: true as const },
                        { id: 'anthropic' as const, label: 'Anthropic Claude', defaultModel: 'claude-3-5-haiku-latest', serverConfigured: false, supportsUserKey: true as const },
                      ]
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleProviderChange(p.id)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        selectedProvider === p.id
                          ? 'border-orange-500 bg-orange-50/70 ring-1 ring-orange-500'
                          : 'border-gray-200 hover:border-gray-300 bg-white'
                      }`}
                    >
                      <div className="text-sm font-bold text-gray-800">{p.label}</div>
                      <div className="text-[11px] text-gray-500 mt-0.5">{p.defaultModel}</div>
                      <div className="text-[10px] mt-1 font-semibold">
                        {p.serverConfigured ? (
                          <span className="text-emerald-600">Chave do servidor disponível</span>
                        ) : (
                          <span className="text-amber-600">Use sua própria chave (BYOK)</span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional / BYOK API Key */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-gray-600 uppercase tracking-wider flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5" />
                    Sua chave de API {currentProviderInfo?.serverConfigured ? '(opcional)' : '(obrigatória se não configurada no servidor)'}
                  </label>
                  {userApiKey && (
                    <button
                      type="button"
                      onClick={handleClearKey}
                      className="inline-flex items-center gap-1 text-[11px] text-red-600 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Limpar chave
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  autoComplete="off"
                  placeholder="Cole sua API key (fica apenas nesta aba em sessionStorage, nunca salva no servidor)"
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  value={userApiKey}
                  onChange={(e) => handleApiKeyChange(e.target.value)}
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  Sua chave é apagada automaticamente ao fechar a aba e nunca é gravada no banco de dados. Dados pessoais (foto, telefone, endereço) não são enviados à IA.
                </p>
              </div>

              {/* Job description */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">
                  Descrição da vaga
                </label>
                <textarea
                  required
                  minLength={20}
                  maxLength={10000}
                  rows={8}
                  placeholder="Cole aqui a descrição completa da vaga (requisitos, responsabilidades, tecnologias desejadas)..."
                  className="w-full px-3 py-2.5 text-sm border border-gray-200 rounded-xl bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-semibold text-gray-600 hover:text-gray-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white text-sm font-bold rounded-xl cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  {loading ? 'Analisando vaga...' : 'Gerar Proposta'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              {proposal.notes && (
                <div className="bg-orange-50 border border-orange-200 text-orange-900 text-xs p-3.5 rounded-xl">
                  <strong>Notas da IA:</strong> {proposal.notes}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">
                  Resumo profissional sugerido (editável)
                </label>
                <textarea
                  rows={4}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  value={editedSummary}
                  onChange={(e) => setEditedSummary(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">
                  Habilidades priorizadas (separadas por vírgula)
                </label>
                <input
                  type="text"
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  value={editedSkills}
                  onChange={(e) => setEditedSkills(e.target.value)}
                />
              </div>

              {proposal.experiences.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-wider">
                    Experiências (editáveis antes de aplicar)
                  </h3>
                  {proposal.experiences.map((exp) => (
                    <div key={exp.id} className="border border-gray-200 rounded-xl p-3.5 space-y-2">
                      <div className="text-sm font-bold text-gray-800">
                        {exp.role} — {exp.company}
                      </div>
                      <textarea
                        rows={3}
                        className="w-full px-3 py-2 text-xs border border-gray-200 rounded-lg text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                        value={editedExperiences[exp.id] ?? ''}
                        onChange={(e) =>
                          setEditedExperiences((prev) => ({
                            ...prev,
                            [exp.id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-between items-center pt-3 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => setProposal(null)}
                  className="text-sm font-semibold text-gray-500 hover:text-gray-700 cursor-pointer"
                >
                  Descartar e voltar
                </button>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-sm font-semibold text-gray-600 hover:text-gray-800 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleAccept}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl cursor-pointer"
                  >
                    <Check className="w-4 h-4" /> Aplicar ao currículo
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
