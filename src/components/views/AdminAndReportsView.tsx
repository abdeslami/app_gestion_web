import React, { useCallback, useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Download, HardDriveDownload, RotateCcw, Bell, Building2, UserPlus } from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';
import type { Language } from '../../i18n/translations';
import type { UserRole } from '../../engine/types';

export const CompaniesView: React.FC<{
  userRole: UserRole;
  onRefreshCompanies: () => void;
}> = ({ userRole, onRefreshCompanies }) => {
  const [companies, setCompanies] = useState<
    Array<{ id: string; legal_name: string; display_name: string; company_code: string; country: string; currency: string; sector: string; is_demo: number }>
  >([]);
  const [legalName, setLegalName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [companyCode, setCompanyCode] = useState('');
  const [sector, setSector] = useState('Industrie');
  const [currency, setCurrency] = useState('MAD');
  const [feedback, setFeedback] = useState<string | null>(null);

  const isManager = userRole === 'SYSTEM_OWNER' || userRole === 'MANAGER';

  const load = useCallback(async () => {
    const res = await apiFetch<{ companies: typeof companies }>('/companies');
    setCompanies(res.companies);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!legalName.trim() || !displayName.trim() || !companyCode.trim()) return;
    await apiFetch('/companies', {
      method: 'POST',
      body: JSON.stringify({ legalName, displayName, companyCode, sector, currency }),
    });
    setLegalName('');
    setDisplayName('');
    setCompanyCode('');
    setFeedback('Société ajoutée au périmètre du groupe.');
    await load();
    onRefreshCompanies();
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E5E5] pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[#000000]">Sociétés & Filiales du Groupe</h1>
        <p className="mt-1 text-xs text-[#525252]">Périmètre cloisonné par entité légale et devise de reporting</p>
      </div>

      {feedback && <div className="border border-[#E5E5E5] bg-[#F7F7F7] px-4 py-2 text-xs">{feedback}</div>}

      {isManager && (
        <form onSubmit={handleCreate} className="border border-[#E5E5E5] bg-[#F7F7F7] p-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div>
            <label htmlFor="comp-legal" className="block text-[11px] font-medium mb-1">Raison sociale</label>
            <input id="comp-legal" value={legalName} onChange={(e) => setLegalName(e.target.value)} className="w-full border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs" required />
          </div>
          <div>
            <label htmlFor="comp-disp" className="block text-[11px] font-medium mb-1">Nom d’affichage</label>
            <input id="comp-disp" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs" required />
          </div>
          <div>
            <label htmlFor="comp-code" className="block text-[11px] font-medium mb-1">Code entité</label>
            <input id="comp-code" value={companyCode} onChange={(e) => setCompanyCode(e.target.value)} placeholder="ENT-04" className="w-full border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs font-mono" required />
          </div>
          <div>
            <label htmlFor="comp-cur" className="block text-[11px] font-medium mb-1">Secteur / Devise</label>
            <div className="flex gap-1">
              <input value={sector} onChange={(e) => setSector(e.target.value)} className="w-2/3 border border-[#E5E5E5] bg-white px-2 py-1.5 text-xs" />
              <input value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-1/3 border border-[#E5E5E5] bg-white px-2 py-1.5 text-xs font-mono" />
            </div>
          </div>
          <button type="submit" className="bg-[#000000] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#171717]">
            Ajouter filiale
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {companies.map((c) => (
          <div key={c.id} className="border border-[#E5E5E5] bg-white p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono text-[#737373]">
              <span>{c.company_code}</span>
              <span>{c.country} · {c.currency}</span>
            </div>
            <h2 className="text-sm font-bold text-[#000000] flex items-center gap-2">
              <Building2 className="w-4 h-4 shrink-0" /> {c.display_name}
            </h2>
            <div className="text-xs text-[#525252]">{c.legal_name} · {c.sector}</div>
            {c.is_demo === 1 && <div className="text-[11px] font-mono text-[#737373]">SYNTHETIC DEMO DATA</div>}
          </div>
        ))}
      </div>
    </div>
  );
};

export const ReportsView: React.FC<{ selectedCompanyId: string; companyName: string }> = ({
  selectedCompanyId,
  companyName,
}) => {
  const [busy, setBusy] = useState(false);

  const downloadEndpoint = async (format: 'xlsx' | 'csv') => {
    setBusy(true);
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/v1/reports/${selectedCompanyId}/export?format=${format}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rapport_${selectedCompanyId}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  };

  const downloadPdf = async () => {
    setBusy(true);
    try {
      const json = await apiFetch<{
        company: { display_name: string; currency: string };
        period: string;
        generatedAt: string;
        indicators: Array<{ code: string; version: string; value: number | null; unit: string; status: string }>;
        scenarios: Array<{ name_fr: string; severity: string; overall_rank_score: number }>;
        actions: Array<{ title_fr: string; status: string; latest_assessment: string }>;
      }>(`/reports/${selectedCompanyId}/export?format=json`);

      const doc = new jsPDF();
      doc.setFontSize(15);
      doc.text(`Rapport d'Intelligence Financiere - ${json.company.display_name}`, 14, 18);
      doc.setFontSize(9);
      doc.text(`Exercice: ${json.period} | Genere le: ${json.generatedAt} | Devise: ${json.company.currency}`, 14, 25);

      doc.setFontSize(11);
      doc.text('1. Indicateurs Financiers (REEL APPROUVE)', 14, 35);
      let y = 42;
      doc.setFontSize(9);
      for (const ind of json.indicators.slice(0, 14)) {
        doc.text(`${ind.code} (v${ind.version}): ${ind.value ?? 'N/D'} ${ind.unit} [${ind.status}]`, 14, y);
        y += 5;
      }

      y += 6;
      doc.setFontSize(11);
      doc.text('2. Scenarios Prioritaires (SIMULATION CONDITIONNELLE)', 14, y);
      y += 7;
      doc.setFontSize(9);
      for (const sc of json.scenarios.slice(0, 8)) {
        if (y > 275) {
          doc.addPage();
          y = 20;
        }
        doc.text(`[${sc.severity}] ${sc.name_fr.slice(0, 68)} (Score ${sc.overall_rank_score})`, 14, y);
        y += 5;
      }

      y += 6;
      doc.setFontSize(11);
      doc.text('3. Suivi des Plans d Action', 14, y);
      y += 7;
      doc.setFontSize(9);
      for (const ac of json.actions.slice(0, 6)) {
        doc.text(`${ac.title_fr.slice(0, 65)} - ${ac.status} (${ac.latest_assessment})`, 14, y);
        y += 5;
      }

      doc.save(`rapport_${json.period}.pdf`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E5E5] pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[#000000]">Rapports & Exports</h1>
        <p className="mt-1 text-xs text-[#525252]">
          Entité active : {companyName} · Distinction explicite entre chiffres réels approuvés et simulations conditionnelles
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="border border-[#E5E5E5] bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#000000]">Classeur Excel (XLSX)</h2>
          <p className="text-xs text-[#525252]">
            Contient 3 onglets séparés : Indicateurs Réels Approuvés, Scénarios Conditionnels et Suivi des Actions.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => downloadEndpoint('xlsx')}
            className="inline-flex items-center gap-1.5 bg-[#000000] px-4 py-2 text-xs font-medium text-white hover:bg-[#171717]"
          >
            <Download className="w-3.5 h-3.5" /> Exporter XLSX
          </button>
        </div>

        <div className="border border-[#E5E5E5] bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#000000]">Jeu de données CSV</h2>
          <p className="text-xs text-[#525252]">
            Export tabulaire UTF-8 des indicateurs calculés, versions de formules et écarts inter-périodes.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => downloadEndpoint('csv')}
            className="inline-flex items-center gap-1.5 border border-[#000000] bg-white px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#F7F7F7]"
          >
            <Download className="w-3.5 h-3.5" /> Exporter CSV
          </button>
        </div>

        <div className="border border-[#E5E5E5] bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#000000]">Rapport de Synthèse PDF</h2>
          <p className="text-xs text-[#525252]">
            Généré localement sans appel réseau externe. Inclut horodatage, versions et avertissements méthodologiques.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={downloadPdf}
            className="inline-flex items-center gap-1.5 border border-[#000000] bg-white px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#F7F7F7]"
          >
            <Download className="w-3.5 h-3.5" /> Exporter PDF
          </button>
        </div>
      </div>
    </div>
  );
};

export const NotificationsView: React.FC<{ lang: Language; onNavigate: (tab: string) => void; onReadUpdate: () => void }> = ({
  lang,
  onNavigate,
  onReadUpdate,
}) => {
  const [items, setItems] = useState<
    Array<{ id: string; severity: string; title_fr: string; title_en: string; title_ar: string; body_fr: string; body_en: string; body_ar: string; target_tab: string; is_read: number; created_at: string }>
  >([]);

  const load = useCallback(async () => {
    const res = await apiFetch<{ notifications: typeof items }>('/notifications');
    setItems(res.notifications);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id: string, tab: string) => {
    await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
    await load();
    onReadUpdate();
    onNavigate(tab);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E5E5] pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[#000000] flex items-center gap-2">
          <Bell className="w-5 h-5" /> Notifications locales
        </h1>
      </div>

      <div className="border border-[#E5E5E5] bg-white divide-y divide-[#E5E5E5]">
        {items.length === 0 ? (
          <div className="p-6 text-xs text-[#737373]">Aucune notification enregistrée.</div>
        ) : (
          items.map((n) => (
            <div key={n.id} className={`p-4 flex items-center justify-between gap-4 ${n.is_read === 0 ? 'bg-[#F7F7F7]' : 'bg-white'}`}>
              <div>
                <div className="text-xs font-mono text-[#525252]">
                  [{n.severity}] · {new Date(n.created_at).toLocaleString()} {n.is_read === 0 ? '· NON LU' : ''}
                </div>
                <div className="text-sm font-semibold text-[#000000] mt-0.5">
                  {lang === 'en' ? n.title_en : lang === 'ar' ? n.title_ar : n.title_fr}
                </div>
                <div className="text-xs text-[#525252] mt-0.5">
                  {lang === 'en' ? n.body_en : lang === 'ar' ? n.body_ar : n.body_fr}
                </div>
              </div>
              <button
                type="button"
                onClick={() => markRead(n.id, n.target_tab)}
                className="border border-[#000000] px-3 py-1.5 text-xs font-medium text-[#000000] hover:bg-white whitespace-nowrap shrink-0"
              >
                Ouvrir
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const UsersAndAuditView: React.FC<{ mode: 'users' | 'audit' }> = ({ mode }) => {
  const [users, setUsers] = useState<Array<{ id: string; email: string; full_name: string; role: string; created_at: string }>>([]);
  const [companies, setCompanies] = useState<Array<{ id: string; display_name: string }>>([]);
  const [events, setEvents] = useState<Array<{ id: string; actor_email: string; action: string; entity_type: string; details_json: string; created_at: string }>>([]);
  const [jobs, setJobs] = useState<Array<{ id: string; job_type: string; status: string; progress: number; created_at: string }>>([]);

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('CLIENT_ADMIN');
  const [companyId, setCompanyId] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (mode === 'users') {
      const [uRes, cRes] = await Promise.all([
        apiFetch<{ users: typeof users }>('/users'),
        apiFetch<{ companies: typeof companies }>('/companies'),
      ]);
      setUsers(uRes.users);
      setCompanies(cRes.companies);
      if (cRes.companies[0] && !companyId) setCompanyId(cRes.companies[0].id);
    } else {
      const aRes = await apiFetch<{ events: typeof events; jobs: typeof jobs }>('/audit');
      setEvents(aRes.events);
      setJobs(aRes.jobs);
    }
  }, [mode, companyId]);

  useEffect(() => {
    load();
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/users', {
        method: 'POST',
        body: JSON.stringify({
          email,
          fullName,
          password,
          role,
          companyIds: companyId ? [companyId] : [],
        }),
      });
      setEmail('');
      setFullName('');
      setPassword('');
      setFeedback('Utilisateur créé avec contrôle d’accès cloisonné.');
      await load();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erreur création utilisateur');
    }
  };

  if (mode === 'users') {
    return (
      <div className="space-y-6">
        <div className="border-b border-[#E5E5E5] pb-4">
          <h1 className="text-2xl font-bold tracking-tight text-[#000000]">Utilisateurs & Contrôle d’Accès (RBAC)</h1>
        </div>
        {feedback && <div className="border border-[#E5E5E5] bg-[#F7F7F7] px-4 py-2 text-xs">{feedback}</div>}

        <form onSubmit={handleCreateUser} className="border border-[#E5E5E5] bg-[#F7F7F7] p-4 grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div>
            <label htmlFor="u-name" className="block text-[11px] font-medium mb-1">Nom complet</label>
            <input id="u-name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs" required />
          </div>
          <div>
            <label htmlFor="u-email" className="block text-[11px] font-medium mb-1">E-mail</label>
            <input id="u-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs" required />
          </div>
          <div>
            <label htmlFor="u-pwd" className="block text-[11px] font-medium mb-1">Mot de passe (8+)</label>
            <input id="u-pwd" type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs" required />
          </div>
          <div>
            <label htmlFor="u-role" className="block text-[11px] font-medium mb-1">Rôle</label>
            <select id="u-role" value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="w-full border border-[#E5E5E5] bg-white px-2 py-1.5 text-xs">
              <option value="CLIENT_ADMIN">CLIENT_ADMIN</option>
              <option value="CLIENT_VIEWER">CLIENT_VIEWER</option>
              <option value="MANAGER">MANAGER</option>
              <option value="AUDITOR">AUDITOR</option>
            </select>
          </div>
          <div>
            <label htmlFor="u-comp" className="block text-[11px] font-medium mb-1">Société assignée</label>
            <select id="u-comp" value={companyId} onChange={(e) => setCompanyId(e.target.value)} className="w-full border border-[#E5E5E5] bg-white px-2 py-1.5 text-xs">
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.display_name}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="inline-flex items-center justify-center gap-1.5 bg-[#000000] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#171717]">
            <UserPlus className="w-3.5 h-3.5" /> Créer
          </button>
        </form>

        <div className="border border-[#E5E5E5] bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-[#525252]">
                <th className="py-2.5 px-4">Nom</th>
                <th className="py-2.5 px-4">E-mail</th>
                <th className="py-2.5 px-4">Rôle</th>
                <th className="py-2.5 px-4">Créé le</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5]">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 px-4 font-medium text-[#000000]">{u.full_name}</td>
                  <td className="py-2.5 px-4 font-mono">{u.email}</td>
                  <td className="py-2.5 px-4 font-mono">{u.role}</td>
                  <td className="py-2.5 px-4 font-mono text-[#737373]">{new Date(u.created_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E5E5] pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[#000000]">Journal d’Audit & Tâches Persistantes</h1>
      </div>

      {jobs.length > 0 && (
        <section className="border border-[#E5E5E5] bg-white p-4">
          <h2 className="text-xs font-semibold text-[#000000] mb-2">Traitements en arrière-plan ({jobs.length})</h2>
          <div className="space-y-1 text-xs font-mono">
            {jobs.slice(0, 6).map((j) => (
              <div key={j.id} className="flex justify-between border-b border-[#E5E5E5] py-1.5">
                <span>{j.job_type}</span>
                <span>{j.status} ({j.progress}%) · {new Date(j.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="border border-[#E5E5E5] bg-white overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-[#525252]">
              <th className="py-2 px-3">Horodatage</th>
              <th className="py-2 px-3">Acteur</th>
              <th className="py-2 px-3">Action</th>
              <th className="py-2 px-3">Entité</th>
              <th className="py-2 px-3">Détails</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E5E5]">
            {events.map((ev) => (
              <tr key={ev.id}>
                <td className="py-2 px-3 font-mono text-[11px] text-[#525252]">{new Date(ev.created_at).toLocaleString()}</td>
                <td className="py-2 px-3 font-mono">{ev.actor_email ?? 'system'}</td>
                <td className="py-2 px-3 font-mono font-semibold text-[#000000]">{ev.action}</td>
                <td className="py-2 px-3 font-mono">{ev.entity_type}</td>
                <td className="py-2 px-3 font-mono text-[11px] text-[#525252] truncate max-w-xs">{ev.details_json}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
};

export const SettingsAndBackupsView: React.FC<{
  userRole: UserRole;
  onSettingsChanged: () => void;
}> = ({ userRole, onSettingsChanged }) => {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [backups, setBackups] = useState<Array<{ id: string; file_name: string; size_bytes: number; sha256_hash: string; created_by: string; created_at: string }>>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isOwner = userRole === 'SYSTEM_OWNER';

  const load = useCallback(async () => {
    const [sRes, bRes] = await Promise.all([
      apiFetch<{ settings: Record<string, string>; geminiConfigured: boolean }>('/system/settings'),
      apiFetch<{ backups: typeof backups }>('/system/backups'),
    ]);
    setSettings(sRes.settings);
    setGeminiConfigured(sRes.geminiConfigured);
    setBackups(bRes.backups);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/system/settings', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    });
    setFeedback('Paramètres système mis à jour.');
    onSettingsChanged();
  };

  const handleCreateBackup = async () => {
    await apiFetch('/system/backups', { method: 'POST' });
    setFeedback('Sauvegarde locale SQLite + documents générée avec empreinte SHA-256.');
    await load();
  };

  const handleRestoreBackup = async (id: string) => {
    await apiFetch(`/system/backups/${id}/restore`, { method: 'POST' });
    setFeedback('Base SQLite et documents restaurés avec vérification SHA-256.');
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E5E5] pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[#000000]">Paramètres Système, IA Locale & Sauvegardes</h1>
      </div>

      {feedback && <div className="border border-[#E5E5E5] bg-[#F7F7F7] px-4 py-2 text-xs">{feedback}</div>}

      <form onSubmit={handleSaveSettings} className="border border-[#E5E5E5] bg-white p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#000000]">Architecture IA & Confidentialité Réseau</h2>

        <label className="flex items-center gap-2.5 text-xs text-[#171717] border border-[#E5E5E5] bg-[#F7F7F7] p-3 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.local_only_mode === 'true'}
            onChange={(e) => setSettings({ ...settings, local_only_mode: e.target.checked ? 'true' : 'false' })}
            className="accent-[#000000]"
          />
          <span>
            <strong>Mode Local Strict (Offline-First)</strong> — Bloque tout appel IA sortant vers Internet ; utilise le moteur déterministe local et Ollama sur l’hôte.
          </span>
        </label>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ollama-url" className="block text-xs font-medium mb-1">URL Serveur Ollama Local</label>
            <input
              id="ollama-url"
              value={settings.ollama_base_url ?? 'http://127.0.0.1:11434'}
              onChange={(e) => setSettings({ ...settings, ollama_base_url: e.target.value })}
              className="w-full border border-[#E5E5E5] px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label htmlFor="ollama-model" className="block text-xs font-medium mb-1">Modèle Local Sélectionné</label>
            <input
              id="ollama-model"
              value={settings.ollama_model ?? 'qwen2.5:7b-instruct'}
              onChange={(e) => setSettings({ ...settings, ollama_model: e.target.value })}
              className="w-full border border-[#E5E5E5] px-3 py-2 text-xs font-mono"
            />
          </div>
        </div>

        <div className="text-xs text-[#525252]">
          Passerelle Cloud optionnelle : {geminiConfigured ? 'Disponible côté serveur (activée uniquement si Mode Local Strict désactivé et opt-in explicite)' : 'Non configurée (fonctionnement 100% local)'}.
        </div>

        <button type="submit" className="bg-[#000000] px-4 py-2 text-xs font-medium text-white hover:bg-[#171717]">
          Enregistrer les paramètres
        </button>
      </form>

      <section className="border border-[#E5E5E5] bg-white p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#000000]">Sauvegardes & Restauration (SQLite + Documents)</h2>
            <p className="text-xs text-[#525252]">Inclut la base SQLite (WAL checkpoint) et les fichiers PDF déposés.</p>
          </div>
          <button
            type="button"
            onClick={handleCreateBackup}
            className="inline-flex items-center gap-1.5 bg-[#000000] px-4 py-2 text-xs font-medium text-white hover:bg-[#171717]"
          >
            <HardDriveDownload className="w-3.5 h-3.5" /> Créer sauvegarde
          </button>
        </div>

        <div className="divide-y divide-[#E5E5E5] border border-[#E5E5E5]">
          {backups.length === 0 ? (
            <div className="p-4 text-xs text-[#737373]">Aucune sauvegarde locale créée pour le moment.</div>
          ) : (
            backups.map((b) => (
              <div key={b.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-mono font-medium text-[#000000]">{b.file_name}</div>
                  <div className="text-[11px] font-mono text-[#737373]">
                    {Math.round(b.size_bytes / 1024)} Ko · SHA-256: {b.sha256_hash.slice(0, 16)}… · {b.created_by}
                  </div>
                </div>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => handleRestoreBackup(b.id)}
                    className="inline-flex items-center gap-1 border border-[#000000] px-3 py-1 text-xs font-medium text-[#000000] hover:bg-[#F7F7F7]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Restaurer
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
