import React, { useCallback, useEffect, useState } from 'react';
import { Upload, FileText, CheckCircle2, AlertCircle, Download, Play, Edit3 } from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';
import type { Language } from '../../i18n/translations';
import type { DossierStatus, UserRole } from '../../engine/types';

interface DossierSummary {
  id: string;
  company_id: string;
  company_name: string;
  period_label: string;
  title: string;
  status: DossierStatus;
  version_number: number;
  manager_comment: string;
  checklist_json: string;
  updated_at: string;
}

interface DocumentRow {
  id: string;
  file_name: string;
  size_bytes: number;
  sha256_hash: string;
  page_count: number;
  extraction_status: string;
  ocr_required: number;
  raw_text_excerpt: string;
  created_at: string;
}

interface ExtractedValueRow {
  id: string;
  document_id: string;
  file_name: string;
  fact_code: string;
  source_label: string;
  raw_text: string;
  normalized_value: number | null;
  currency: string;
  unit: string;
  page_number: number;
  extraction_method: string;
  confidence: number;
  validation_status: string;
}

export const DossiersView: React.FC<{
  selectedCompanyId: string;
  userRole: UserRole;
  lang: Language;
  onDiagnosisCompleted: () => void;
}> = ({ selectedCompanyId, userRole, onDiagnosisCompleted }) => {
  const [dossiers, setDossiers] = useState<DossierSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    dossier: DossierSummary;
    documents: DocumentRow[];
    extractedValues: ExtractedValueRow[];
    versions: Array<{ id: string; version_number: number; status: string; actor_name: string; comment: string; created_at: string }>;
  } | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newPeriod, setNewPeriod] = useState('2026');
  const [creating, setCreating] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [editingValId, setEditingValId] = useState<string | null>(null);
  const [editValueText, setEditValueText] = useState('');
  const [editReason, setEditReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const isManager = userRole === 'SYSTEM_OWNER' || userRole === 'MANAGER';
  const isReadOnly = userRole === 'CLIENT_VIEWER' || userRole === 'AUDITOR';

  const loadDossiers = useCallback(async () => {
    if (!selectedCompanyId) return;
    const res = await apiFetch<{ dossiers: DossierSummary[] }>(`/dossiers?companyId=${encodeURIComponent(selectedCompanyId)}`);
    setDossiers(res.dossiers);
    if (res.dossiers.length > 0 && (!activeId || !res.dossiers.some((d) => d.id === activeId))) {
      setActiveId(res.dossiers[0].id);
    } else if (res.dossiers.length === 0) {
      setActiveId(null);
      setDetail(null);
    }
  }, [selectedCompanyId, activeId]);

  const loadDetail = useCallback(async (dossierId: string) => {
    const res = await apiFetch<NonNullable<typeof detail>>(`/dossiers/${dossierId}`);
    setDetail(res);
  }, []);

  useEffect(() => {
    loadDossiers().catch((e) => setFeedback({ type: 'err', msg: e.message }));
  }, [loadDossiers]);

  useEffect(() => {
    if (activeId) {
      loadDetail(activeId).catch((e) => setFeedback({ type: 'err', msg: e.message }));
    }
  }, [activeId, loadDetail]);

  const handleCreateDossier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newPeriod.trim()) return;
    setCreating(true);
    setFeedback(null);
    try {
      const created = await apiFetch<DossierSummary>('/dossiers', {
        method: 'POST',
        body: JSON.stringify({ companyId: selectedCompanyId, periodLabel: newPeriod.trim(), title: newTitle.trim() }),
      });
      setNewTitle('');
      await loadDossiers();
      setActiveId(created.id);
      setFeedback({ type: 'ok', msg: 'Dossier créé en brouillon (DRAFT).' });
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Erreur création' });
    } finally {
      setCreating(false);
    }
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !activeId) return;
    setUploading(true);
    setFeedback(null);
    try {
      const form = new FormData();
      Array.from(files).forEach((f) => form.append('files', f));
      await apiFetch(`/dossiers/${activeId}/upload`, { method: 'POST', body: form });
      await loadDetail(activeId);
      await loadDossiers();
      setFeedback({ type: 'ok', msg: `${files.length} document(s) téléversé(s) et analysé(s) avec traçabilité de page.` });
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Erreur upload' });
    } finally {
      setUploading(false);
    }
  };

  const handleTransition = async (targetStatus: DossierStatus) => {
    if (!activeId) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/dossiers/${activeId}/transition`, {
        method: 'POST',
        body: JSON.stringify({ targetStatus, comment: commentInput.trim() || undefined }),
      });
      setCommentInput('');
      await loadDetail(activeId);
      await loadDossiers();
      setFeedback({ type: 'ok', msg: `Statut du dossier mis à jour : ${targetStatus}.` });
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Transition refusée' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleChecklist = async (itemId: string) => {
    if (!detail || !isManager) return;
    const list = JSON.parse(detail.dossier.checklist_json || '[]') as Array<{ id: string; label: string; checked: boolean }>;
    const updated = list.map((it) => (it.id === itemId ? { ...it, checked: !it.checked } : it));
    await apiFetch(`/dossiers/${detail.dossier.id}/checklist`, {
      method: 'PATCH',
      body: JSON.stringify({ checklist: updated }),
    });
    await loadDetail(detail.dossier.id);
  };

  const handleLaunchDiagnosis = async () => {
    if (!activeId) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ scenarioCount: number; findings: unknown[] }>(`/dossiers/${activeId}/launch-diagnosis`, {
        method: 'POST',
      });
      await loadDetail(activeId);
      await loadDossiers();
      onDiagnosisCompleted();
      setFeedback({
        type: 'ok',
        msg: `Diagnostic terminé : indicateurs calculés, ${res.findings.length} constat(s) et ${res.scenarioCount} scénarios générés.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Erreur diagnostic' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveCorrection = async (evId: string) => {
    setActionBusy(true);
    setFeedback(null);
    try {
      const numeric = editValueText.trim() === '' ? null : Number(editValueText.trim());
      if (editValueText.trim() !== '' && !Number.isFinite(numeric)) {
        setFeedback({ type: 'err', msg: 'Veuillez saisir un nombre valide.' });
        setActionBusy(false);
        return;
      }
      await apiFetch(`/extracted-values/${evId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          normalizedValue: numeric,
          reason: editReason.trim() || 'Correction manuelle vérifiée',
          validationStatus: 'VERIFIED',
        }),
      });
      setEditingValId(null);
      setEditReason('');
      if (activeId) await loadDetail(activeId);
      setFeedback({ type: 'ok', msg: 'Valeur corrigée et historisée dans le journal d’audit.' });
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Erreur correction' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleDownloadDoc = async (doc: DocumentRow) => {
    const token = getAuthToken();
    const res = await fetch(`/api/v1/documents/${doc.id}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      setFeedback({ type: 'err', msg: 'Fichier de démonstration non présent sur disque (uploadez un fichier réel pour tester le téléchargement).' });
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.file_name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const checklist = detail ? (JSON.parse(detail.dossier.checklist_json || '[]') as Array<{ id: string; label: string; checked: boolean }>) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E5E5] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#000000]">Dossiers & Extraction Traçable</h1>
          <p className="mt-1 text-xs text-[#525252]">
            Workflow contrôlé : Brouillon → Soumis → Validation Manager → Lancement Diagnostic → Révision des champs extraits
          </p>
        </div>

        {!isReadOnly && (
          <form onSubmit={handleCreateDossier} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              aria-label="Titre du dossier"
              placeholder="Ex: États Financiers T1 2026"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="border border-[#E5E5E5] px-3 py-1.5 text-xs text-[#171717] w-56 focus:border-[#000000] focus:outline-none"
              required
            />
            <input
              type="text"
              aria-label="Exercice"
              placeholder="2026"
              value={newPeriod}
              onChange={(e) => setNewPeriod(e.target.value)}
              className="border border-[#E5E5E5] px-3 py-1.5 text-xs font-mono text-[#171717] w-20 focus:border-[#000000] focus:outline-none"
              required
            />
            <button
              type="submit"
              disabled={creating}
              className="bg-[#000000] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#171717] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {creating ? 'Création…' : 'Nouveau dossier'}
            </button>
          </form>
        )}
      </div>

      {feedback && (
        <div
          role="status"
          className={`border px-4 py-2.5 text-xs flex items-center gap-2 ${
            feedback.type === 'err' ? 'border-[#000000] bg-[#111111] text-white' : 'border-[#E5E5E5] bg-[#F7F7F7] text-[#171717]'
          }`}
        >
          {feedback.type === 'err' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{feedback.msg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Dossier List */}
        <aside className="lg:col-span-4 border border-[#E5E5E5] bg-white self-start">
          <div className="border-b border-[#E5E5E5] bg-[#F7F7F7] px-4 py-3 text-xs font-semibold text-[#000000]">
            Dossiers ({dossiers.length})
          </div>
          <div className="divide-y divide-[#E5E5E5]">
            {dossiers.length === 0 ? (
              <div className="p-4 text-xs text-[#737373]">Aucun dossier pour cette société. Créez-en un ci-dessus.</div>
            ) : (
              dossiers.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setActiveId(d.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    activeId === d.id ? 'bg-[#F7F7F7]' : 'bg-white hover:bg-[#F7F7F7]'
                  }`}
                >
                  <div className="text-sm font-medium text-[#000000]">{d.title}</div>
                  <div className="mt-1 text-xs text-[#525252] flex items-center gap-2">
                    <span className="font-mono">{d.period_label}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[#000000]">v{d.version_number}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#171717]">{d.status}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>

        {/* Right Dossier Workspace */}
        <div className="lg:col-span-8 space-y-6">
          {!detail ? (
            <div className="border border-[#E5E5E5] p-8 text-center text-sm text-[#525252]">
              Sélectionnez un dossier pour consulter ses documents, son statut et les valeurs extraites.
            </div>
          ) : (
            <>
              {/* Status & Actions Header */}
              <section className="border border-[#E5E5E5] bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="text-xs text-[#737373]">
                      {detail.dossier.company_name} · Exercice {detail.dossier.period_label} · Version {detail.dossier.version_number}
                    </div>
                    <h2 className="mt-1 text-lg font-bold text-[#000000]">{detail.dossier.title}</h2>
                    {detail.dossier.manager_comment && (
                      <p className="mt-2 text-xs text-[#525252] border-t border-[#E5E5E5] pt-2">
                        Commentaire manager : {detail.dossier.manager_comment}
                      </p>
                    )}
                  </div>

                  <div className="font-mono text-xs font-semibold border border-[#000000] px-3 py-1 text-[#000000]">
                    {detail.dossier.status}
                  </div>
                </div>

                {/* Upload dropzone */}
                {!isReadOnly && (
                  <div className="border border-dashed border-[#525252] bg-[#F7F7F7] p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="text-xs text-[#171717]">
                      <div className="font-medium flex items-center gap-1.5">
                        <Upload className="w-4 h-4" /> Téléverser états financiers (PDF, XLSX, CSV)
                      </div>
                      <div className="text-[#737373] mt-0.5">
                        Extraction automatique par page · détection OCR si PDF numérisé · conservation des versions
                      </div>
                    </div>
                    <label className="cursor-pointer bg-[#000000] px-4 py-2 text-xs font-medium text-white hover:bg-[#171717] whitespace-nowrap shrink-0">
                      {uploading ? 'Analyse en cours…' : 'Choisir des fichiers'}
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.xlsx,.xls,.csv,.docx,.txt"
                        className="sr-only"
                        disabled={uploading}
                        onChange={(e) => handleUploadFiles(e.target.files)}
                      />
                    </label>
                  </div>
                )}

                {/* Manager Review Checklist */}
                <div className="border-t border-[#E5E5E5] pt-4">
                  <div className="text-xs font-semibold text-[#000000] mb-2">Checklist de conformité du dossier</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {checklist.map((item) => (
                      <label
                        key={item.id}
                        className="flex items-center gap-2 text-xs text-[#171717] border border-[#E5E5E5] px-3 py-2 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={item.checked}
                          disabled={!isManager}
                          onChange={() => handleToggleChecklist(item.id)}
                          className="accent-[#000000]"
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Workflow Transition Controls */}
                {!isReadOnly && (
                  <div className="border-t border-[#E5E5E5] pt-4 space-y-3">
                    {isManager && (
                      <input
                        type="text"
                        aria-label="Commentaire de validation"
                        placeholder="Commentaire ou motif de correction pour le client…"
                        value={commentInput}
                        onChange={(e) => setCommentInput(e.target.value)}
                        className="w-full border border-[#E5E5E5] px-3 py-2 text-xs text-[#171717] focus:border-[#000000] focus:outline-none"
                      />
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      {(detail.dossier.status === 'DRAFT' || detail.dossier.status === 'NEEDS_CORRECTION') && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleTransition('SUBMITTED')}
                          className="bg-[#000000] px-4 py-2 text-xs font-medium text-white hover:bg-[#171717] disabled:opacity-50"
                        >
                          Soumettre au manager
                        </button>
                      )}

                      {isManager && (detail.dossier.status === 'SUBMITTED' || detail.dossier.status === 'UNDER_REVIEW') && (
                        <>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleTransition('APPROVED')}
                            className="bg-[#000000] px-4 py-2 text-xs font-medium text-white hover:bg-[#171717] disabled:opacity-50"
                          >
                            Approuver le dossier
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleTransition('NEEDS_CORRECTION')}
                            className="border border-[#000000] bg-white px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#F7F7F7] disabled:opacity-50"
                          >
                            Demander correction
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleTransition('REJECTED')}
                            className="border border-[#E5E5E5] bg-white px-4 py-2 text-xs font-medium text-[#525252] hover:bg-[#F7F7F7] disabled:opacity-50"
                          >
                            Rejeter
                          </button>
                        </>
                      )}

                      {(detail.dossier.status === 'APPROVED' ||
                        detail.dossier.status === 'COMPLETED' ||
                        detail.dossier.status === 'FAILED') && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={handleLaunchDiagnosis}
                          className="inline-flex items-center gap-1.5 bg-[#000000] px-4 py-2 text-xs font-medium text-white hover:bg-[#171717] disabled:opacity-50"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Lancer le diagnostic automatisé
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* Uploaded Documents */}
              <section className="border border-[#E5E5E5] bg-white">
                <div className="border-b border-[#E5E5E5] bg-[#F7F7F7] px-4 py-3 text-xs font-semibold text-[#000000]">
                  Documents sources ({detail.documents.length})
                </div>
                <div className="divide-y divide-[#E5E5E5]">
                  {detail.documents.length === 0 ? (
                    <div className="p-4 text-xs text-[#737373]">Aucun document déposé sur ce dossier.</div>
                  ) : (
                    detail.documents.map((doc) => (
                      <div key={doc.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#171717] flex items-center gap-2">
                            <FileText className="w-4 h-4 shrink-0" />
                            <span className="truncate">{doc.file_name}</span>
                          </div>
                          <div className="mt-1 text-xs text-[#737373] font-mono">
                            {doc.page_count} page(s) · {Math.round(doc.size_bytes / 1024)} Ko · {doc.extraction_status} · SHA-256:{' '}
                            {doc.sha256_hash.slice(0, 12)}…
                          </div>
                          {doc.ocr_required === 1 && (
                            <div className="mt-1 text-xs text-[#000000] font-medium">
                              Page numérisée détectée — OCR local requis ou saisie manuelle vérifiée.
                            </div>
                          )}
                          {doc.raw_text_excerpt && (
                            <div className="mt-1 text-xs text-[#525252] line-clamp-2">{doc.raw_text_excerpt}</div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownloadDoc(doc)}
                          className="inline-flex items-center gap-1 border border-[#E5E5E5] px-3 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7] whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" /> Télécharger
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* Provenance-Aware Extraction Review Table */}
              <section className="border border-[#E5E5E5] bg-white">
                <div className="border-b border-[#E5E5E5] bg-[#F7F7F7] px-4 py-3 flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#000000]">
                    Révision des données extraites & traçabilité PDF ({detail.extractedValues.length})
                  </h3>
                  <span className="text-[11px] text-[#737373]">Correction historisée sans écrasement silencieux</span>
                </div>

                {detail.extractedValues.length === 0 ? (
                  <div className="p-4 text-xs text-[#737373]">
                    Aucune valeur financière structurée extraite pour le moment.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-[11px] font-medium text-[#525252]">
                          <th className="py-2 px-3">Rubrique</th>
                          <th className="py-2 px-3">Source & Page</th>
                          <th className="py-2 px-3">Méthode</th>
                          <th className="py-2 px-3 text-right">Confiance</th>
                          <th className="py-2 px-3 text-right">Valeur normalisée</th>
                          <th className="py-2 px-3">Statut</th>
                          <th className="py-2 px-3 text-right">Éditer</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E5E5] text-xs">
                        {detail.extractedValues.map((ev) => (
                          <tr key={ev.id} className="hover:bg-[#F7F7F7]">
                            <td className="py-2.5 px-3">
                              <div className="font-mono font-medium text-[#000000]">{ev.fact_code}</div>
                              <div className="text-[11px] text-[#737373] truncate max-w-[180px]">{ev.source_label}</div>
                            </td>
                            <td className="py-2.5 px-3 text-[#525252]">
                              <div className="truncate max-w-[140px]">{ev.file_name}</div>
                              <div className="font-mono text-[11px] text-[#171717]">Page {ev.page_number}</div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-[#525252]">{ev.extraction_method}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {Math.round(ev.confidence * 100)}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-[#000000]">
                              {editingValId === ev.id ? (
                                <div className="flex flex-col items-end gap-1">
                                  <input
                                    type="text"
                                    aria-label={`Nouvelle valeur pour ${ev.fact_code}`}
                                    value={editValueText}
                                    onChange={(e) => setEditValueText(e.target.value)}
                                    className="w-28 border border-[#000000] px-2 py-1 text-right text-xs font-mono"
                                  />
                                  <input
                                    type="text"
                                    aria-label="Motif de correction"
                                    placeholder="Motif…"
                                    value={editReason}
                                    onChange={(e) => setEditReason(e.target.value)}
                                    className="w-36 border border-[#E5E5E5] px-2 py-1 text-xs"
                                  />
                                </div>
                              ) : ev.normalized_value !== null ? (
                                `${ev.normalized_value.toLocaleString('fr-FR')} ${ev.unit}`
                              ) : (
                                'N/D'
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px]">{ev.validation_status}</td>
                            <td className="py-2.5 px-3 text-right">
                              {!isReadOnly &&
                                (editingValId === ev.id ? (
                                  <div className="flex items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleSaveCorrection(ev.id)}
                                      className="bg-[#000000] px-2 py-1 text-[11px] text-white"
                                    >
                                      OK
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingValId(null)}
                                      className="border border-[#E5E5E5] px-2 py-1 text-[11px]"
                                    >
                                      Annuler
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`Corriger ${ev.fact_code}`}
                                    onClick={() => {
                                      setEditingValId(ev.id);
                                      setEditValueText(ev.normalized_value !== null ? String(ev.normalized_value) : '');
                                    }}
                                    className="inline-flex items-center gap-1 border border-[#E5E5E5] px-2 py-1 text-[11px] hover:bg-white"
                                  >
                                    <Edit3 className="w-3 h-3" /> Corriger
                                  </button>
                                ))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
