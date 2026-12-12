import React, { useEffect, useState } from 'react';
import { ArrowRight, AlertTriangle, FileCheck2, Clock } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { Language } from '../../i18n/translations';
import type { UserRole } from '../../engine/types';

interface OverviewData {
  companies: Array<{ id: string; display_name: string; currency: string; is_demo: number }>;
  pendingDossiers: Array<{
    id: string;
    company_id: string;
    company_name: string;
    period_label: string;
    title: string;
    status: string;
    updated_at: string;
  }>;
  overdueActions: Array<{
    id: string;
    company_id: string;
    company_name: string;
    title_fr: string;
    title_en: string;
    title_ar: string;
    status: string;
    latest_assessment: string;
    due_date: string;
  }>;
  unreadNotifications: number;
  companySummaries: Array<{
    companyId: string;
    displayName: string;
    currency: string;
    isDemo: boolean;
    latestPeriod: string | null;
    revenue: number | null;
    ebitdaMarginPct: number | null;
    netDebtToEbitda: number | null;
    bfrDays: number | null;
    scenarioCount: number;
  }>;
}

export const OverviewView: React.FC<{
  selectedCompanyId: string;
  onSelectCompany: (id: string) => void;
  onNavigate: (tab: string) => void;
  userRole: UserRole;
  lang: Language;
}> = ({ selectedCompanyId, onSelectCompany, onNavigate, userRole, lang }) => {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isManager = userRole === 'SYSTEM_OWNER' || userRole === 'MANAGER';

  useEffect(() => {
    let active = true;
    setLoading(true);
    const query = !isManager && selectedCompanyId ? `?companyId=${encodeURIComponent(selectedCompanyId)}` : '';
    apiFetch<OverviewData>(`/overview${query}`)
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Erreur de chargement');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCompanyId, isManager]);

  if (loading) {
    return <div className="p-6 text-sm text-[#525252]">Chargement du tableau de bord…</div>;
  }

  if (error || !data) {
    return (
      <div className="p-6 border border-[#000000] bg-[#F7F7F7] text-sm text-[#000000]">
        {error || 'Données indisponibles.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E5E5] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#000000]">
            {isManager
              ? lang === 'en'
                ? 'Group Portfolio Overview'
                : lang === 'ar'
                ? 'نظرة عامة على محفظة المجموعة'
                : 'Vue d’ensemble du groupe & filiales'
              : lang === 'en'
              ? 'Client Company Workspace'
              : lang === 'ar'
              ? 'مساحة الشركة العميلة'
              : 'Espace Entreprise — Synthèse'}
          </h1>
          <p className="mt-1 text-xs text-[#525252]">
            {lang === 'en'
              ? `${data.companySummaries.length} authorized entity(ies) · ${data.pendingDossiers.length} pending dossier(s) · ${data.overdueActions.length} action alert(s)`
              : lang === 'ar'
              ? `${data.companySummaries.length} كيان(ات) مرخصة · ${data.pendingDossiers.length} ملف(ات) قيد الانتظار · ${data.overdueActions.length} تنبيه(ات) خطط عمل`
              : `${data.companySummaries.length} entité(s) autorisée(s) · ${data.pendingDossiers.length} dossier(s) en attente · ${data.overdueActions.length} alerte(s) plan d’action`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('dossiers')}
            className="border border-[#000000] bg-[#000000] px-4 py-2 text-xs font-medium text-white hover:bg-[#171717] whitespace-nowrap shrink-0"
          >
            {isManager
              ? lang === 'en'
                ? 'Review Dossiers'
                : lang === 'ar'
                ? 'مراجعة الملفات'
                : 'Examiner les dossiers'
              : lang === 'en'
              ? 'Submit Dossier'
              : lang === 'ar'
              ? 'إيداع ملف'
              : 'Déposer un dossier'}
          </button>
        </div>
      </div>

      {/* Portfolio KPI Table */}
      <section className="border border-[#E5E5E5] bg-white">
        <div className="border-b border-[#E5E5E5] bg-[#F7F7F7] px-4 py-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#000000]">
            {lang === 'en'
              ? 'Approved Financial Baseline by Entity'
              : lang === 'ar'
              ? 'الأساس المالي المعتمد حسب الكيان'
              : 'Situation financière approuvée par entité'}
          </h2>
          <span className="text-xs text-[#737373]">
            {lang === 'en'
              ? 'Approved actuals · Units KMAD'
              : lang === 'ar'
              ? 'بيانات فعلية معتمدة · KMAD'
              : 'Données réelles approuvées · Unités KMAD'}
          </span>
        </div>

        {data.companySummaries.length === 0 ? (
          <div className="p-6 text-sm text-[#525252]">Aucune société configurée.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-xs font-medium text-[#525252]">
                  <th className="py-2.5 px-4 min-w-[190px]">{lang === 'en' ? 'Entity' : lang === 'ar' ? 'الكيان' : 'Entité'}</th>
                  <th className="py-2.5 px-4">{lang === 'en' ? 'Period' : lang === 'ar' ? 'الفترة' : 'Exercice'}</th>
                  <th className="py-2.5 px-4 text-end">{lang === 'en' ? 'Revenue' : lang === 'ar' ? 'الإيرادات' : 'CA (KMAD)'}</th>
                  <th className="py-2.5 px-4 text-end">{lang === 'en' ? 'EBITDA Margin' : lang === 'ar' ? 'هامش EBITDA' : 'Marge EBITDA'}</th>
                  <th className="py-2.5 px-4 text-end">{lang === 'en' ? 'Net Debt / EBITDA' : lang === 'ar' ? 'صافي الدين / EBITDA' : 'Dette nette / EBITDA'}</th>
                  <th className="py-2.5 px-4 text-end">{lang === 'en' ? 'NWC (days)' : lang === 'ar' ? 'رأس المال العامل (يوم)' : 'BFR (jours)'}</th>
                  <th className="py-2.5 px-4 text-end">{lang === 'en' ? 'Scenarios' : lang === 'ar' ? 'السيناريوهات' : 'Scénarios'}</th>
                  <th className="py-2.5 px-4 text-end">{lang === 'en' ? 'Action' : lang === 'ar' ? 'إجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5] text-sm">
                {data.companySummaries.map((c) => (
                  <tr
                    key={c.companyId}
                    className={`hover:bg-[#F7F7F7] ${selectedCompanyId === c.companyId ? 'bg-[#F7F7F7]' : ''}`}
                  >
                    <td className="py-3 px-4 font-medium text-[#171717] min-w-[190px]">
                      {c.displayName}
                      {c.isDemo && <span className="block text-[11px] font-normal text-[#737373]">DEMO DATA · {c.currency}</span>}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#525252]">{c.latestPeriod ?? '—'}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#171717]">
                      {c.revenue !== null ? c.revenue.toLocaleString('fr-FR') : 'N/D'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#171717]">
                      {c.ebitdaMarginPct !== null ? `${c.ebitdaMarginPct}%` : 'N/D'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#171717]">
                      {c.netDebtToEbitda !== null ? `${c.netDebtToEbitda}x` : 'N/D'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#171717]">
                      {c.bfrDays !== null ? `${c.bfrDays} j` : 'N/D'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#525252]">{c.scenarioCount}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectCompany(c.companyId);
                          onNavigate('analysis');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#000000] hover:underline whitespace-nowrap"
                      >
                        {lang === 'en' ? 'Analyze' : lang === 'ar' ? 'تحليل' : 'Analyser'} <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Two-column queues: Pending Dossiers & Action Monitoring */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="border border-[#E5E5E5] bg-white">
          <div className="border-b border-[#E5E5E5] bg-[#F7F7F7] px-4 py-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#000000] flex items-center gap-2">
              <FileCheck2 className="w-4 h-4" />
              {lang === 'en' ? 'Dossier Queue' : lang === 'ar' ? 'قائمة الملفات قيد المراجعة' : 'File d’attente des dossiers'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('dossiers')}
              className="text-xs font-medium text-[#171717] hover:underline"
            >
              {lang === 'en' ? 'View all' : lang === 'ar' ? 'عرض الكل' : 'Tout voir'}
            </button>
          </div>
          <div className="divide-y divide-[#E5E5E5]">
            {data.pendingDossiers.length === 0 ? (
              <div className="p-4 text-xs text-[#737373]">Aucun dossier en attente de validation.</div>
            ) : (
              data.pendingDossiers.map((d) => (
                <div key={d.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#171717] truncate">{d.title}</div>
                    <div className="mt-0.5 text-xs text-[#737373]">
                      {d.company_name} · {lang === 'en' ? 'Period' : lang === 'ar' ? 'الفترة' : 'Exercice'} {d.period_label} ·{' '}
                      {lang === 'en' ? 'Status' : lang === 'ar' ? 'الحالة' : 'Statut'} :{' '}
                      <span className="font-mono text-[#171717]">{d.status}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCompany(d.company_id);
                      onNavigate('dossiers');
                    }}
                    className="border border-[#E5E5E5] px-3 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7] whitespace-nowrap shrink-0"
                  >
                    {lang === 'en' ? 'Open' : lang === 'ar' ? 'فتح' : 'Ouvrir'}
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="border border-[#E5E5E5] bg-white">
          <div className="border-b border-[#E5E5E5] bg-[#F7F7F7] px-4 py-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#000000] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              {lang === 'en' ? 'Action Monitoring Alerts' : lang === 'ar' ? 'تنبيهات متابعة خطط العمل' : 'Suivi des plans d’action & écarts'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('actions')}
              className="text-xs font-medium text-[#171717] hover:underline"
            >
              {lang === 'en' ? 'View all' : lang === 'ar' ? 'عرض الكل' : 'Tout voir'}
            </button>
          </div>
          <div className="divide-y divide-[#E5E5E5]">
            {data.overdueActions.length === 0 ? (
              <div className="p-4 text-xs text-[#737373]">Aucune alerte critique sur les plans d’action.</div>
            ) : (
              data.overdueActions.map((a) => (
                <div key={a.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#171717] truncate">
                      {lang === 'en' ? a.title_en : lang === 'ar' ? a.title_ar : a.title_fr}
                    </div>
                    <div className="mt-0.5 text-xs text-[#737373] flex items-center gap-2">
                      <span>{a.company_name}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[#171717]">{a.latest_assessment}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Clock className="w-3 h-3" /> {a.due_date}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCompany(a.company_id);
                      onNavigate('actions');
                    }}
                    className="border border-[#E5E5E5] px-3 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7] whitespace-nowrap shrink-0"
                  >
                    {lang === 'en' ? 'Review' : lang === 'ar' ? 'تحقق' : 'Vérifier'}
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
