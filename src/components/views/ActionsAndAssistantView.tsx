import React, { useCallback, useEffect, useState } from 'react';
import { Send, RefreshCw, ShieldAlert, CheckCircle2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { Language } from '../../i18n/translations';
import type { TaskStatus, UserRole } from '../../engine/types';

interface ActionPlanRow {
  id: string;
  title_fr: string;
  title_en: string;
  title_ar: string;
  description: string;
  status: TaskStatus;
  priority: string;
  owner_name: string;
  due_date: string;
  target_indicator_code: string | null;
  baseline_value: number | null;
  target_value: number | null;
  unit: string | null;
  evidence_required: string;
  evidence_provided: number;
  latest_assessment: string;
  assessment_note: string;
}

export const ActionsView: React.FC<{
  selectedCompanyId: string;
  userRole: UserRole;
  lang: Language;
}> = ({ selectedCompanyId, userRole, lang }) => {
  const [actions, setActions] = useState<ActionPlanRow[]>([]);
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState('Direction Financière');
  const [dueDate, setDueDate] = useState('2026-12-31');
  const [targetCode, setTargetCode] = useState('OPEX_RATIO_PCT');
  const [baselineVal, setBaselineVal] = useState('18.4');
  const [targetVal, setTargetVal] = useState('16.0');
  const [feedback, setFeedback] = useState<string | null>(null);

  const isReadOnly = userRole === 'CLIENT_VIEWER' || userRole === 'AUDITOR';

  const load = useCallback(async () => {
    if (!selectedCompanyId) return;
    const res = await apiFetch<{ actions: ActionPlanRow[] }>(`/action-plans/${selectedCompanyId}`);
    setActions(res.actions);
  }, [selectedCompanyId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await apiFetch(`/action-plans/${selectedCompanyId}`, {
      method: 'POST',
      body: JSON.stringify({
        titleFr: title.trim(),
        titleEn: title.trim(),
        titleAr: title.trim(),
        ownerName: owner.trim(),
        dueDate,
        targetIndicatorCode: targetCode || null,
        baselineValue: baselineVal ? Number(baselineVal) : null,
        targetValue: targetVal ? Number(targetVal) : null,
        unit: '%',
      }),
    });
    setTitle('');
    setFeedback('Plan d’action enregistré et relié au moteur de suivi.');
    await load();
  };

  const handleEvaluate = async (id: string) => {
    const res = await apiFetch<{ evaluation: { assessment: string; explanationFr: string } }>(
      `/action-plans/${id}/evaluate`,
      { method: 'POST', body: JSON.stringify({}) }
    );
    setFeedback(`Évaluation Monitoring Engine : [${res.evaluation.assessment}] ${res.evaluation.explanationFr}`);
    await load();
  };

  const handleStatusChange = async (id: string, status: TaskStatus) => {
    await apiFetch(`/action-plans/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E5E5] pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[#000000]">Plans d’Action & Moteur de Monitoring</h1>
        <p className="mt-1 text-xs text-[#525252]">
          Mesure automatique de l’efficacité sur les périodes suivantes : ACHIEVED · PARTIALLY_ACHIEVED · NOT_ACHIEVED · NOT_EVIDENCED
        </p>
      </div>

      {feedback && (
        <div role="status" className="border border-[#E5E5E5] bg-[#F7F7F7] px-4 py-2.5 text-xs text-[#000000]">
          {feedback}
        </div>
      )}

      {!isReadOnly && (
        <form onSubmit={handleCreate} className="border border-[#E5E5E5] bg-[#F7F7F7] p-4 grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div className="md:col-span-2">
            <label htmlFor="act-title" className="block text-[11px] font-medium text-[#171717] mb-1">
              Action mesurable
            </label>
            <input
              id="act-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Réduire les charges opérationnelles de 2 pts"
              className="w-full border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs"
              required
            />
          </div>
          <div>
            <label htmlFor="act-ind" className="block text-[11px] font-medium text-[#171717] mb-1">
              Indicateur cible
            </label>
            <select
              id="act-ind"
              value={targetCode}
              onChange={(e) => setTargetCode(e.target.value)}
              className="w-full border border-[#E5E5E5] bg-white px-2 py-1.5 text-xs font-mono"
            >
              <option value="OPEX_RATIO_PCT">OPEX_RATIO_PCT</option>
              <option value="BFR_DAYS">BFR_DAYS</option>
              <option value="NET_DEBT_TO_EBITDA">NET_DEBT_TO_EBITDA</option>
              <option value="EBITDA_MARGIN_PCT">EBITDA_MARGIN_PCT</option>
            </select>
          </div>
          <div>
            <label htmlFor="act-base" className="block text-[11px] font-medium text-[#171717] mb-1">
              Base / Cible
            </label>
            <div className="flex gap-1">
              <input
                id="act-base"
                type="number"
                step="0.1"
                value={baselineVal}
                onChange={(e) => setBaselineVal(e.target.value)}
                className="w-1/2 border border-[#E5E5E5] bg-white px-2 py-1.5 text-xs font-mono"
              />
              <input
                type="number"
                step="0.1"
                aria-label="Valeur cible"
                value={targetVal}
                onChange={(e) => setTargetVal(e.target.value)}
                className="w-1/2 border border-[#E5E5E5] bg-white px-2 py-1.5 text-xs font-mono"
              />
            </div>
          </div>
          <div>
            <label htmlFor="act-due" className="block text-[11px] font-medium text-[#171717] mb-1">
              Échéance
            </label>
            <input
              id="act-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full border border-[#E5E5E5] bg-white px-2 py-1.5 text-xs font-mono"
            />
          </div>
          <div>
            <button
              type="submit"
              className="w-full bg-[#000000] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#171717]"
            >
              Ajouter action
            </button>
          </div>
        </form>
      )}

      <div className="border border-[#E5E5E5] bg-white divide-y divide-[#E5E5E5]">
        {actions.length === 0 ? (
          <div className="p-6 text-xs text-[#737373]">Aucun plan d’action enregistré pour cette société.</div>
        ) : (
          actions.map((a) => (
            <div key={a.id} className="p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-mono text-[#525252]">
                    {a.priority} · Statut : <span className="text-[#000000] font-semibold">{a.status}</span> · Évaluation :{' '}
                    <span className="text-[#000000] font-semibold">{a.latest_assessment}</span>
                  </div>
                  <h2 className="text-sm font-semibold text-[#000000] mt-0.5">
                    {lang === 'en' ? a.title_en : lang === 'ar' ? a.title_ar : a.title_fr}
                  </h2>
                  <div className="text-xs text-[#525252] mt-0.5">
                    Responsable : {a.owner_name} · Échéance : <span className="font-mono">{a.due_date}</span>
                    {a.target_indicator_code && (
                      <>
                        {' '}
                        · Cible <span className="font-mono">{a.target_indicator_code}</span> : base {a.baseline_value} → cible{' '}
                        {a.target_value} {a.unit}
                      </>
                    )}
                  </div>
                </div>

                {!isReadOnly && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Statut de ${a.title_fr}`}
                      value={a.status}
                      onChange={(e) => handleStatusChange(a.id, e.target.value as TaskStatus)}
                      className="border border-[#E5E5E5] bg-white px-2 py-1 text-xs font-mono"
                    >
                      <option value="PROPOSED">PROPOSED</option>
                      <option value="APPROVED">APPROVED</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="COMPLETED">COMPLETED</option>
                      <option value="PARTIALLY_COMPLETED">PARTIALLY_COMPLETED</option>
                      <option value="OVERDUE">OVERDUE</option>
                      <option value="BLOCKED">BLOCKED</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => handleEvaluate(a.id)}
                      className="inline-flex items-center gap-1 border border-[#000000] bg-white px-3 py-1 text-xs font-medium text-[#000000] hover:bg-[#F7F7F7]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Vérifier résultat
                    </button>
                  </div>
                )}
              </div>

              <div className="text-xs text-[#171717] bg-[#F7F7F7] border border-[#E5E5E5] px-3 py-2 flex items-center gap-2">
                {a.latest_assessment === 'ACHIEVED' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                )}
                <span>{a.assessment_note}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

