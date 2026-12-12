import React, { useCallback, useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Sparkles, Check, X, PlusCircle, Filter, Columns3, List, Download } from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';
import type { Language } from '../../i18n/translations';
import type { IndicatorOutput, ScenarioAssumptionInput, UserRole } from '../../engine/types';

interface ScenarioRow {
  id: string;
  company_id: string;
  period_label: string;
  fingerprint: string;
  name_fr: string;
  name_en: string;
  name_ar: string;
  family: string;
  severity: string;
  horizon: string;
  status: string;
  rationale_fr: string;
  rationale_en: string;
  rationale_ar: string;
  assumptions_json: string;
  indicators_json: string;
  baseline_deltas_json: string;
  limitations_json: string;
  mitigation_fr: string;
  mitigation_en: string;
  mitigation_ar: string;
  materiality_score: number;
  plausibility_score: number;
  novelty_score: number;
  overall_rank_score: number;
  is_published_to_client: number;
  created_at: string;
}

export const ScenariosView: React.FC<{
  selectedCompanyId: string;
  userRole: UserRole;
  lang: Language;
  localOnlyMode: boolean;
  onActionCreated: () => void;
}> = ({ selectedCompanyId, userRole, lang, localOnlyMode, onActionCreated }) => {
  const [scenarios, setScenarios] = useState<ScenarioRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [familyFilter, setFamilyFilter] = useState<string>('ALL');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [viewMode, setViewMode] = useState<'catalogue' | 'compare'>('catalogue');
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isManager = userRole === 'SYSTEM_OWNER' || userRole === 'MANAGER';
  const isReadOnly = userRole === 'CLIENT_VIEWER' || userRole === 'AUDITOR';

  const loadScenarios = useCallback(async () => {
    if (!selectedCompanyId) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ scenarios: ScenarioRow[] }>(`/scenarios/${selectedCompanyId}`);
      setScenarios(res.scenarios);
      if (res.scenarios.length > 0 && (!selectedId || !res.scenarios.some((s) => s.id === selectedId))) {
        setSelectedId(res.scenarios[0].id);
      } else if (res.scenarios.length === 0) {
        setSelectedId(null);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedCompanyId, selectedId]);

  useEffect(() => {
    setPinnedIds([]);
    loadScenarios();
  }, [selectedCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleGenerate = async (targetCount: number) => {
    setGenerating(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ totalEvaluated: number; newlyStored: number; deduplicatedSkipped: number }>(
        `/scenarios/${selectedCompanyId}/generate`,
        {
          method: 'POST',
          body: JSON.stringify({ targetCount, allowCloudOptIn: !localOnlyMode }),
        }
      );
      setFeedback(
        `Moteur autonome terminé : ${res.totalEvaluated} scénarios évalués, ${res.newlyStored} nouveaux ajoutés (${res.deduplicatedSkipped} doublons filtrés).`
      );
      await loadScenarios();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erreur de génération');
    } finally {
      setGenerating(false);
    }
  };

  const handleUpdateStatus = async (id: string, status: 'APPROVED' | 'REJECTED' | 'PUBLISHED') => {
    await apiFetch(`/scenarios/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, isPublishedToClient: status !== 'REJECTED' }),
    });
    setFeedback(`Statut du scénario mis à jour : ${status}.`);
    await loadScenarios();
  };

  const handleConvertToAction = async (sc: ScenarioRow) => {
    await apiFetch(`/scenarios/${sc.id}/convert-to-action`, {
      method: 'POST',
      body: JSON.stringify({ ownerName: 'Direction Financière' }),
    });
    setFeedback(`Plan d’action créé depuis le scénario « ${sc.name_fr} ».`);
    onActionCreated();
  };

  const filtered = scenarios.filter((s) => {
    if (familyFilter !== 'ALL' && s.family !== familyFilter) return false;
    if (severityFilter !== 'ALL' && s.severity !== severityFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const title = (lang === 'en' ? s.name_en : lang === 'ar' ? s.name_ar : s.name_fr).toLowerCase();
      if (!title.includes(q) && !s.family.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const activeScenario = filtered.find((s) => s.id === selectedId) ?? filtered[0] ?? null;

  // Build comparison chart data for top 6 diverse scenarios
  const chartData = filtered.slice(0, 6).map((s) => {
    const deltas = JSON.parse(s.baseline_deltas_json || '{}') as Record<
      string,
      { baseline: number | null; scenario: number | null }
    >;
    const rawName = lang === 'en' ? s.name_en : lang === 'ar' ? s.name_ar : s.name_fr;
    const shortName = rawName.length > 18 ? `${rawName.slice(0, 16).trim()}…` : rawName;
    return {
      name: shortName,
      ebitda: deltas.EBITDA?.scenario ?? 0,
      netDebt: deltas.NET_DEBT?.scenario ?? 0,
    };
  });

  const handleTogglePin = (id: string) => {
    setPinnedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 4) {
        setFeedback('Maximum 4 scénarios peuvent être épinglés simultanément pour la comparaison côte à côte.');
        return prev;
      }
      return [...prev, id];
    });
  };

  const handleExportXlsx = async () => {
    if (!selectedCompanyId) return;
    setExporting(true);
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/v1/reports/${selectedCompanyId}/export?format=xlsx`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scenarios_${selectedCompanyId}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback('Export XLSX téléchargé avec l’onglet des scénarios conditionnels.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erreur lors de l’export XLSX.');
    } finally {
      setExporting(false);
    }
  };

  const comparedScenarios = (() => {
    if (pinnedIds.length > 0) {
      return scenarios.filter((s) => pinnedIds.includes(s.id)).slice(0, 4);
    }
    const diverse: ScenarioRow[] = [];
    const seenFamilies = new Set<string>();
    for (const s of filtered) {
      if (!seenFamilies.has(s.family)) {
        seenFamilies.add(s.family);
        diverse.push(s);
      }
      if (diverse.length >= 4) break;
    }
    for (const s of filtered) {
      if (diverse.length >= 4) break;
      if (!diverse.some((d) => d.id === s.id)) diverse.push(s);
    }
    return diverse;
  })();

  const comparisonIndicators: Array<{ code: string; label: string; unit: string }> = [
    { code: 'REVENUE', label: 'Chiffre d’affaires', unit: 'KMAD' },
    { code: 'EBITDA', label: 'EBITDA', unit: 'KMAD' },
    { code: 'EBITDA_MARGIN_PCT', label: 'Marge EBITDA', unit: '%' },
    { code: 'NET_MARGIN_PCT', label: 'Marge nette', unit: '%' },
    { code: 'NET_DEBT', label: 'Dette nette', unit: 'KMAD' },
    { code: 'NET_DEBT_TO_EBITDA', label: 'Dette nette / EBITDA', unit: 'x' },
    { code: 'BFR_DAYS', label: 'BFR en jours de CA', unit: 'j' },
  ];

  if (loading) {
    return <div className="p-6 text-sm text-[#525252]">Chargement du moteur de scénarios…</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E5E5] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#000000]">Moteur Autonome de Scénarios</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Découverte multi-familles (25+ scénarios uniques dédupliqués, simples & combinés) · Simulations conditionnelles, non des prévisions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center border border-[#E5E5E5] bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('catalogue')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                viewMode === 'catalogue' ? 'bg-[#000000] text-white' : 'text-[#525252] hover:text-[#000000]'
              }`}
            >
              <List className="w-3.5 h-3.5" /> Catalogue
            </button>
            <button
              type="button"
              onClick={() => setViewMode('compare')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                viewMode === 'compare' ? 'bg-[#000000] text-white' : 'text-[#525252] hover:text-[#000000]'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" /> Comparaison ({comparedScenarios.length})
            </button>
          </div>

          <button
            type="button"
            disabled={exporting || scenarios.length === 0}
            onClick={handleExportXlsx}
            className="inline-flex items-center gap-1.5 border border-[#000000] bg-white px-3.5 py-2 text-xs font-medium text-[#000000] hover:bg-[#F7F7F7] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> {exporting ? 'Export…' : 'Exporter XLSX'}
          </button>

          {!isReadOnly && (
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerate(25)}
              className="inline-flex items-center gap-1.5 bg-[#000000] px-4 py-2 text-xs font-medium text-white hover:bg-[#171717] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {generating ? 'Calcul en cours…' : 'Générer lot autonome (25+)'}
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div role="status" className="border border-[#E5E5E5] bg-[#F7F7F7] px-4 py-2.5 text-xs text-[#000000]">
          {feedback}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 border border-[#E5E5E5] bg-[#F7F7F7] p-3">
        <div className="flex items-center gap-1.5 text-xs font-medium text-[#171717]">
          <Filter className="w-3.5 h-3.5" /> Filtres :
        </div>
        <select
          aria-label="Filtrer par famille"
          value={familyFilter}
          onChange={(e) => setFamilyFilter(e.target.value)}
          className="border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs text-[#171717]"
        >
          <option value="ALL">Toutes les familles ({scenarios.length})</option>
          <option value="commercial_activity">Commercial & Activité</option>
          <option value="cost_operations">Coûts & Opérations</option>
          <option value="financial_treasury">Finance & Trésorerie</option>
          <option value="investment_project">Investissements & Projets</option>
          <option value="credit_counterparty">Crédit & Contrepartie</option>
          <option value="combined_multi_variable">Scénarios Combinés</option>
          <option value="strategic">Stratégique</option>
        </select>

        <select
          aria-label="Filtrer par sévérité"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs text-[#171717]"
        >
          <option value="ALL">Toutes sévérités</option>
          <option value="BASELINE">Référence (Baseline)</option>
          <option value="OPTIMISTIC">Optimiste</option>
          <option value="MODERATE">Modéré</option>
          <option value="ADVERSE">Défavorable</option>
          <option value="SEVERE_STRESS">Stress Sévère</option>
        </select>

        <input
          type="text"
          aria-label="Rechercher un scénario"
          placeholder="Rechercher par titre…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#171717] flex-1 min-w-[180px]"
        />
      </div>

      {/* Comparison Chart */}
      {chartData.length > 0 && (
        <section className="border border-[#E5E5E5] bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#000000]">
              Comparaison comparative (EBITDA vs Dette nette projetée — KMAD)
            </h2>
            <span className="text-[11px] text-[#737373]">Simulation conditionnelle</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid stroke="#E5E5E5" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" stroke="#525252" fontSize={10} />
                <YAxis stroke="#525252" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #000000', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="ebitda" name="EBITDA simulé" fill="#000000" isAnimationActive={false} />
                <Bar dataKey="netDebt" name="Dette nette simulée" fill="#A3A3A3" isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {viewMode === 'compare' ? (
        <section className="border border-[#E5E5E5] bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5E5] pb-3">
            <div>
              <h2 className="text-sm font-bold text-[#000000]">
                Matrice de comparaison côte à côte (vs Base approuvée)
              </h2>
              <p className="text-xs text-[#525252] mt-0.5">
                {pinnedIds.length > 0
                  ? `${pinnedIds.length} scénario(s) épinglé(s) pour comparaison directe (max 4).`
                  : 'Affichage automatique des 4 premiers scénarios multi-familles. Épinglez des scénarios depuis le catalogue pour personnaliser.'}
              </p>
            </div>
            {pinnedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setPinnedIds([])}
                className="border border-[#E5E5E5] bg-[#F7F7F7] px-3 py-1.5 text-xs text-[#171717] hover:bg-white"
              >
                Réinitialiser la sélection ({pinnedIds.length})
              </button>
            )}
          </div>

          {comparedScenarios.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#737373]">
              Aucun scénario disponible pour la comparaison.
            </div>
          ) : (
            <div className="overflow-x-auto border border-[#E5E5E5]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-[#171717]">
                    <th className="py-2.5 px-3 font-semibold min-w-[170px]">Indicateur</th>
                    <th className="py-2.5 px-3 text-right font-semibold min-w-[110px]">Base approuvée</th>
                    {comparedScenarios.map((sc) => (
                      <th key={sc.id} className="py-2.5 px-3 text-right min-w-[175px] align-top">
                        <div className="text-[10px] font-mono text-[#525252]">
                          {sc.severity} · {sc.horizon}
                        </div>
                        <div className="font-semibold text-[#000000] mt-0.5">
                          {lang === 'en' ? sc.name_en : lang === 'ar' ? sc.name_ar : sc.name_fr}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(sc.id);
                            setViewMode('catalogue');
                          }}
                          className="mt-1 text-[11px] font-normal underline text-[#525252] hover:text-[#000000]"
                        >
                          Voir détail
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5]">
                  {comparisonIndicators.map((metric) => {
                    const firstDelta = JSON.parse(comparedScenarios[0].baseline_deltas_json || '{}') as Record<
                      string,
                      { baseline: number | null }
                    >;
                    const baseVal = firstDelta[metric.code]?.baseline ?? null;
                    return (
                      <tr key={metric.code} className="hover:bg-[#F7F7F7]">
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-[#000000]">{metric.label}</div>
                          <div className="text-[10px] font-mono text-[#737373]">
                            {metric.code} ({metric.unit})
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#525252]">
                          {baseVal !== null ? baseVal.toLocaleString('fr-FR') : 'N/D'}
                        </td>
                        {comparedScenarios.map((sc) => {
                          const deltas = JSON.parse(sc.baseline_deltas_json || '{}') as Record<
                            string,
                            { baseline: number | null; scenario: number | null; deltaPct: number | null }
                          >;
                          const d = deltas[metric.code];
                          return (
                            <td key={sc.id} className="py-2.5 px-3 text-right font-mono tabular-nums">
                              <div className="font-semibold text-[#000000]">
                                {d?.scenario !== null && d?.scenario !== undefined
                                  ? d.scenario.toLocaleString('fr-FR')
                                  : 'N/D'}
                              </div>
                              <div className="text-[10px] text-[#525252]">
                                {d?.deltaPct !== null && d?.deltaPct !== undefined
                                  ? `${d.deltaPct > 0 ? '+' : ''}${d.deltaPct}% vs base`
                                  : '—'}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 border border-[#E5E5E5] bg-white self-start max-h-[680px] overflow-y-auto">
            <div className="sticky top-0 border-b border-[#E5E5E5] bg-[#F7F7F7] px-4 py-3 flex items-center justify-between gap-2 text-xs font-semibold text-[#000000]">
              <span>Catalogue classé ({filtered.length} scénarios)</span>
              <span className="text-[11px] font-normal text-[#525252]">
                Épinglés : {pinnedIds.length}/4
              </span>
            </div>
            <div className="divide-y divide-[#E5E5E5]">
              {filtered.length === 0 ? (
                <div className="p-4 text-xs text-[#737373]">
                  Aucun scénario correspondant. Cliquez sur « Générer lot autonome (25+) ».
                </div>
              ) : (
                filtered.map((s) => {
                  const isPinned = pinnedIds.includes(s.id);
                  const title = lang === 'en' ? s.name_en : lang === 'ar' ? s.name_ar : s.name_fr;
                  return (
                    <div
                      key={s.id}
                      className={`flex items-start gap-2.5 p-3.5 transition-colors ${
                        activeScenario?.id === s.id ? 'bg-[#F7F7F7]' : 'bg-white hover:bg-[#F7F7F7]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Comparer ${title}`}
                        checked={isPinned}
                        onChange={() => handleTogglePin(s.id)}
                        className="mt-1 accent-[#000000] shrink-0 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => setSelectedId(s.id)}
                        className="flex-1 text-start min-w-0"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#525252]">
                          <span>{s.severity} · {s.horizon}</span>
                          <span>Score {s.overall_rank_score}</span>
                        </div>
                        <div className="mt-1 text-xs font-semibold text-[#000000]">
                          {title}
                        </div>
                        <div className="mt-1 text-[11px] text-[#737373]">
                          {s.family} · Statut : <span className="font-mono text-[#171717]">{s.status}</span>
                        </div>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-7">
            {!activeScenario ? (
              <div className="border border-[#E5E5E5] p-8 text-center text-xs text-[#737373]">
                Sélectionnez un scénario pour consulter ses hypothèses, son impact chiffré vs base et ses limites.
              </div>
            ) : (
              <ScenarioDetailCard
                scenario={activeScenario}
                lang={lang}
                isManager={isManager}
                isReadOnly={isReadOnly}
                onUpdateStatus={handleUpdateStatus}
                onConvertToAction={handleConvertToAction}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const ScenarioDetailCard: React.FC<{
  scenario: ScenarioRow;
  lang: Language;
  isManager: boolean;
  isReadOnly: boolean;
  onUpdateStatus: (id: string, status: 'APPROVED' | 'REJECTED' | 'PUBLISHED') => void;
  onConvertToAction: (sc: ScenarioRow) => void;
}> = ({ scenario, lang, isManager, isReadOnly, onUpdateStatus, onConvertToAction }) => {
  const assumptions = JSON.parse(scenario.assumptions_json || '[]') as ScenarioAssumptionInput[];
  const indicators = JSON.parse(scenario.indicators_json || '[]') as IndicatorOutput[];
  const deltas = JSON.parse(scenario.baseline_deltas_json || '{}') as Record<
    string,
    { baseline: number | null; scenario: number | null; deltaAbs: number | null; deltaPct: number | null }
  >;
  const limitations = JSON.parse(scenario.limitations_json || '{}') as { fr?: string[]; en?: string[]; ar?: string[] };
  const limList = (lang === 'en' ? limitations.en : lang === 'ar' ? limitations.ar : limitations.fr) ?? [];

  return (
    <div className="border border-[#E5E5E5] bg-white p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E5E5] pb-4">
        <div>
          <div className="text-xs font-mono text-[#525252]">
            {scenario.family} · {scenario.severity} · Horizon {scenario.horizon} · {scenario.status}
          </div>
          <h2 className="mt-1 text-lg font-bold text-[#000000]">
            {lang === 'en' ? scenario.name_en : lang === 'ar' ? scenario.name_ar : scenario.name_fr}
          </h2>
          <p className="mt-1.5 text-xs text-[#525252]">
            {lang === 'en' ? scenario.rationale_en : lang === 'ar' ? scenario.rationale_ar : scenario.rationale_fr}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isManager && (
            <>
              <button
                type="button"
                onClick={() => onUpdateStatus(scenario.id, 'PUBLISHED')}
                className="inline-flex items-center gap-1 bg-[#000000] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#171717]"
              >
                <Check className="w-3.5 h-3.5" /> Publier
              </button>
              <button
                type="button"
                onClick={() => onUpdateStatus(scenario.id, 'REJECTED')}
                className="inline-flex items-center gap-1 border border-[#E5E5E5] px-3 py-1.5 text-xs font-medium text-[#525252] hover:bg-[#F7F7F7]"
              >
                <X className="w-3.5 h-3.5" /> Rejeter
              </button>
            </>
          )}
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => onConvertToAction(scenario)}
              className="inline-flex items-center gap-1 border border-[#000000] px-3 py-1.5 text-xs font-medium text-[#000000] hover:bg-[#F7F7F7]"
            >
              <PlusCircle className="w-3.5 h-3.5" /> Convertir en plan d’action
            </button>
          )}
        </div>
      </div>

      {/* Assumptions Table */}
      <div>
        <h3 className="text-xs font-semibold text-[#000000] mb-2">
          Hypothèses & chocs appliqués ({assumptions.length})
        </h3>
        {assumptions.length === 0 ? (
          <div className="text-xs text-[#737373]">Aucun choc : reconduction directe de la base approuvée.</div>
        ) : (
          <div className="overflow-x-auto border border-[#E5E5E5]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-[#525252]">
                  <th className="py-2 px-3">Variable</th>
                  <th className="py-2 px-3 text-right">Base</th>
                  <th className="py-2 px-3 text-right">Choc</th>
                  <th className="py-2 px-3">Source</th>
                  <th className="py-2 px-3">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5]">
                {assumptions.map((a, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-3 font-medium text-[#171717]">
                      {lang === 'en' ? a.labelEn : lang === 'ar' ? a.labelAr : a.labelFr}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {a.baselineValue !== null ? a.baselineValue.toLocaleString('fr-FR') : 'N/D'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                      {a.changePercent !== null ? `${a.changePercent > 0 ? '+' : ''}${a.changePercent}%` : '—'}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-[#525252]">{a.sourceType}</td>
                    <td className="py-2 px-3 font-mono text-[11px]">{a.approvalStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Financial Impact vs Baseline */}
      <div>
        <h3 className="text-xs font-semibold text-[#000000] mb-2">Impact financier calculé vs Base approuvée</h3>
        <div className="overflow-x-auto border border-[#E5E5E5]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-[#525252]">
                <th className="py-2 px-3">Indicateur</th>
                <th className="py-2 px-3 text-right">Base</th>
                <th className="py-2 px-3 text-right">Scénario</th>
                <th className="py-2 px-3 text-right">Écart</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5]">
              {indicators
                .filter((i) => i.value !== null)
                .slice(0, 10)
                .map((ind) => {
                  const d = deltas[ind.code];
                  return (
                    <tr key={ind.code}>
                      <td className="py-2 px-3 font-mono text-[#171717]">{ind.code}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#525252]">
                        {d?.baseline !== null && d?.baseline !== undefined ? d.baseline.toLocaleString('fr-FR') : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#000000]">
                        {ind.value?.toLocaleString('fr-FR')}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#171717]">
                        {d?.deltaPct !== null && d?.deltaPct !== undefined
                          ? `${d.deltaPct > 0 ? '+' : ''}${d.deltaPct}%`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mitigation & Explicit Limitations */}
      <div className="border border-[#E5E5E5] bg-[#F7F7F7] p-3.5 text-xs space-y-1.5">
        <div>
          <span className="font-semibold text-[#000000]">Mesure d’atténuation proposée : </span>
          <span className="text-[#171717]">
            {lang === 'en' ? scenario.mitigation_en : lang === 'ar' ? scenario.mitigation_ar : scenario.mitigation_fr}
          </span>
        </div>
        {limList.length > 0 && (
          <div className="text-[#525252]">
            <span className="font-semibold text-[#171717]">Limites : </span>
            {limList.join(' · ')}
          </div>
        )}
      </div>
    </div>
  );
};
