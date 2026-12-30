'use client';

import React, { useEffect, useState } from 'react';
import { History, X, RotateCcw, GitCompare, Save, Sparkles, User } from 'lucide-react';
import type { ResumeData } from '../types/resume';
import { diffResumes, type ResumeFieldDiff } from '../lib/resume-diff';

interface VersionItem {
  id: string;
  message: string;
  source: 'manual' | 'ai' | 'restore';
  createdAt: string;
  data: ResumeData;
}

interface VersionHistoryModalProps {
  currentResume: ResumeData;
  onRestored: (restored: ResumeData) => void;
  onClose: () => void;
}

export default function VersionHistoryModal({
  currentResume,
  onRestored,
  onClose,
}: VersionHistoryModalProps) {
  const [versions, setVersions] = useState<VersionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [snapshotMessage, setSnapshotMessage] = useState('');
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);

  const reloadVersions = async () => {
    setError(null);
    try {
      const res = await fetch('/api/resume/versions');
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error || 'Falha ao carregar histórico de versões.');
      }
      const list: VersionItem[] = body.versions || [];
      setVersions(list);
      setSelectedId((prev) => prev ?? list[0]?.id ?? null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar histórico.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/resume/versions')
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) {
          throw new Error(body.error || 'Falha ao carregar histórico de versões.');
        }
        return (body.versions || []) as VersionItem[];
      })
      .then((list) => {
        if (!active) return;
        setVersions(list);
        setSelectedId((prev) => prev ?? list[0]?.id ?? null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erro ao carregar histórico.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSnapshot(true);
    setError(null);
    try {
      const res = await fetch('/api/resume/versions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: snapshotMessage.trim() || 'Snapshot manual',
          source: 'manual',
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error || 'Erro ao salvar snapshot.');
      }
      setSnapshotMessage('');
      await reloadVersions();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar snapshot.');
    } finally {
      setSavingSnapshot(false);
    }
  };

  const handleRestore = async (versionId: string) => {
    setRestoringId(versionId);
    setError(null);
    try {
      const res = await fetch(`/api/resume/versions/${encodeURIComponent(versionId)}/restore`, {
        method: 'POST',
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error || 'Erro ao restaurar versão.');
      }
      onRestored(body.resume);
      await reloadVersions();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao restaurar versão.');
    } finally {
      setRestoringId(null);
    }
  };

  const selectedVersion = versions.find((v) => v.id === selectedId) || null;
  const compareVersion = versions.find((v) => v.id === compareId) || null;

  const diffs: ResumeFieldDiff[] = selectedVersion
    ? diffResumes(
        compareVersion ? compareVersion.data : selectedVersion.data,
        compareVersion ? selectedVersion.data : currentResume
      )
    : [];

  const sourceBadge = (source: VersionItem['source']) => {
    if (source === 'ai') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-semibold">
          <Sparkles className="w-2.5 h-2.5" /> IA
        </span>
      );
    }
    if (source === 'restore') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px] font-semibold">
          <RotateCcw className="w-2.5 h-2.5" /> Restauração
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px] font-semibold">
        <User className="w-2.5 h-2.5" /> Manual
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-orange-500" />
            <h2 className="text-lg font-bold text-gray-800">Histórico de Versões</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg cursor-pointer"
            aria-label="Fechar histórico"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Save Named Snapshot Bar */}
        <form
          onSubmit={handleSaveSnapshot}
          className="px-6 py-3 bg-gray-50 border-b border-gray-200 flex flex-wrap gap-2 items-center"
        >
          <input
            type="text"
            maxLength={200}
            placeholder="Mensagem do snapshot (ex: Versão para vaga Frontend Sênior)"
            className="flex-1 min-w-[220px] px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
            value={snapshotMessage}
            onChange={(e) => setSnapshotMessage(e.target.value)}
          />
          <button
            type="submit"
            disabled={savingSnapshot}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {savingSnapshot ? 'Salvando...' : 'Criar Snapshot'}
          </button>
        </form>

        {error && (
          <div className="mx-6 mt-4 bg-red-50 border border-red-200 text-red-700 text-xs px-4 py-2.5 rounded-lg" role="alert">
            {error}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 md:grid-cols-12">
          {/* Version List */}
          <div className="md:col-span-5 border-r border-gray-200 overflow-y-auto p-4 space-y-2">
            {loading ? (
              <p className="text-sm text-gray-400 text-center py-8">Carregando versões...</p>
            ) : versions.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-8">
                Nenhuma versão salva ainda. Crie um snapshot acima ou edite seu currículo.
              </p>
            ) : (
              versions.map((v) => {
                const isSelected = v.id === selectedId;
                return (
                  <div
                    key={v.id}
                    onClick={() => setSelectedId(v.id)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-orange-400 bg-orange-50/50'
                        : 'border-gray-200 hover:border-gray-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      {sourceBadge(v.source)}
                      <span className="text-[11px] text-gray-400 font-mono">{v.createdAt}</span>
                    </div>
                    <p className="text-sm font-semibold text-gray-800 break-words">
                      {v.message || 'Sem descrição'}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={restoringId === v.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRestore(v.id);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {restoringId === v.id ? 'Restaurando...' : 'Restaurar'}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCompareId(compareId === v.id ? null : v.id);
                        }}
                        className={`inline-flex items-center gap-1 text-xs font-medium cursor-pointer ${
                          compareId === v.id
                            ? 'text-blue-700 underline'
                            : 'text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        <GitCompare className="w-3.5 h-3.5" />
                        {compareId === v.id ? 'Base selecionada' : 'Usar como base'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Diff / Inspector Panel */}
          <div className="md:col-span-7 overflow-y-auto p-5 bg-gray-50/50">
            {!selectedVersion ? (
              <p className="text-sm text-gray-400 text-center py-12">
                Selecione uma versão à esquerda para visualizar ou comparar alterações.
              </p>
            ) : (
              <div>
                <div className="mb-4">
                  <h3 className="text-sm font-bold text-gray-800">
                    {compareVersion
                      ? `Comparando "${compareVersion.message}" → "${selectedVersion.message}"`
                      : `Diferenças entre "${selectedVersion.message}" e o currículo atual`}
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Restaurar uma versão cria uma nova entrada no histórico sem apagar versões anteriores.
                  </p>
                </div>

                {diffs.length === 0 ? (
                  <div className="bg-white border border-gray-200 rounded-xl p-6 text-center text-sm text-gray-500">
                    Nenhuma diferença encontrada entre as versões comparadas.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {diffs.map((d) => (
                      <div
                        key={d.field}
                        className="bg-white border border-gray-200 rounded-xl p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-bold text-gray-800">{d.label}</span>
                          <span
                            className={`px-2 py-0.5 rounded font-semibold uppercase text-[10px] ${
                              d.status === 'added'
                                ? 'bg-emerald-100 text-emerald-700'
                                : d.status === 'removed'
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {d.status === 'added'
                              ? 'Adicionado'
                              : d.status === 'removed'
                                ? 'Removido'
                                : 'Alterado'}
                          </span>
                        </div>
                        {d.before && (
                          <div className="bg-red-50/70 text-red-800 p-2 rounded mb-1.5 whitespace-pre-wrap break-words">
                            <span className="font-bold mr-1">-</span>
                            {d.before}
                          </div>
                        )}
                        {d.after && (
                          <div className="bg-emerald-50/70 text-emerald-800 p-2 rounded whitespace-pre-wrap break-words">
                            <span className="font-bold mr-1">+</span>
                            {d.after}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