interface ChatMsg {
  id: string;
  role: string;
  content: string;
  citations_json: string;
  model_used: string;
  created_at: string;
}

function getContextLabel(contextTab: string, lang: Language): string {
  const labels: Record<string, { fr: string; en: string; ar: string }> = {
    overview: { fr: 'Vue d’ensemble', en: 'Overview', ar: 'نظرة عامة' },
    dossiers: { fr: 'Dossiers & PDF', en: 'Dossiers & PDF', ar: 'الملفات والوثائق' },
    analysis: { fr: 'Analyse Financière', en: 'Financial Analysis', ar: 'التحليل المالي' },
    indicators: { fr: 'Indicateurs & Formules', en: 'Indicators & Formulas', ar: 'المؤشرات والمعادلات' },
    scenarios: { fr: 'Moteur de Scénarios', en: 'Scenario Engine', ar: 'محرك السيناريوهات' },
    bonds: { fr: 'Financement Obligataire', en: 'Bond Financing', ar: 'التمويل بالسندات' },
    actions: { fr: 'Plans d’Action', en: 'Action Plans', ar: 'خطط العمل' },
    reports: { fr: 'Rapports & Exports', en: 'Reports & Exports', ar: 'التقارير والتصدير' },
  };
  const entry = labels[contextTab] ?? { fr: 'Analyse Financière', en: 'Workspace', ar: 'مساحة العمل' };
  return lang === 'en' ? entry.en : lang === 'ar' ? entry.ar : entry.fr;
}

