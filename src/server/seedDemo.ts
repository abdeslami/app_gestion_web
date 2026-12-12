import crypto from 'node:crypto';
import { getDb } from './db';
import { hashPassword, logAudit } from './auth';
import { calculateIndicators, DEFAULT_FORMULA_CATALOG, detectFinancialFindings, checkFinancialDataQuality } from '../engine/financial';
import { generateAutonomousScenarios } from '../engine/scenario';

export function seedFormulaCatalog(): void {
  const db = getDb();
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO formula_versions
      (id, code, version, family, name_fr, name_en, name_ar, expression_text, unit, required_inputs_json, approval_status, accounting_note, approved_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const f of DEFAULT_FORMULA_CATALOG) {
    insert.run(
      crypto.randomUUID(),
      f.code,
      f.version,
      f.family,
      f.nameFr,
      f.nameEn,
      f.nameAr,
      f.expressionText,
      f.unit,
      JSON.stringify(f.requiredInputs),
      f.approvalStatus,
      f.accountingNote,
      f.approvalStatus === 'APPROVED' ? 'Default Approved Template' : null,
      now
    );
  }
}

export function seedDefaultSettings(): void {
  const db = getDb();
  const now = new Date().toISOString();
  const insert = db.prepare('INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)');
  insert.run('local_only_mode', 'true', now);
  insert.run('ai_provider', 'deterministic_or_ollama', now);
  insert.run('ollama_base_url', 'http://127.0.0.1:11434', now);
  insert.run('ollama_model', 'qwen2.5:7b-instruct', now);
  insert.run('default_language', 'fr', now);
  insert.run('timezone', 'Africa/Casablanca', now);
  insert.run('allow_client_launch_diagnosis', 'true', now);
  insert.run('max_upload_mb', '25', now);
}

