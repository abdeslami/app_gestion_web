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
import { Plus, Trash2, AlertTriangle, Save } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { BondSimulationResult, BondTrancheInput } from '../../engine/bond';
import type { UserRole } from '../../engine/types';

interface BondStudyRow {
  id: string;
  company_id: string;
  title: string;
  intended_use: string;
  target_amount: number;
  currency: string;
  target_funding_date: string;
  rate_shock_bps: number;
  funding_fulfillment_pct: number;
  tranches_json: string;
  status: string;
}

export const BondFinancingView: React.FC<{
  selectedCompanyId: string;
  userRole: UserRole;
}> = ({ selectedCompanyId, userRole }) => {
  const [studies, setStudies] = useState<BondStudyRow[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tranches, setTranches] = useState<BondTrancheInput[]>([]);
  const [targetAmount, setTargetAmount] = useState<number>(150000);
  const [rateShockBps, setRateShockBps] = useState<number>(0);
  const [fulfillmentPct, setFulfillmentPct] = useState<number>(100);
  const [simulation, setSimulation] = useState<BondSimulationResult | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newAmount, setNewAmount] = useState('100000');
  const [newCoupon, setNewCoupon] = useState('');
  const [newFee, setNewFee] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const isReadOnly = userRole === 'CLIENT_VIEWER' || userRole === 'AUDITOR';

  const runSimulation = useCallback(
    async (amt: number, tr: BondTrancheInput[], shock: number, fulfill: number) => {
      if (!selectedCompanyId) return;
      const res = await apiFetch<{ simulation: BondSimulationResult }>(`/bond-studies/${selectedCompanyId}/simulate`, {
        method: 'POST',
        body: JSON.stringify({
          targetAmount: amt,
          tranches: tr,
          rateShockBps: shock,
          fundingFulfillmentPct: fulfill,
        }),
      });
      setSimulation(res.simulation);
    },
    [selectedCompanyId]
  );

  const loadStudies = useCallback(async () => {
    if (!selectedCompanyId) return;
    const res = await apiFetch<{ studies: BondStudyRow[] }>(`/bond-studies/${selectedCompanyId}`);
    setStudies(res.studies);
    if (res.studies.length > 0) {
      const target = res.studies.find((s) => s.id === activeId) ?? res.studies[0];
      setActiveId(target.id);
      const parsedTranches = JSON.parse(target.tranches_json || '[]') as BondTrancheInput[];
      setTranches(parsedTranches);
      setTargetAmount(target.target_amount);
      setRateShockBps(target.rate_shock_bps);
      setFulfillmentPct(target.funding_fulfillment_pct);
      await runSimulation(target.target_amount, parsedTranches, target.rate_shock_bps, target.funding_fulfillment_pct);
    } else {
      setActiveId(null);
      setTranches([]);
      setSimulation(null);
    }
  }, [selectedCompanyId, activeId, runSimulation]);

  useEffect(() => {
    loadStudies();
  }, [selectedCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCreateStudy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const amt = Number(newAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    const refCoupon = newCoupon.trim() !== '' ? Number(newCoupon) : null;
    const refFee = newFee.trim() !== '' ? Number(newFee) : null;

    const created = await apiFetch<BondStudyRow>(`/bond-studies/${selectedCompanyId}`, {
      method: 'POST',
      body: JSON.stringify({
        title: newTitle.trim(),
        targetAmount: amt,
        currency: 'MAD',
        autoSuggest: true,
        referenceCouponPct: refCoupon,
        referenceFeePct: refFee,
      }),
    });
    setNewTitle('');
    setActiveId(created.id);
    setFeedback('Étude obligataire créée avec proposition de tranches (statut préliminaire).');
    await loadStudies();
  };

  const handleTrancheChange = (idx: number, patch: Partial<BondTrancheInput>) => {
    const next = tranches.map((t, i) => (i === idx ? { ...t, ...patch } : t));
    setTranches(next);
    runSimulation(targetAmount, next, rateShockBps, fulfillmentPct);
  };

  const handleAddTranche = () => {
    const next: BondTrancheInput[] = [
      ...tranches,
      {
        id: `tranche-${Date.now()}`,
        label: `Tranche ${tranches.length + 1}`,
        trancheType: 'FIXED_BULLET',
        currency: 'MAD',
        amount: 25000,
        tenorYears: 5,
        gracePeriodYears: 0,
        couponRatePct: null,
        spreadBps: null,
        upfrontFeePct: null,
        repaymentProfile: 'BULLET',
      },
    ];
    setTranches(next);
    runSimulation(targetAmount, next, rateShockBps, fulfillmentPct);
  };

  const handleDeleteTranche = (idx: number) => {
    const next = tranches.filter((_, i) => i !== idx);
    setTranches(next);
    runSimulation(targetAmount, next, rateShockBps, fulfillmentPct);
  };

  const handleSaveStudy = async () => {
    if (!activeId) return;
    await apiFetch(`/bond-studies/${activeId}`, {
      method: 'PUT',
      body: JSON.stringify({
        targetAmount,
        rateShockBps,
        fundingFulfillmentPct: fulfillmentPct,
        tranches,
      }),
    });
    setFeedback('Modifications de l’étude et des tranches enregistrées.');
    await loadStudies();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E5E5] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#000000]">Financement Obligataire & Tranches</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Simulation préliminaire multi-tranches · Les taux de marché ou commissions manquants ne sont jamais inventés
          </p>
        </div>

        {!isReadOnly && (
          <form onSubmit={handleCreateStudy} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              aria-label="Titre de l'étude obligataire"
              placeholder="Nouvelle étude (ex: Émission 2026)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="border border-[#E5E5E5] px-3 py-1.5 text-xs w-64"
              required
            />
            <input
              type="number"
              aria-label="Montant cible KMAD"
              value={newAmount}
              onChange={(e) => setNewAmount(e.target.value)}
              className="border border-[#E5E5E5] px-3 py-1.5 text-xs font-mono w-28"
              placeholder="Montant"
              required
            />
            <input
              type="number"
              step="0.05"
              aria-label="Coupon de référence optionnel (%)"
              value={newCoupon}
              onChange={(e) => setNewCoupon(e.target.value)}
              className="border border-[#E5E5E5] px-2.5 py-1.5 text-xs font-mono w-24"
              placeholder="Coupon %"
            />
            <input
              type="number"
              step="0.05"
              aria-label="Commission optionnelle (%)"
              value={newFee}
              onChange={(e) => setNewFee(e.target.value)}
              className="border border-[#E5E5E5] px-2.5 py-1.5 text-xs font-mono w-24"
              placeholder="Frais %"
            />
            <button
              type="submit"
              className="bg-[#000000] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#171717] whitespace-nowrap shrink-0"
            >
              Suggérer tranches
            </button>
          </form>
        )}
      </div>

      {feedback && (
        <div role="status" className="border border-[#E5E5E5] bg-[#F7F7F7] px-4 py-2.5 text-xs text-[#000000]">
          {feedback}
        </div>
      )}

      {studies.length === 0 ? (
        <div className="border border-[#E5E5E5] p-8 text-center text-sm text-[#525252]">
          Aucune étude obligataire pour cette entité. Créez-en une ci-dessus pour générer une structure de tranches.
        </div>
      ) : (
        <>
          {/* Study Selector + Stress Controls */}
          <div className="border border-[#E5E5E5] bg-[#F7F7F7] p-4 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <select
                aria-label="Sélectionner l'étude obligataire"
                value={activeId ?? ''}
                onChange={(e) => {
                  const s = studies.find((x) => x.id === e.target.value);
                  if (s) {
                    setActiveId(s.id);
                    const tr = JSON.parse(s.tranches_json || '[]') as BondTrancheInput[];
                    setTranches(tr);
                    setTargetAmount(s.target_amount);
                    setRateShockBps(s.rate_shock_bps);
                    setFulfillmentPct(s.funding_fulfillment_pct);
                    runSimulation(s.target_amount, tr, s.rate_shock_bps, s.funding_fulfillment_pct);
                  }
                }}
                className="border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-medium text-[#000000] max-w-full sm:max-w-xs truncate"
              >
                {studies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.target_amount.toLocaleString('fr-FR')} {s.currency})
                  </option>
                ))}
              </select>

              <label className="text-xs text-[#171717] flex items-center gap-2">
                Choc taux (bps) :
                <input
                  type="number"
                  step={25}
                  value={rateShockBps}
                  onChange={(e) => {
                    const val = Number(e.target.value) || 0;
                    setRateShockBps(val);
                    runSimulation(targetAmount, tranches, val, fulfillmentPct);
                  }}
                  className="border border-[#E5E5E5] bg-white px-2 py-1 text-xs font-mono w-20"
                />
              </label>

              <label className="text-xs text-[#171717] flex items-center gap-2">
                Souscription (%) :
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={fulfillmentPct}
                  onChange={(e) => {
                    const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                    setFulfillmentPct(val);
                    runSimulation(targetAmount, tranches, rateShockBps, val);
                  }}
                  className="border border-[#E5E5E5] bg-white px-2 py-1 text-xs font-mono w-20"
                />
              </label>
            </div>

            {!isReadOnly && (
              <button
                type="button"
                onClick={handleSaveStudy}
                className="inline-flex items-center gap-1.5 bg-[#000000] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#171717] whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" /> Enregistrer l’étude
              </button>
            )}
          </div>

          {/* Missing Market Inputs & Reconciliation Alert */}
          {simulation && (simulation.missingMarketInputs.length > 0 || !simulation.isReconciled) && (
            <div className="border border-[#000000] bg-[#F7F7F7] p-4 text-xs text-[#000000] space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> Contrôles obligatoires (Simulation préliminaire)
              </div>
              {!simulation.isReconciled && (
                <div>
                  Écart d’allocation : cible {simulation.targetFinancingAmount.toLocaleString('fr-FR')} vs alloué{' '}
                  {simulation.totalAllocatedAmount.toLocaleString('fr-FR')} (écart :{' '}
                  {simulation.allocationGap.toLocaleString('fr-FR')}).
                </div>
              )}
              {simulation.missingMarketInputs.length > 0 && (
                <div>
                  Paramètres de marché manquants (non inventés — renseignez-les dans le tableau des tranches pour calculer
                  l’échéancier) : <span className="font-mono">{simulation.missingMarketInputs.join(', ')}</span>
                </div>
              )}
            </div>
          )}

          {/* Simulation KPIs */}
          {simulation && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="border border-[#E5E5E5] bg-white p-4">
                <div className="text-xs text-[#525252]">Montant alloué / Cible</div>
                <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-[#000000]">
                  {simulation.totalAllocatedAmount.toLocaleString('fr-FR')} / {simulation.targetFinancingAmount.toLocaleString('fr-FR')}
                </div>
                <div className="mt-1 text-[11px] font-mono text-[#737373]">
                  {simulation.isReconciled ? 'Réconcilié' : `Écart ${simulation.allocationGap}`}
                </div>
              </div>

              <div className="border border-[#E5E5E5] bg-white p-4">
                <div className="text-xs text-[#525252]">Maturité / Coupon moyen pondéré</div>
                <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-[#000000]">
                  {simulation.weightedAverageTenorYears ?? 'N/D'} ans ·{' '}
                  {simulation.weightedAverageCouponPct !== null ? `${simulation.weightedAverageCouponPct}%` : 'Taux N/D'}
                </div>
                <div className="mt-1 text-[11px] text-[#737373]">Simulation préliminaire</div>
              </div>

              <div className="border border-[#E5E5E5] bg-white p-4">
                <div className="text-xs text-[#525252]">Intérêts totaux / Pic annuel</div>
                <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-[#000000]">
                  {simulation.totalInterestOverLife !== null
                    ? `${simulation.totalInterestOverLife.toLocaleString('fr-FR')} KMAD`
                    : 'Données manquantes'}
                </div>
                <div className="mt-1 text-[11px] font-mono text-[#737373]">
                  Pic service dette : {simulation.peakAnnualDebtService !== null ? simulation.peakAnnualDebtService.toLocaleString('fr-FR') : 'N/D'}
                </div>
              </div>

              <div className="border border-[#E5E5E5] bg-white p-4">
                <div className="text-xs text-[#525252]">Impact Levier post-émission</div>
                <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-[#000000]">
                  {simulation.postIssuanceLeverage !== null ? `${simulation.postIssuanceLeverage}x` : 'N/D'}
                </div>
                <div className="mt-1 text-[11px] font-mono text-[#737373]">
                  Couverture intérêts : {simulation.postIssuanceInterestCoverage !== null ? `${simulation.postIssuanceInterestCoverage}x` : 'N/D'}
                </div>
              </div>
            </div>
          )}

          {/* Editable Tranches Table */}
          <section className="border border-[#E5E5E5] bg-white">
            <div className="border-b border-[#E5E5E5] bg-[#F7F7F7] px-4 py-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#000000]">Éditeur de tranches ({tranches.length})</h2>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={handleAddTranche}
                  className="inline-flex items-center gap-1 border border-[#000000] bg-white px-3 py-1 text-xs font-medium text-[#000000] hover:bg-[#F7F7F7]"
                >
                  <Plus className="w-3.5 h-3.5" /> Ajouter tranche
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-[#525252]">
                    <th className="py-2 px-3">Libellé</th>
                    <th className="py-2 px-3">Profil</th>
                    <th className="py-2 px-3 text-right">Montant</th>
                    <th className="py-2 px-3 text-right">Maturité (ans)</th>
                    <th className="py-2 px-3 text-right">Différé (ans)</th>
                    <th className="py-2 px-3 text-right">Coupon (%)</th>
                    <th className="py-2 px-3 text-right">Frais (%)</th>
                    <th className="py-2 px-3 text-right">Suppr.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5]">
                  {tranches.map((t, idx) => (
                    <tr key={t.id}>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          aria-label={`Libellé tranche ${idx + 1}`}
                          value={t.label}
                          disabled={isReadOnly}
                          onChange={(e) => handleTrancheChange(idx, { label: e.target.value })}
                          className="border border-[#E5E5E5] px-2 py-1 min-w-[230px] w-full text-xs"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <select
                          aria-label={`Profil tranche ${idx + 1}`}
                          value={t.repaymentProfile}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleTrancheChange(idx, { repaymentProfile: e.target.value as BondTrancheInput['repaymentProfile'] })
                          }
                          className="border border-[#E5E5E5] bg-white px-2 py-1 text-xs"
                        >
                          <option value="BULLET">In Fine</option>
                          <option value="LINEAR_AMORTIZING">Amortissable</option>
                        </select>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          aria-label={`Montant tranche ${idx + 1}`}
                          value={t.amount}
                          disabled={isReadOnly}
                          onChange={(e) => handleTrancheChange(idx, { amount: Number(e.target.value) || 0 })}
                          className="border border-[#E5E5E5] px-2 py-1 w-24 text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          min={1}
                          max={30}
                          aria-label={`Maturité tranche ${idx + 1}`}
                          value={t.tenorYears}
                          disabled={isReadOnly}
                          onChange={(e) => handleTrancheChange(idx, { tenorYears: Math.max(1, Number(e.target.value) || 1) })}
                          className="border border-[#E5E5E5] px-2 py-1 w-16 text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          max={10}
                          aria-label={`Différé tranche ${idx + 1}`}
                          value={t.gracePeriodYears}
                          disabled={isReadOnly}
                          onChange={(e) => handleTrancheChange(idx, { gracePeriodYears: Math.max(0, Number(e.target.value) || 0) })}
                          className="border border-[#E5E5E5] px-2 py-1 w-16 text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          step="0.05"
                          placeholder="N/D"
                          aria-label={`Coupon tranche ${idx + 1}`}
                          value={t.couponRatePct ?? ''}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleTrancheChange(idx, {
                              couponRatePct: e.target.value.trim() === '' ? null : Number(e.target.value),
                            })
                          }
                          className="border border-[#E5E5E5] px-2 py-1 w-24 text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          step="0.05"
                          placeholder="N/D"
                          aria-label={`Frais tranche ${idx + 1}`}
                          value={t.upfrontFeePct ?? ''}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleTrancheChange(idx, {
                              upfrontFeePct: e.target.value.trim() === '' ? null : Number(e.target.value),
                            })
                          }
                          className="border border-[#E5E5E5] px-2 py-1 w-24 text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        {!isReadOnly && (
                          <button
                            type="button"
                            aria-label={`Supprimer ${t.label}`}
                            onClick={() => handleDeleteTranche(idx)}
                            className="p-1 text-[#525252] hover:text-[#000000]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Annual Debt Service Chart */}
          {simulation && simulation.annualSchedule.length > 0 && (
            <section className="border border-[#E5E5E5] bg-white p-4">
              <h2 className="text-sm font-semibold text-[#000000] mb-3">
                Échéancier annuel du service de la dette obligataire (Principal vs Intérêts)
              </h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={simulation.annualSchedule}>
                    <CartesianGrid stroke="#E5E5E5" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="year" stroke="#525252" fontSize={11} />
                    <YAxis stroke="#525252" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #000000', fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="principalRepayment" name="Remboursement Principal" stackId="a" fill="#000000" isAnimationActive={false} />
                    <Bar dataKey="interestPayment" name="Intérêts" stackId="a" fill="#A3A3A3" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