function getContextQuickPrompts(contextTab: string, lang: Language): string[] {
  if (lang === 'en') {
    switch (contextTab) {
      case 'dossiers':
        return [
          'Which extracted financial lines need verification or have low confidence?',
          'Summarize key figures extracted across uploaded documents.',
          'Which required inputs are still missing for full diagnosis?',
        ];
      case 'scenarios':
        return [
          'Which stress scenarios have the highest impact on EBITDA and net debt?',
          'Compare top adverse scenarios against the approved baseline.',
          'What mitigation actions are recommended for severe stress cases?',
        ];
      case 'bonds':
        return [
          'Evaluate bond debt capacity and DSCR under current EBITDA.',
          'How do coupon rate and maturity affect annual debt service?',
          'Are there debt covenant pressure points to monitor?',
        ];
      case 'actions':
        return [
          'Which action plans are overdue, blocked, or not yet achieved?',
          'Summarize measurable KPI improvements across active action plans.',
          'Which action targets should be prioritized next quarter?',
        ];
      default:
        return [
          'Why is this company’s financial position weaker or stronger than last year?',
          'Explain EBITDA margin, net debt, and working capital dynamics.',
          'Summarize top stress scenarios and key risks.',
        ];
    }
  }
  if (lang === 'ar') {
    return [
      'ما الذي تغير في الوضع المالي لهذه الشركة مقارنة بالعام الماضي؟',
      'لخص أهم سيناريوهات الضغط والمخاطر الرئيسية على السيولة والديون.',
      'ما هي خطط العمل المتأخرة أو التي لم تحقق أهدافها بعد؟',
    ];
  }
  switch (contextTab) {
    case 'dossiers':
      return [
        'Quelles lignes extraites des documents nécessitent une vérification ou correction ?',
        'Résume les chiffres clés extraits sur les périodes disponibles.',
        'Quelles données obligatoires manquent encore pour un diagnostic complet ?',
      ];
    case 'scenarios':
      return [
        'Quels scénarios de stress dégradent le plus l’EBITDA et la dette nette ?',
        'Compare les principaux scénarios défavorables à la base approuvée.',
        'Quelles mesures d’atténuation sont prioritaires sur les scénarios sévères ?',
      ];
    case 'bonds':
      return [
        'Quelle est la capacité d’endettement obligataire et le DSCR au regard de l’EBITDA ?',
        'Comment le taux de coupon et la maturité impactent-ils le service de la dette ?',
        'Existe-t-il des tensions sur les covenants ou le levier Dette Nette / EBITDA ?',
      ];
    case 'actions':
      return [
        'Quels plans d’action sont en retard, bloqués ou non atteints ?',
        'Résume la progression des indicateurs cibles sur les plans suivis.',
        'Quelles actions correctives doivent être priorisées au prochain trimestre ?',
      ];
    default:
      return [
        'Pourquoi la situation financière de cette société évolue-t-elle par rapport à l’an dernier ?',
        'Analyse l’évolution de la marge EBITDA, de la dette nette et du BFR.',
        'Résume les scénarios de stress prioritaires et les risques clés.',
      ];
  }
}