export function seedSyntheticDemoData(params: {
  ownerUserId: string;
  ownerEmail: string;
  groupName: string;
  demoClientPassword: string;
}): void {
  const db = getDb();
  const now = new Date().toISOString();

  seedFormulaCatalog();
  seedDefaultSettings();

  const groupId = 'grp-demo-horizon';
  db.prepare('INSERT OR IGNORE INTO groups (id, name, description, created_at) VALUES (?, ?, ?, ?)').run(
    groupId,
    params.groupName || 'Groupe Horizon Industriel [DEMO DATA]',
    'Synthetic group hierarchy for demonstration purposes only (non-OCP sample data).',
    now
  );

  const companies = [
    {
      id: 'comp-demo-atlas',
      legal_name: 'Atlas Chimie & Engrais SA [DEMO DATA]',
      display_name: 'Atlas Chimie & Engrais [DEMO DATA]',
      code: 'DEMO-ACH-01',
      sector: 'Chimie & Procédés Industriels',
      currency: 'MAD',
    },
    {
      id: 'comp-demo-maghreb',
      legal_name: 'Maghreb Logistique Portuaire SAS [DEMO DATA]',
      display_name: 'Maghreb Logistique Portuaire [DEMO DATA]',
      code: 'DEMO-MLP-02',
      sector: 'Logistique & Manutention',
      currency: 'MAD',
    },
    {
      id: 'comp-demo-solaire',
      legal_name: 'Solaire Énergie Sud SA [DEMO DATA]',
      display_name: 'Solaire Énergie Sud [DEMO DATA]',
      code: 'DEMO-SES-03',
      sector: 'Énergies Renouvelables',
      currency: 'MAD',
    },
  ];

  const insertCompany = db.prepare(
    `INSERT OR IGNORE INTO companies
      (id, group_id, legal_name, display_name, company_code, country, currency, fiscal_year_end, sector, reporting_frequency, is_demo, is_archived, created_at)
     VALUES (?, ?, ?, ?, ?, 'MA', ?, '12-31', ?, 'ANNUAL', 1, 0, ?)`
  );

  for (const c of companies) {
    insertCompany.run(c.id, groupId, c.legal_name, c.display_name, c.code, c.currency, c.sector, now);
  }

  // Create default demo users for every RBAC role so testing and onboarding are seamless
  const insertDemoUser = db.prepare(
    `INSERT OR IGNORE INTO users (id, email, full_name, role, password_hash, is_active, mfa_enabled, created_at)
     VALUES (?, ?, ?, ?, ?, 1, 0, ?)`
  );
  const insertMembership = db.prepare(
    `INSERT OR IGNORE INTO company_memberships (id, user_id, company_id, membership_role, created_at)
     VALUES (?, ?, ?, ?, ?)`
  );

  if (params.ownerEmail.trim().toLowerCase() !== 'owner@demo.local') {
    insertDemoUser.run(
      'usr-demo-owner',
      'owner@demo.local',
      'Youssef El Mansouri (Owner [DEMO])',
      'SYSTEM_OWNER',
      hashPassword(params.demoClientPassword),
      now
    );
  }

  insertDemoUser.run(
    'usr-demo-manager',
    'manager@demo.local',
    'Karim Idrissi (Manager [DEMO])',
    'MANAGER',
    hashPassword(params.demoClientPassword),
    now
  );

  // Client Admin scoped ONLY to Atlas Chimie [DEMO DATA] for strict tenant-isolation
  const clientUserId = 'usr-demo-client-atlas';
  insertDemoUser.run(
    clientUserId,
    'client.atlas@demo.local',
    'Nadia Benali (Client Admin Atlas [DEMO])',
    'CLIENT_ADMIN',
    hashPassword(params.demoClientPassword),
    now
  );
  insertMembership.run(crypto.randomUUID(), clientUserId, 'comp-demo-atlas', 'CLIENT_ADMIN', now);

  // Second Client Admin scoped ONLY to Maghreb Logistique [DEMO DATA]
  const client2Id = 'usr-demo-client-maghreb';
  insertDemoUser.run(
    client2Id,
    'client.maghreb@demo.local',
    'Karim Tazi (Client Admin Maghreb [DEMO])',
    'CLIENT_ADMIN',
    hashPassword(params.demoClientPassword),
    now
  );
  insertMembership.run(crypto.randomUUID(), client2Id, 'comp-demo-maghreb', 'CLIENT_ADMIN', now);

  // Client Viewer (read-only) scoped ONLY to Atlas Chimie [DEMO DATA]
  const viewerId = 'usr-demo-viewer-atlas';
  insertDemoUser.run(
    viewerId,
    'viewer.atlas@demo.local',
    'Salma Fassi (Client Viewer Atlas [DEMO])',
    'CLIENT_VIEWER',
    hashPassword(params.demoClientPassword),
    now
  );
  insertMembership.run(crypto.randomUUID(), viewerId, 'comp-demo-atlas', 'CLIENT_VIEWER', now);

  // Auditor (read-only financial & audit access across all demo companies)
  const auditorId = 'usr-demo-auditor';
  insertDemoUser.run(
    auditorId,
    'auditor@demo.local',
    'Omar Bennani (Auditor [DEMO])',
    'AUDITOR',
    hashPassword(params.demoClientPassword),
    now
  );
  for (const cid of ['comp-demo-atlas', 'comp-demo-maghreb', 'comp-demo-solaire']) {
    insertMembership.run(crypto.randomUUID(), auditorId, cid, 'AUDITOR', now);
  }

  // Synthetic historical facts (KMAD)
  const demoSeries: Record<string, Record<string, Record<string, number>>> = {
    'comp-demo-atlas': {
      '2023': {
        revenue: 420000,
        cogs: 262000,
        operating_expenses: 68000,
        ebitda: 90000,
        ebit: 66000,
        interest_expense: 14500,
        net_income: 38000,
        cash: 42000,
        receivables: 72000,
        inventory: 54000,
        payables: 48000,
        total_debt: 215000,
        equity: 195000,
        capex: 34000,
      },
      '2024': {
        revenue: 448000,
        cogs: 288000,
        operating_expenses: 79000,
        ebitda: 81000,
        ebit: 55000,
        interest_expense: 18500,
        net_income: 26500,
        cash: 31000,
        receivables: 94000,
        inventory: 68000,
        payables: 52000,
        total_debt: 268000,
        equity: 212000,
        capex: 52000,
      },
      '2025': {
        revenue: 462000,
        cogs: 306000,
        operating_expenses: 85000,
        ebitda: 71000,
        ebit: 43000,
        interest_expense: 22400,
        net_income: 15800,
        cash: 24500,
        receivables: 112000,
        inventory: 74000,
        payables: 54000,
        total_debt: 308000,
        equity: 220000,
        capex: 58000,
      },
    },
    'comp-demo-maghreb': {
      '2024': {
        revenue: 185000,
        cogs: 108000,
        operating_expenses: 36000,
        ebitda: 41000,
        ebit: 30000,
        interest_expense: 5200,
        net_income: 18400,
        cash: 28000,
        receivables: 34000,
        inventory: 12000,
        payables: 22000,
        total_debt: 76000,
        equity: 98000,
        capex: 16000,
      },
      '2025': {
        revenue: 204000,
        cogs: 116000,
        operating_expenses: 38500,
        ebitda: 49500,
        ebit: 37500,
        interest_expense: 4900,
        net_income: 24100,
        cash: 36000,
        receivables: 35000,
        inventory: 13000,
        payables: 24000,
        total_debt: 71000,
        equity: 118000,
        capex: 19000,
      },
    },
    'comp-demo-solaire': {
      '2024': {
        revenue: 142000,
        cogs: 64000,
        operating_expenses: 24000,
        ebitda: 54000,
        ebit: 36000,
        interest_expense: 11000,
        net_income: 18200,
        cash: 19000,
        receivables: 29000,
        inventory: 9000,
        payables: 16000,
        total_debt: 192000,
        equity: 112000,
        capex: 44000,
      },
      '2025': {
        revenue: 158000,
        cogs: 69000,
        operating_expenses: 26000,
        ebitda: 63000,
        ebit: 42000,
        interest_expense: 10500,
        net_income: 22900,
        cash: 24000,
        receivables: 31000,
        inventory: 9500,
        payables: 17500,
        total_debt: 184000,
        equity: 131000,
        capex: 28000,
      },
    },
  };

  const insertFact = db.prepare(
    `INSERT OR IGNORE INTO financial_facts
      (id, company_id, period_label, fact_code, value, currency, unit, is_approved, updated_at)
     VALUES (?, ?, ?, ?, ?, 'MAD', 'KMAD', 1, ?)`
  );

  for (const [compId, periods] of Object.entries(demoSeries)) {
    for (const [period, facts] of Object.entries(periods)) {
      for (const [code, val] of Object.entries(facts)) {
        insertFact.run(crypto.randomUUID(), compId, period, code, val, now);
      }
    }
  }

  // Create dossiers in different workflow stages
  const dosAtlas2025 = 'dos-demo-atlas-2025';
  const dosMaghreb2025 = 'dos-demo-maghreb-2025';
  const dosSolaire2025 = 'dos-demo-solaire-2025';

  db.prepare(
    `INSERT OR IGNORE INTO dossiers
      (id, company_id, period_label, title, status, version_number, created_by, submitted_at, reviewed_by, reviewed_at, manager_comment, checklist_json, created_at, updated_at)
     VALUES (?, 'comp-demo-atlas', '2025', 'États Financiers Consolidés 2025 [DEMO DATA]', 'COMPLETED', 1, ?, ?, ?, ?, 'Dossier complet vérifié avec bilan et CPC 2025.', ?, ?, ?)`
  ).run(
    dosAtlas2025,
    clientUserId,
    now,
    params.ownerUserId,
    now,
    JSON.stringify([
      { id: 'c1', label: 'Bilan actif/passif complet', checked: true },
      { id: 'c2', label: 'Compte de produits et charges (CPC)', checked: true },
      { id: 'c3', label: 'Cohérence devise & unité (KMAD)', checked: true },
      { id: 'c4', label: 'Période fiscale 2025 concordante', checked: true },
    ]),
    now,
    now
  );

  db.prepare(
    `INSERT OR IGNORE INTO dossiers
      (id, company_id, period_label, title, status, version_number, created_by, submitted_at, manager_comment, checklist_json, created_at, updated_at)
     VALUES (?, 'comp-demo-maghreb', '2025', 'Clôture Annuelle 2025 & Annexe Dette [DEMO DATA]', 'SUBMITTED', 1, ?, ?, '', ?, ?, ?)`
  ).run(
    dosMaghreb2025,
    client2Id,
    now,
    JSON.stringify([
      { id: 'c1', label: 'Bilan actif/passif complet', checked: false },
      { id: 'c2', label: 'Compte de produits et charges (CPC)', checked: false },
      { id: 'c3', label: 'Cohérence devise & unité (KMAD)', checked: false },
      { id: 'c4', label: 'Période fiscale 2025 concordante', checked: false },
    ]),
    now,
    now
  );

  db.prepare(
    `INSERT OR IGNORE INTO dossiers
      (id, company_id, period_label, title, status, version_number, created_by, submitted_at, reviewed_by, reviewed_at, manager_comment, checklist_json, created_at, updated_at)
     VALUES (?, 'comp-demo-solaire', '2025', 'États Financiers Exercice 2025 [DEMO DATA]', 'COMPLETED', 1, ?, ?, ?, ?, 'Approuvé pour diagnostic annuel.', ?, ?, ?)`
  ).run(
    dosSolaire2025,
    params.ownerUserId,
    now,
    params.ownerUserId,
    now,
    JSON.stringify([
      { id: 'c1', label: 'Bilan actif/passif complet', checked: true },
      { id: 'c2', label: 'Compte de produits et charges (CPC)', checked: true },
      { id: 'c3', label: 'Cohérence devise & unité (KMAD)', checked: true },
      { id: 'c4', label: 'Période fiscale 2025 concordante', checked: true },
    ]),
    now,
    now
  );

  // Sample document + provenance-aware extracted values for Atlas 2025
  const docId = 'doc-demo-atlas-2025';
  db.prepare(
    `INSERT OR IGNORE INTO documents
      (id, dossier_id, company_id, file_name, stored_name, mime_type, size_bytes, sha256_hash, page_count, extraction_status, ocr_required, document_type, raw_text_excerpt, uploaded_by, created_at)
     VALUES (?, ?, 'comp-demo-atlas', 'Atlas_Chimie_Etats_Financiers_2025_DEMO.pdf', 'demo-placeholder.pdf', 'application/pdf', 248120, 'demo-sha256-atlas-2025', 14, 'EXTRACTED', 0, 'FINANCIAL_STATEMENT', ?, ?, ?)`
  ).run(
    docId,
    dosAtlas2025,
    "DEMO DATA — Extrait CPC & Bilan 2025 : Chiffre d'affaires 462 000 KMAD | EBE/EBITDA 71 000 KMAD | Résultat net 15 800 KMAD | Dette financière totale 308 000 KMAD | Trésorerie 24 500 KMAD.",
    clientUserId,
    now
  );

  const atlas2025 = demoSeries['comp-demo-atlas']['2025'];
  const labelMap: Record<string, { label: string; page: number; conf: number }> = {
    revenue: { label: "Chiffre d'affaires net (CPC Ligne I)", page: 3, conf: 0.98 },
    cogs: { label: 'Achats consommés & coûts directs', page: 3, conf: 0.95 },
    operating_expenses: { label: 'Autres charges externes & personnel', page: 4, conf: 0.93 },
    ebitda: { label: 'Excédent Brut d’Exploitation (EBE)', page: 4, conf: 0.97 },
    ebit: { label: "Résultat d'exploitation", page: 4, conf: 0.96 },
    interest_expense: { label: "Charges d'intérêts financières", page: 5, conf: 0.92 },
    net_income: { label: 'Résultat net de l’exercice', page: 5, conf: 0.99 },
    cash: { label: 'Trésorerie - Actif', page: 7, conf: 0.98 },
    receivables: { label: 'Clients et comptes rattachés', page: 7, conf: 0.91 },
    inventory: { label: 'Stocks et en-cours', page: 7, conf: 0.9 },
    payables: { label: 'Fournisseurs et comptes rattachés', page: 8, conf: 0.89 },
    total_debt: { label: 'Dettes de financement totales', page: 8, conf: 0.96 },
    equity: { label: 'Capitaux propres totaux', page: 8, conf: 0.98 },
    capex: { label: 'Acquisitions immobilisations (TFT)', page: 10, conf: 0.84 },
  };

  const insertExtracted = db.prepare(
    `INSERT OR IGNORE INTO extracted_values
      (id, dossier_id, document_id, company_id, period_label, fact_code, source_label, raw_text, normalized_value, currency, unit, page_number, extraction_method, confidence, validation_status, reviewed_by, updated_at)
     VALUES (?, ?, ?, 'comp-demo-atlas', '2025', ?, ?, ?, ?, 'MAD', 'KMAD', ?, 'TEXT_TABLE', ?, 'VERIFIED', ?, ?)`
  );

  for (const [code, val] of Object.entries(atlas2025)) {
    const meta = labelMap[code] ?? { label: code, page: 1, conf: 0.9 };
    insertExtracted.run(
      crypto.randomUUID(),
      dosAtlas2025,
      docId,
      code,
      meta.label,
      `${val.toLocaleString('fr-FR')} KMAD`,
      val,
      meta.page,
      meta.conf,
      params.ownerUserId,
      now
    );
  }

  // Run initial analysis & autonomous scenarios for Atlas Chimie 2025 & Solaire 2025
  for (const compId of ['comp-demo-atlas', 'comp-demo-solaire']) {
    const facts2025 = demoSeries[compId]['2025'];
    const facts2024 = demoSeries[compId]['2024'];
    const indicators = calculateIndicators(facts2025, DEFAULT_FORMULA_CATALOG, facts2024);
    const quality = checkFinancialDataQuality(facts2025, facts2024);
    const findings = detectFinancialFindings(indicators, facts2025, facts2024);

    db.prepare(
      `INSERT OR IGNORE INTO analysis_runs
        (id, company_id, dossier_id, period_label, prior_period_label, status, quality_issues_json, indicators_json, findings_json, is_published_to_client, created_by, created_at)
       VALUES (?, ?, ?, '2025', '2024', 'COMPLETED', ?, ?, ?, 1, ?, ?)`
    ).run(
      `run-demo-${compId}-2025`,
      compId,
      compId === 'comp-demo-atlas' ? dosAtlas2025 : dosSolaire2025,
      JSON.stringify(quality),
      JSON.stringify(indicators),
      JSON.stringify(findings),
      params.ownerUserId,
      now
    );

    const scenRunId = `scenrun-demo-${compId}-2025`;
    const scenarios = generateAutonomousScenarios({
      baselineFacts: facts2025,
      triggerSignals: findings.map((f) => f.id),
      targetCount: 25,
    });

    db.prepare(
      `INSERT OR IGNORE INTO scenario_runs (id, company_id, period_label, trigger_type, scenario_count, engine_version, created_by, created_at)
       VALUES (?, ?, '2025', 'AUTO_POST_DIAGNOSIS', ?, '1.0.0', ?, ?)`
    ).run(scenRunId, compId, scenarios.length, params.ownerUserId, now);

    const insertScen = db.prepare(
      `INSERT OR IGNORE INTO scenarios
        (id, scenario_run_id, company_id, period_label, fingerprint, name_fr, name_en, name_ar, family, severity, horizon, status, rationale_fr, rationale_en, rationale_ar, assumptions_json, indicators_json, baseline_deltas_json, limitations_json, mitigation_fr, mitigation_en, mitigation_ar, materiality_score, plausibility_score, novelty_score, overall_rank_score, is_published_to_client, approved_by, created_at)
       VALUES (?, ?, ?, '2025', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    scenarios.forEach((sc, idx) => {
      const published = idx < 8 ? 1 : 0;
      insertScen.run(
        `scen-demo-${compId}-${idx}`,
        scenRunId,
        compId,
        sc.fingerprint,
        sc.nameFr,
        sc.nameEn,
        sc.nameAr,
        sc.family,
        sc.severity,
        sc.horizon,
        published ? 'PUBLISHED' : 'GENERATED',
        sc.rationaleFr,
        sc.rationaleEn,
        sc.rationaleAr,
        JSON.stringify(sc.assumptions),
        JSON.stringify(sc.indicators),
        JSON.stringify(sc.baselineDeltas),
        JSON.stringify({ fr: sc.limitationsFr, en: sc.limitationsEn, ar: sc.limitationsAr }),
        sc.mitigationFr,
        sc.mitigationEn,
        sc.mitigationAr,
        sc.materialityScore,
        sc.plausibilityScore,
        sc.noveltyScore,
        sc.overallRankScore,
        published,
        published ? params.ownerUserId : null,
        now
      );
    });
  }

  // Sample Bond Financing Study for Atlas Chimie [DEMO DATA]
  db.prepare(
    `INSERT OR IGNORE INTO bond_studies
      (id, company_id, title, intended_use, target_amount, currency, target_funding_date, rate_shock_bps, funding_fulfillment_pct, tranches_json, status, created_by, updated_at)
     VALUES (?, 'comp-demo-atlas', 'Étude Émission Obligataire 2026 — Refinancement & CAPEX [DEMO DATA]', 'Refinancement dette courte et extension unité industrielle', 150000, 'MAD', '2026-09-30', 0, 100, ?, 'PRELIMINARY', ?, ?)`
  ).run(
    'bond-demo-atlas-2026',
    JSON.stringify([
      {
        id: 'tranche-a',
        label: 'Tranche A — Amortissable 5 ans',
        trancheType: 'AMORTIZING',
        currency: 'MAD',
        amount: 60000,
        tenorYears: 5,
        gracePeriodYears: 1,
        couponRatePct: 4.45,
        spreadBps: 110,
        upfrontFeePct: 0.45,
        repaymentProfile: 'LINEAR_AMORTIZING',
      },
      {
        id: 'tranche-b',
        label: 'Tranche B — In Fine 7 ans',
        trancheType: 'FIXED_BULLET',
        currency: 'MAD',
        amount: 55000,
        tenorYears: 7,
        gracePeriodYears: 0,
        couponRatePct: 4.85,
        spreadBps: 135,
        upfrontFeePct: 0.5,
        repaymentProfile: 'BULLET',
      },
      {
        id: 'tranche-c',
        label: 'Tranche C — Verte 10 ans (Taux à confirmer)',
        trancheType: 'GREEN_BOND',
        currency: 'MAD',
        amount: 35000,
        tenorYears: 10,
        gracePeriodYears: 0,
        couponRatePct: null,
        spreadBps: null,
        upfrontFeePct: null,
        repaymentProfile: 'BULLET',
      },
    ]),
    params.ownerUserId,
    now
  );

  // Sample Action Plans showcasing Achieved, Not Achieved, Overdue & Not Evidenced
  const actions = [
    {
      id: 'act-demo-1',
      comp: 'comp-demo-atlas',
      titleFr: 'Réduction du ratio charges opérationnelles / CA (-2 pts)',
      titleEn: 'Reduce operating expense ratio (-2 pts)',
      titleAr: 'خفض نسبة المصاريف التشغيلية (-2 نقطة)',
      desc: 'Plan de maîtrise des coûts externes et achats énergie suite au diagnostic 2024.',
      linkedType: 'FINDING',
      linkedRef: 'finding-margin-pressure',
      status: 'OVERDUE',
      priority: 'CRITICAL',
      owner: 'Direction Opérations Atlas',
      start: '2025-01-15',
      due: '2025-12-31',
      targetCode: 'OPEX_RATIO_PCT',
      baseVal: 17.63,
      targetVal: 15.63,
      unit: '%',
      evReq: 'CPC approuvé 2025 montrant ratio OPEX <= 15.63%',
      evProv: 1,
      assess: 'NOT_ACHIEVED',
      note: 'Mesure 2025: 18.4% vs cible 15.63%. Objectif non atteint — révision du plan recommandée.',
    },
    {
      id: 'act-demo-2',
      comp: 'comp-demo-atlas',
      titleFr: 'Ramener le BFR sous 75 jours de CA',
      titleEn: 'Bring WCR under 75 revenue days',
      titleAr: 'إعادة رأس المال العامل إلى أقل من 75 يوماً',
      desc: 'Accélération du recouvrement clients et revue des stocks de sécurité.',
      linkedType: 'FINDING',
      linkedRef: 'finding-bfr-expansion',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      owner: 'Trésorerie & Crédit Atlas',
      start: '2026-01-10',
      due: '2026-10-30',
      targetCode: 'BFR_DAYS',
      baseVal: 90.07,
      targetVal: 75,
      unit: 'jours',
      evReq: 'Balance âgée clients et situation BFR T3 2026',
      evProv: 0,
      assess: 'NOT_EVIDENCED',
      note: 'En attente des données approuvées 2026 pour vérification.',
    },
    {
      id: 'act-demo-3',
      comp: 'comp-demo-solaire',
      titleFr: 'Désendettement progressif (Levier < 3.0x)',
      titleEn: 'Progressive deleveraging (Leverage < 3.0x)',
      titleAr: 'تقليص تدريجي للمديونية (< 3.0x)',
      desc: 'Affectation de l’excédent de trésorerie au remboursement anticipé partiel.',
      linkedType: 'SCENARIO',
      linkedRef: 'scen-demo-comp-demo-solaire-0',
      status: 'COMPLETED',
      priority: 'MEDIUM',
      owner: 'Direction Financière Solaire',
      start: '2025-02-01',
      due: '2025-12-31',
      targetCode: 'NET_DEBT_TO_EBITDA',
      baseVal: 3.2,
      targetVal: 2.8,
      unit: 'x',
      evReq: 'États financiers approuvés 2025',
      evProv: 1,
      assess: 'ACHIEVED',
      note: 'Levier mesuré 2025: 2.54x (cible <= 2.8x atteinte).',
    },
  ];

  const insertAction = db.prepare(
    `INSERT OR IGNORE INTO action_plans
      (id, company_id, title_fr, title_en, title_ar, description, linked_type, linked_ref_id, status, priority, owner_name, start_date, due_date, target_indicator_code, baseline_value, target_value, unit, evidence_required, evidence_provided, latest_assessment, assessment_note, created_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const a of actions) {
    insertAction.run(
      a.id,
      a.comp,
      a.titleFr,
      a.titleEn,
      a.titleAr,
      a.desc,
      a.linkedType,
      a.linkedRef,
      a.status,
      a.priority,
      a.owner,
      a.start,
      a.due,
      a.targetCode,
      a.baseVal,
      a.targetVal,
      a.unit,
      a.evReq,
      a.evProv,
      a.assess,
      a.note,
      params.ownerUserId,
      now
    );
  }

  // Notifications
  const insertNotif = db.prepare(
    `INSERT OR IGNORE INTO notifications
      (id, company_id, recipient_role, severity, title_fr, title_en, title_ar, body_fr, body_en, body_ar, target_tab, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  );

  insertNotif.run(
    'notif-demo-1',
    'comp-demo-maghreb',
    'MANAGER',
    'INFO',
    'Nouveau dossier soumis pour validation',
    'New dossier submitted for review',
    'تم إرسال ملف جديد للمراجعة',
    'Maghreb Logistique Portuaire [DEMO DATA] a soumis son dossier Clôture Annuelle 2025.',
    'Maghreb Logistique Portuaire [DEMO DATA] submitted Annual Close 2025.',
    'قدمت شركة المغرب للوجستيك ملف الإغلاق السنوي 2025.',
    'dossiers',
    now
  );

  insertNotif.run(
    'notif-demo-2',
    'comp-demo-atlas',
    'MANAGER',
    'CRITICAL',
    'Action en retard et objectif non atteint',
    'Overdue action and unmet target',
    'إجراء متأخر وهدف غير محقق',
    'Réduction du ratio charges opérationnelles / CA (Atlas Chimie [DEMO DATA]) : 18.4% mesuré vs cible 15.63%.',
    'Operating expense ratio reduction (Atlas Chimie [DEMO DATA]): 18.4% measured vs 15.63% target.',
    'تقليص نسبة المصاريف التشغيلية: 18.4% مقاسة مقابل 15.63% مستهدفة.',
    'actions',
    now
  );

  logAudit({
    actorId: params.ownerUserId,
    actorEmail: params.ownerEmail,
    action: 'DEMO_DATA_SEEDED',
    entityType: 'system',
    details: { label: 'DEMO DATA initialized cleanly' },
  });
}
