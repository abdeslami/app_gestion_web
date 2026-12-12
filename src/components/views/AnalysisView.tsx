import React, { useCallback, useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Check, AlertTriangle, PlusCircle } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { Language } from '../../i18n/translations';
import type { FindingDraft, IndicatorOutput, UserRole } from '../../engine/types';

interface FormulaRow {
  id: string;
  code: string;
  version: string;
  family: string;
  name_fr: string;
  name_en: string;
  name_ar: string;
  expression_text: string;
  unit: string;
  approval_status: 'APPROVED' | 'AWAITING_APPROVAL';
  accounting_note: string;
  approved_by: string | null;
}

interface AnalysisResponse {
  company: { id: string; display_name: string; currency: string; is_demo: number } | null;
  periods: string[];
  activePeriod: string | null;
  priorPeriod: string | null;
  indicators: IndicatorOutput[];
  qualityIssues: Array<{ code: string; severity: string; field: string; messageFr: string; messageEn: string; messageAr: string }>;
  findings: FindingDraft[];
  series: Array<{
    period: string;
    revenue: number | null;
    ebitda: number | null;
    netIncome: number | null;
    netDebt: number | null;
    ebitdaMarginPct: number | null;
    operatingMarginPct: number | null;
    leverage: number | null;
  }>;
  formulas: FormulaRow[];
}