export const AssistantView: React.FC<{
  selectedCompanyId: string;
  companyName: string;
  lang: Language;
  localOnlyMode: boolean;
}> = ({ selectedCompanyId, companyName, lang, localOnlyMode }) => {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [cloudOptIn, setCloudOptIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!selectedCompanyId) return;
    const res = await apiFetch<{ messages: ChatMsg[] }>(`/assistant/${selectedCompanyId}/history`);
    setMessages(res.messages);
  }, [selectedCompanyId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    const q = input.trim();
    setInput('');
    setSending(true);
    setError(null);
    try {
      await apiFetch(`/assistant/${selectedCompanyId}/chat`, {
        method: 'POST',
        body: JSON.stringify({
          question: q,
          language: lang,
          allowCloudOptIn: !localOnlyMode && cloudOptIn,
        }),
      });
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la requête assistant.');
    } finally {
      setSending(false);
    }
  };

  const quickPrompts = getContextQuickPrompts('overview', lang);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E5E5] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#000000]">Assistant IA Financier (Cloisonné)</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Périmètre strict : {companyName} · Réponses sourcées sur les données approuvées · Zéro invention numérique
          </p>
        </div>

        {!localOnlyMode && (
          <label className="flex items-center gap-2 border border-[#E5E5E5] bg-[#F7F7F7] px-3 py-1.5 text-xs text-[#171717] cursor-pointer">
            <input
              type="checkbox"
              checked={cloudOptIn}
              onChange={(e) => setCloudOptIn(e.target.checked)}
              className="accent-[#000000]"
            />
            <span>Autoriser l’envoi du contexte synthétique vers le modèle Cloud opt-in</span>
          </label>
        )}
      </div>

      {error && (
        <div role="alert" className="border border-[#000000] bg-[#F7F7F7] px-3.5 py-2 text-xs text-[#000000]">
          {error}
        </div>
      )}

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {quickPrompts.map((p, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => setInput(p)}
            className="border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#171717] hover:bg-[#F7F7F7] text-start"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Messages Container */}
      <div className="border border-[#E5E5E5] bg-white min-h-[360px] max-h-[480px] overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="text-xs text-[#737373] py-12 text-center">
            Posez une question financière sur {companyName}. L’assistant distingue faits approuvés, calculs, hypothèses et questions de clarification.
          </div>
        ) : (
          messages.map((m) => {
            const cites = JSON.parse(m.citations_json || '[]') as Array<{
              sourceType: string;
              label: string;
              period?: string;
              page?: number;
              formulaVersion?: string;
              value?: string;
            }>;
            const isUser = m.role === 'user';
            return (
              <div key={m.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-3xl border px-4 py-3 text-sm ${
                    isUser
                      ? 'border-[#000000] bg-[#000000] text-white'
                      : 'border-[#E5E5E5] bg-[#F7F7F7] text-[#171717]'
                  }`}
                >
                  <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                  {!isUser && cites.length > 0 && (
                    <div className="mt-2.5 border-t border-[#E5E5E5] pt-2 text-[11px] font-mono text-[#525252] space-y-0.5">
                      <div className="font-semibold text-[#171717]">Sources citées ({m.model_used}) :</div>
                      {cites.map((c, i) => (
                        <div key={i}>
                          [{c.sourceType}] {c.label}
                          {c.period ? ` · Exercice ${c.period}` : ''}
                          {c.page ? ` · Page ${c.page}` : ''}
                          {c.formulaVersion ? ` · ${c.formulaVersion}` : ''}
                          {c.value ? ` → ${c.value}` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={handleSend} className="flex gap-2">
        <input
          type="text"
          aria-label="Question pour l'assistant financier"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Posez une question sur les marges, la dette, les documents ou les scénarios…"
          className="flex-1 border border-[#E5E5E5] bg-white px-4 py-2.5 text-sm text-[#171717] focus:border-[#000000] focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="inline-flex items-center gap-2 bg-[#000000] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#171717] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Send className="w-3.5 h-3.5" /> {sending ? 'Analyse…' : 'Envoyer'}
        </button>
      </form>
    </div>
  );
};

export const AssistantDrawer: React.FC<{
  selectedCompanyId: string;
  companyName: string;
  activeContextTab: string;
  lang: Language;
  localOnlyMode: boolean;
  onClose: () => void;
}> = ({ selectedCompanyId, companyName, activeContextTab, lang, localOnlyMode, onClose }) => {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [cloudOptIn, setCloudOptIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!selectedCompanyId) return;
    const res = await apiFetch<{ messages: ChatMsg[] }>(`/assistant/${selectedCompanyId}/history`);
    setMessages(res.messages);
  }, [selectedCompanyId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    const q = input.trim();
    setInput('');
    setSending(true);
    setError(null);
    try {
      await apiFetch(`/assistant/${selectedCompanyId}/chat`, {
        method: 'POST',
        body: JSON.stringify({
          question: q,
          language: lang,
          allowCloudOptIn: !localOnlyMode && cloudOptIn,
        }),
      });
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la requête assistant.');
    } finally {
      setSending(false);
    }
  };

  const contextLabel = getContextLabel(activeContextTab, lang);
  const quickPrompts = getContextQuickPrompts(activeContextTab, lang);

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-30 bg-black/15"
      />
      <aside
        aria-label="Assistant IA contextuel"
        className="fixed inset-y-0 end-0 z-40 w-full max-w-md border-s border-[#E5E5E5] bg-white flex flex-col"
      >
        <div className="border-b border-[#E5E5E5] px-4 py-3 flex items-start justify-between gap-3 bg-[#F7F7F7]">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#000000]">Assistant IA Contextuel</h2>
            <p className="mt-0.5 text-[11px] text-[#525252] truncate">
              {companyName || selectedCompanyId} · <span className="font-mono text-[#000000]">{contextLabel}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le panneau assistant"
            className="border border-[#E5E5E5] bg-white p-1.5 text-[#171717] hover:bg-[#F7F7F7] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="border-b border-[#E5E5E5] px-4 py-2.5 bg-white space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#525252]">
            Suggestions rapides ({contextLabel})
          </div>
          <div className="flex flex-col gap-1.5">
            {quickPrompts.map((p, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setInput(p)}
                className="border border-[#E5E5E5] bg-[#F7F7F7] px-2.5 py-1.5 text-xs text-[#171717] hover:bg-white text-start leading-snug"
              >
                {p}
              </button>
            ))}
          </div>
          {!localOnlyMode && (
            <label className="flex items-center gap-2 pt-1 text-[11px] text-[#525252] cursor-pointer">
              <input
                type="checkbox"
                checked={cloudOptIn}
                onChange={(e) => setCloudOptIn(e.target.checked)}
                className="accent-[#000000]"
              />
              <span>Activer modèle Cloud opt-in</span>
            </label>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-white">
          {error && (
            <div role="alert" className="border border-[#000000] bg-[#F7F7F7] px-3 py-2 text-xs text-[#000000]">
              {error}
            </div>
          )}

          {messages.length === 0 ? (
            <div className="text-xs text-[#737373] py-8 text-center">
              Périmètre strict : {companyName}. Sélectionnez une suggestion ci-dessus ou posez une question sourcée.
            </div>
          ) : (
            messages.map((m) => {
              const cites = JSON.parse(m.citations_json || '[]') as Array<{
                sourceType: string;
                label: string;
                period?: string;
                page?: number;
                formulaVersion?: string;
                value?: string;
              }>;
              const isUser = m.role === 'user';
              return (
                <div key={m.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[92%] border px-3 py-2.5 text-xs ${
                      isUser
                        ? 'border-[#000000] bg-[#000000] text-white'
                        : 'border-[#E5E5E5] bg-[#F7F7F7] text-[#171717]'
                    }`}
                  >
                    <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                    {!isUser && cites.length > 0 && (
                      <div className="mt-2 border-t border-[#E5E5E5] pt-1.5 text-[10px] font-mono text-[#525252] space-y-0.5">
                        <div className="font-semibold text-[#171717]">Sources ({m.model_used}) :</div>
                        {cites.map((c, i) => (
                          <div key={i}>
                            [{c.sourceType}] {c.label}
                            {c.period ? ` · ${c.period}` : ''}
                            {c.page ? ` · p.${c.page}` : ''}
                            {c.formulaVersion ? ` · ${c.formulaVersion}` : ''}
                            {c.value ? ` → ${c.value}` : ''}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleSend} className="border-t border-[#E5E5E5] p-3 bg-white flex gap-2">
          <input
            type="text"
            aria-label="Question contextuelle pour l'assistant financier"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Question financière sourcée…"
            className="flex-1 border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#171717] focus:border-[#000000] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 bg-[#000000] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#171717] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" /> {sending ? '…' : 'Envoyer'}
          </button>
        </form>
      </aside>
    </>
  );
};