export const AnalysisView: React.FC<{
  selectedCompanyId: string;
  mode: 'analysis' | 'indicators';
  userRole: UserRole;
  lang: Language;
  onActionCreated: () => void;
}> = ({ selectedCompanyId, mode, userRole, lang, onActionCreated }) => {
  const [data, setData] = useState<AnalysisResponse | null>(null);
  const [period, setPeriod] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isManager = userRole === 'SYSTEM_OWNER' || userRole === 'MANAGER';

  const load = useCallback(
    async (p?: string) => {
      if (!selectedCompanyId) return;
      setLoading(true);
      try {
        const q = p ? `?period=${encodeURIComponent(p)}` : '';
        const res = await apiFetch<AnalysisResponse>(`/analysis/${selectedCompanyId}${q}`);
        setData(res);
        if (res.activePeriod) setPeriod(res.activePeriod);
      } finally {
        setLoading(false);
      }
    },
    [selectedCompanyId]
  );

  useEffect(() => {
    load(period || undefined);
  }, [selectedCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleApproveFormula = async (formulaId: string) => {
    await apiFetch(`/formulas/${formulaId}/approve`, { method: 'PATCH' });
    setFeedback('Formule approuvée et activée dans le catalogue.');
    await load(period || undefined);
  };

  const handleCreateActionFromFinding = async (f: FindingDraft) => {
    const targetInd = data?.indicators.find((i) => i.code === f.targetIndicatorCode);
    const baseVal = targetInd?.value ?? null;
    const targetVal =
      baseVal !== null && f.targetDeltaPct !== undefined
        ? Math.round(baseVal * (1 + f.targetDeltaPct / 100) * 100) / 100
        : null;

    await apiFetch(`/action-plans/${selectedCompanyId}`, {
      method: 'POST',
      body: JSON.stringify({
        titleFr: f.suggestedActionTitleFr,
        titleEn: f.suggestedActionTitleEn,
        titleAr: f.suggestedActionTitleAr,
        description: f.whyItMattersFr,
        priority: f.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
        ownerName: 'Direction Financière',
        dueDate: new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10),
        targetIndicatorCode: f.targetIndicatorCode ?? null,
        baselineValue: baseVal,
        targetValue: targetVal,
        unit: targetInd?.unit === 'percent' ? '%' : targetInd?.unit ?? '',
      }),
    });
    setFeedback(`Plan d’action créé depuis le constat « ${f.titleFr} ».`);
    onActionCreated();
  };

  if (loading || !data) {
    return <div className="p-6 text-sm text-[#525252]">Calcul déterministe des indicateurs en cours…</div>;
  }

  const byCode = new Map(data.indicators.map((i) => [i.code, i]));
  const formulaByCode = new Map(data.formulas.map((f) => [f.code, f]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E5E5] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#000000]">
            {mode === 'indicators' ? 'Catalogue des Indicateurs & Formules' : 'Analyse Financière & Diagnostic'}
          </h1>
          <p className="mt-1 text-xs text-[#525252]">
            {data.company?.display_name} · Exercice {data.activePeriod ?? 'N/D'}
            {data.priorPeriod ? ` vs ${data.priorPeriod}` : ''} · Calculs déterministes tracés
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="analysis-period" className="text-xs text-[#525252]">
            Exercice :
          </label>
          <select
            id="analysis-period"
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value);
              load(e.target.value);
            }}
            className="border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-mono text-[#000000]"
          >
            {data.periods.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {feedback && (
        <div role="status" className="border border-[#E5E5E5] bg-[#F7F7F7] px-4 py-2.5 text-xs text-[#000000]">
          {feedback}
        </div>
      )}

      {mode === 'analysis' && (
        <>
          {/* 4-Card KPI Strip (Actuals Approved) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { code: 'REVENUE', label: "Chiffre d'affaires", suffix: ' KMAD' },
              { code: 'EBITDA_MARGIN_PCT', label: 'Marge EBITDA', suffix: '%' },
              { code: 'NET_DEBT_TO_EBITDA', label: 'Dette nette / EBITDA', suffix: 'x' },
              { code: 'BFR_DAYS', label: 'BFR en jours de CA', suffix: ' j' },
            ].map((kpi) => {
              const item = byCode.get(kpi.code);
              return (
                <div key={kpi.code} className="border border-[#E5E5E5] bg-white p-4">
                  <div className="text-xs text-[#525252]">{kpi.label}</div>
                  <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#000000]">
                    {item?.value !== null && item?.value !== undefined ? `${item.value.toLocaleString('fr-FR')}${kpi.suffix}` : 'N/D'}
                  </div>
                  <div className="mt-1.5 text-[11px] text-[#737373] font-mono">
                    {item?.varianceAbs !== null && item?.varianceAbs !== undefined
                      ? `Var: ${item.varianceAbs > 0 ? '+' : ''}${item.varianceAbs} (${item.variancePct ?? 0}%)`
                      : 'Base antérieure N/D'}{' '}
                    · v{item?.version ?? '1.0.0'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Monochrome Charts */}
          {data.series.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="border border-[#E5E5E5] bg-white p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#000000]">Évolution CA, EBITDA & Dette nette (KMAD)</h2>
                  <span className="text-[11px] text-[#737373]">Données réelles</span>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.series}>
                      <CartesianGrid stroke="#E5E5E5" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="period" stroke="#525252" fontSize={11} />
                      <YAxis stroke="#525252" fontSize={11} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #000000', fontSize: 12 }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="revenue" name="CA" fill="#000000" isAnimationActive={false} />
                      <Bar dataKey="ebitda" name="EBITDA" fill="#525252" isAnimationActive={false} />
                      <Bar dataKey="netDebt" name="Dette nette" fill="#A3A3A3" isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="border border-[#E5E5E5] bg-white p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#000000]">Trajectoire Marges (%) & Levier (x)</h2>
                  <span className="text-[11px] text-[#737373]">Tendances</span>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.series}>
                      <CartesianGrid stroke="#E5E5E5" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="period" stroke="#525252" fontSize={11} />
                      <YAxis stroke="#525252" fontSize={11} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #000000', fontSize: 12 }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line type="monotone" dataKey="ebitdaMarginPct" name="Marge EBITDA %" stroke="#000000" strokeWidth={2} dot={{ r: 4 }} isAnimationActive={false} />
                      <Line type="monotone" dataKey="operatingMarginPct" name="Marge Op. %" stroke="#525252" strokeDasharray="5 5" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                      <Line type="monotone" dataKey="leverage" name="Levier (x)" stroke="#737373" strokeDasharray="2 2" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </section>
            </div>
          )}

          {/* Data Quality Issues */}
          {data.qualityIssues.length > 0 && (
            <section className="border border-[#E5E5E5] bg-[#F7F7F7] p-4 space-y-2">
              <h2 className="text-xs font-semibold text-[#000000] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> Contrôles de qualité des données ({data.qualityIssues.length})
              </h2>
              <ul className="space-y-1 text-xs text-[#171717]">
                {data.qualityIssues.map((q, idx) => (
                  <li key={idx}>
                    <span className="font-mono font-semibold">[{q.severity}]</span>{' '}
                    {lang === 'en' ? q.messageEn : lang === 'ar' ? q.messageAr : q.messageFr}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Findings & Risk Register */}
          <section className="border border-[#E5E5E5] bg-white">
            <div className="border-b border-[#E5E5E5] bg-[#F7F7F7] px-4 py-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#000000]">
                Constats financiers, risques et hypothèses ({data.findings.length})
              </h2>
              <span className="text-[11px] text-[#737373]">Évaluation provisoire — validation humaine requise</span>
            </div>
            <div className="divide-y divide-[#E5E5E5]">
              {data.findings.length === 0 ? (
                <div className="p-4 text-xs text-[#737373]">Aucun signal critique détecté sur cet exercice.</div>
              ) : (
                data.findings.map((f) => (
                  <div key={f.id} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-mono text-[#525252]">
                          [{f.severity}] · Confiance {f.confidence} · {f.evidenceSummary}
                        </div>
                        <h3 className="text-sm font-semibold text-[#000000] mt-0.5">
                          {lang === 'en' ? f.titleEn : lang === 'ar' ? f.titleAr : f.titleFr}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCreateActionFromFinding(f)}
                        className="inline-flex items-center gap-1.5 border border-[#000000] px-3 py-1.5 text-xs font-medium text-[#000000] hover:bg-[#F7F7F7] whitespace-nowrap shrink-0"
                      >
                        <PlusCircle className="w-3.5 h-3.5" /> Créer plan d’action
                      </button>
                    </div>
                    <p className="text-xs text-[#171717]">
                      {lang === 'en' ? f.whyItMattersEn : lang === 'ar' ? f.whyItMattersAr : f.whyItMattersFr}
                    </p>
                    <div className="text-xs text-[#525252]">
                      <span className="font-medium text-[#171717]">Hypothèses (non confirmées) :</span>{' '}
                      {(lang === 'en' ? f.hypothesesEn : lang === 'ar' ? f.hypothesesAr : f.hypothesesFr).join(' · ')}
                    </div>
                    <div className="text-xs text-[#737373]">
                      Questions de suivi :{' '}
                      {(lang === 'en' ? f.followUpQuestionsEn : lang === 'ar' ? f.followUpQuestionsAr : f.followUpQuestionsFr).join(' | ')}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </>
      )}

      {/* Full Indicator Table & Versioned Formula Catalog */}
      <section className="border border-[#E5E5E5] bg-white">
        <div className="border-b border-[#E5E5E5] bg-[#F7F7F7] px-4 py-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#000000]">
            Tableau détaillé des indicateurs & gouvernance des formules ({data.indicators.length})
          </h2>
          <span className="text-[11px] text-[#737373]">Chaque valeur est liée à sa version de formule et ses intrants</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-[11px] font-medium text-[#525252]">
                <th className="py-2.5 px-3">Indicateur</th>
                <th className="py-2.5 px-3">Formule & Version</th>
                <th className="py-2.5 px-3 text-right">Valeur ({data.activePeriod})</th>
                <th className="py-2.5 px-3 text-right">Exercice préc.</th>
                <th className="py-2.5 px-3 text-right">Variation</th>
                <th className="py-2.5 px-3">Statut calcul / Gouvernance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5] text-xs">
              {data.indicators.map((ind) => {
                const fMeta = formulaByCode.get(ind.code);
                return (
                  <tr key={ind.code} className="hover:bg-[#F7F7F7]">
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#000000]">
                        {fMeta ? (lang === 'en' ? fMeta.name_en : lang === 'ar' ? fMeta.name_ar : fMeta.name_fr) : ind.code}
                      </div>
                      <div className="font-mono text-[11px] text-[#737373]">{ind.code}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-mono text-[11px] text-[#171717]">{fMeta?.expression_text}</div>
                      <div className="text-[11px] text-[#737373]">v{ind.version} · {fMeta?.accounting_note}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#000000]">
                      {ind.value !== null ? ind.value.toLocaleString('fr-FR') : '—'}{' '}
                      <span className="font-normal text-[#737373]">{ind.unit}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#525252]">
                      {ind.priorValue !== null ? ind.priorValue.toLocaleString('fr-FR') : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#171717]">
                      {ind.varianceAbs !== null ? `${ind.varianceAbs > 0 ? '+' : ''}${ind.varianceAbs}` : '—'}
                      {ind.variancePct !== null ? ` (${ind.variancePct > 0 ? '+' : ''}${ind.variancePct}%)` : ''}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-mono text-[11px] text-[#171717]">{ind.status}</div>
                      {ind.missingInputs.length > 0 && (
                        <div className="text-[11px] text-[#737373]">Manquant : {ind.missingInputs.join(', ')}</div>
                      )}
                      {fMeta && fMeta.approval_status === 'AWAITING_APPROVAL' && isManager && (
                        <button
                          type="button"
                          onClick={() => handleApproveFormula(fMeta.id)}
                          className="mt-1 inline-flex items-center gap-1 border border-[#000000] px-2 py-0.5 text-[11px] font-medium text-[#000000] hover:bg-white"
                        >
                          <Check className="w-3 h-3" /> Approuver formule
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
