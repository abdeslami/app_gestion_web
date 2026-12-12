import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Router } from 'express';
import multer from 'multer';
import * as XLSXNamespace from 'xlsx';

const XLSX =
  (XLSXNamespace as unknown as { default?: typeof XLSXNamespace }).default ?? XLSXNamespace;
import {
  BACKUP_DIR,
  DATA_DIR,
  DB_PATH,
  UPLOAD_DIR,
  getDb,
  resetDbConnection,
} from './db';
import {
  type AuthenticatedRequest,
  canAccessCompany,
  createSession,
  hashPassword,
  hashToken,
  isManagerRole,
  logAudit,
  requireAuth,
  requireRoles,
  verifyPassword,
} from './auth';
import { seedDefaultSettings, seedFormulaCatalog, seedSyntheticDemoData } from './seedDemo';
import { extractDocumentFile } from './pdfExtractor';
import { askCompanyAssistant, proposeAiScenarioHypotheses } from './aiService';
import {
  calculateIndicators,
  checkFinancialDataQuality,
  DEFAULT_FORMULA_CATALOG,
  detectFinancialFindings,
} from '../engine/financial';
import { canTransitionDossier } from '../engine/dossierStateMachine';
import { generateAutonomousScenarios } from '../engine/scenario';
import { simulateBondStudy, suggestBondTranches, type BondTrancheInput } from '../engine/bond';
import { evaluateActionTaskOutcome } from '../engine/monitoring';
import { selectPublishableFacts } from '../engine/provenance';
import { normalizeLoginIdentifier } from '../lib/loginIdentifier';
import type { DossierStatus, FormulaDefinition, TaskStatus, UserRole } from '../engine/types';

// Simple in-memory login rate limiter
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.csv', '.xlsx', '.xls', '.docx', '.txt']);
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
      cb(null, `${crypto.randomUUID()}${safeExt}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error('Unsupported file extension. Allowed: PDF, XLSX, CSV, DOCX.'));
      return;
    }
    cb(null, true);
  },
});

function loadFormulaCatalogFromDb(): FormulaDefinition[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM formula_versions ORDER BY code ASC').all() as Array<{
    code: string;
    version: string;
    family: FormulaDefinition['family'];
    name_fr: string;
    name_en: string;
    name_ar: string;
    expression_text: string;
    unit: FormulaDefinition['unit'];
    required_inputs_json: string;
    approval_status: 'APPROVED' | 'AWAITING_APPROVAL';
    accounting_note: string;
  }>;
  if (rows.length === 0) return DEFAULT_FORMULA_CATALOG;
  return rows.map((r) => ({
    code: r.code,
    version: r.version,
    family: r.family,
    nameFr: r.name_fr,
    nameEn: r.name_en,
    nameAr: r.name_ar,
    expressionText: r.expression_text,
    unit: r.unit,
    requiredInputs: JSON.parse(r.required_inputs_json) as string[],
    approvalStatus: r.approval_status,
    accountingNote: r.accounting_note,
  }));
}

function getFactsMap(companyId: string, periodLabel: string): Record<string, number | null> {
  const db = getDb();
  const rows = db
    .prepare('SELECT fact_code, value FROM financial_facts WHERE company_id = ? AND period_label = ? AND is_approved = 1')
    .all(companyId, periodLabel) as Array<{ fact_code: string; value: number | null }>;
  const map: Record<string, number | null> = {};
  for (const r of rows) map[r.fact_code] = r.value;
  return map;
}

function createNotification(params: {
  companyId?: string | null;
  recipientRole?: string | null;
  severity?: 'INFO' | 'WARNING' | 'CRITICAL';
  titleFr: string;
  titleEn: string;
  titleAr: string;
  bodyFr: string;
  bodyEn: string;
  bodyAr: string;
  targetTab?: string;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO notifications
      (id, company_id, recipient_role, severity, title_fr, title_en, title_ar, body_fr, body_en, body_ar, target_tab, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    crypto.randomUUID(),
    params.companyId ?? null,
    params.recipientRole ?? null,
    params.severity ?? 'INFO',
    params.titleFr,
    params.titleEn,
    params.titleAr,
    params.bodyFr,
    params.bodyEn,
    params.bodyAr,
    params.targetTab ?? 'overview',
    new Date().toISOString()
  );
}

export function createApiRouter(): Router {
  const router = express.Router();

  // Ensure default formulas & settings exist even before first-run setup
  seedFormulaCatalog();
  seedDefaultSettings();

  // ------------------------------------------------------------------
  // 1. AUTH & FIRST-RUN SETUP
  // ------------------------------------------------------------------
  router.get('/auth/status', (_req, res) => {
    const db = getDb();
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    const demoRow = db.prepare('SELECT COUNT(*) as cnt FROM companies WHERE is_demo = 1').get() as { cnt: number };
    const localSetting = db.prepare("SELECT value FROM system_settings WHERE key = 'local_only_mode'").get() as
      | { value: string }
      | undefined;
    const demoAccounts = db
      .prepare(
        `SELECT email, full_name as fullName, role FROM users
         WHERE email LIKE '%@demo.local' AND is_active = 1
         ORDER BY CASE role
           WHEN 'SYSTEM_OWNER' THEN 1
           WHEN 'MANAGER' THEN 2
           WHEN 'CLIENT_ADMIN' THEN 3
           WHEN 'CLIENT_VIEWER' THEN 4
           WHEN 'AUDITOR' THEN 5
           ELSE 6
         END, email ASC`
      )
      .all() as Array<{ email: string; fullName: string; role: UserRole }>;

    res.json({
      needsSetup: countRow.cnt === 0,
      demoAvailable: demoRow.cnt > 0,
      localOnlyMode: (localSetting?.value ?? 'true') === 'true',
      demoAccounts,
    });
  });

  router.post('/auth/setup', (req, res) => {
    const db = getDb();
    const existing = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    if (existing.cnt > 0) {
      res.status(409).json({ error: 'Initial administrator has already been configured.' });
      return;
    }

    const { fullName, email, password, groupName, includeDemoData, demoClientPassword } = req.body as {
      fullName?: string;
      email?: string;
      password?: string;
      groupName?: string;
      includeDemoData?: boolean;
      demoClientPassword?: string;
    };

    if (!fullName?.trim() || !email?.trim() || !password || password.length < 8) {
      res.status(400).json({ error: 'Full name, valid email, and password (min 8 chars) are required.' });
      return;
    }

    const now = new Date().toISOString();
    const userId = crypto.randomUUID();
    const cleanEmail = email.trim().toLowerCase();

    db.prepare(
      `INSERT INTO users (id, email, full_name, role, password_hash, is_active, mfa_enabled, created_at)
       VALUES (?, ?, ?, 'SYSTEM_OWNER', ?, 1, 0, ?)`
    ).run(userId, cleanEmail, fullName.trim(), hashPassword(password), now);

    if (includeDemoData) {
      const clientPwd = demoClientPassword && demoClientPassword.length >= 8 ? demoClientPassword : password;
      seedSyntheticDemoData({
        ownerUserId: userId,
        ownerEmail: cleanEmail,
        groupName: groupName?.trim() || 'Groupe Horizon Industriel [DEMO DATA]',
        demoClientPassword: clientPwd,
      });
    } else {
      const grpId = crypto.randomUUID();
      db.prepare('INSERT INTO groups (id, name, description, created_at) VALUES (?, ?, ?, ?)').run(
        grpId,
        groupName?.trim() || 'Groupe Entreprise',
        'Primary corporate group',
        now
      );
      seedFormulaCatalog();
      seedDefaultSettings();
    }

    logAudit({
      actorId: userId,
      actorEmail: cleanEmail,
      action: 'FIRST_RUN_SETUP_COMPLETED',
      entityType: 'user',
      entityId: userId,
      details: { includeDemoData: !!includeDemoData },
    });

    const session = createSession(userId);
    const companies = db.prepare('SELECT id FROM companies WHERE is_archived = 0').all() as Array<{ id: string }>;

    res.status(201).json({
      token: session.token,
      user: {
        id: userId,
        email: cleanEmail,
        fullName: fullName.trim(),
        role: 'SYSTEM_OWNER',
        companyIds: companies.map((c) => c.id),
      },
    });
  });

  router.post('/auth/login', (req, res) => {
    const ip = req.ip || 'local';
    const nowMs = Date.now();
    const rate = loginAttempts.get(ip);
    if (rate && rate.resetAt > nowMs && rate.count >= 25) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
      return;
    }

    const { email, password } = req.body as { email?: string; password?: string };
    if (!email?.trim() || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const db = getDb();
    // Demo users can sign in with their short username or full email; aliases resolve
    // only to the reserved demo.local namespace. Real users continue to use email.
    const cleanEmail = normalizeLoginIdentifier(email);
    const userRow = db
      .prepare('SELECT id, email, full_name, role, password_hash, is_active FROM users WHERE email = ?')
      .get(cleanEmail) as
      | { id: string; email: string; full_name: string; role: UserRole; password_hash: string; is_active: number }
      | undefined;

    if (!userRow || userRow.is_active !== 1 || !verifyPassword(password, userRow.password_hash)) {
      loginAttempts.set(ip, {
        count: (rate && rate.resetAt > nowMs ? rate.count : 0) + 1,
        resetAt: nowMs + 60_000,
      });
      logAudit({
        actorEmail: cleanEmail,
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        details: { email: cleanEmail },
      });
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const session = createSession(userRow.id);
    const companyIds = isManagerRole(userRow.role)
      ? (db.prepare('SELECT id FROM companies WHERE is_archived = 0').all() as Array<{ id: string }>).map((c) => c.id)
      : (
          db.prepare('SELECT company_id FROM company_memberships WHERE user_id = ?').all(userRow.id) as Array<{
            company_id: string;
          }>
        ).map((m) => m.company_id);

    logAudit({
      actorId: userRow.id,
      actorEmail: userRow.email,
      action: 'LOGIN_SUCCESS',
      entityType: 'auth',
      entityId: userRow.id,
    });

    res.json({
      token: session.token,
      user: {
        id: userRow.id,
        email: userRow.email,
        fullName: userRow.full_name,
        role: userRow.role,
        companyIds,
      },
    });
  });

  router.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const db = getDb();
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(authHeader.slice(7).trim()));
    }
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // ------------------------------------------------------------------
  // 2. COMPANIES & GROUP HIERARCHY
  // ------------------------------------------------------------------
  router.get('/companies', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.user!;
    const groups = db.prepare('SELECT * FROM groups').all();

    let companies: unknown[];
    if (isManagerRole(user.role)) {
      companies = db.prepare('SELECT * FROM companies ORDER BY is_archived ASC, display_name ASC').all();
    } else {
      if (user.companyIds.length === 0) {
        companies = [];
      } else {
        const placeholders = user.companyIds.map(() => '?').join(',');
        companies = db
          .prepare(`SELECT * FROM companies WHERE id IN (${placeholders}) AND is_archived = 0 ORDER BY display_name ASC`)
          .all(...user.companyIds);
      }
    }

    res.json({ groups, companies });
  });

  router.post('/companies', requireAuth, requireRoles(['SYSTEM_OWNER', 'MANAGER']), (req: AuthenticatedRequest, res) => {
    const { legalName, displayName, companyCode, country, currency, sector, fiscalYearEnd } = req.body as {
      legalName?: string;
      displayName?: string;
      companyCode?: string;
      country?: string;
      currency?: string;
      sector?: string;
      fiscalYearEnd?: string;
    };

    if (!legalName?.trim() || !displayName?.trim() || !companyCode?.trim()) {
      res.status(400).json({ error: 'legalName, displayName, and companyCode are required.' });
      return;
    }

    const db = getDb();
    let group = db.prepare('SELECT id FROM groups LIMIT 1').get() as { id: string } | undefined;
    const now = new Date().toISOString();
    if (!group) {
      const gid = crypto.randomUUID();
      db.prepare('INSERT INTO groups (id, name, description, created_at) VALUES (?, ?, ?, ?)').run(
        gid,
        'Groupe Entreprise',
        '',
        now
      );
      group = { id: gid };
    }

    const companyId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO companies (id, group_id, legal_name, display_name, company_code, country, currency, fiscal_year_end, sector, reporting_frequency, is_demo, is_archived, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ANNUAL', 0, 0, ?)`
    ).run(
      companyId,
      group.id,
      legalName.trim(),
      displayName.trim(),
      companyCode.trim(),
      country?.trim() || 'MA',
      currency?.trim() || 'MAD',
      fiscalYearEnd?.trim() || '12-31',
      sector?.trim() || 'Industrie',
      now
    );

    logAudit({
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'COMPANY_CREATED',
      entityType: 'company',
      entityId: companyId,
      details: { displayName: displayName.trim(), companyCode: companyCode.trim() },
    });

    res.status(201).json(db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId));
  });

  // ------------------------------------------------------------------
  // 3. DOSSIERS, DOCUMENT UPLOAD, REVIEW & EXTRACTION
  // ------------------------------------------------------------------
  router.get('/dossiers', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.user!;
    const companyFilter = typeof req.query.companyId === 'string' ? req.query.companyId : null;

    if (companyFilter && !canAccessCompany(user, companyFilter)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    let rows: unknown[];
    if (companyFilter) {
      rows = db
        .prepare(
          `SELECT d.*, c.display_name as company_name, c.currency
           FROM dossiers d JOIN companies c ON c.id = d.company_id
           WHERE d.company_id = ? ORDER BY d.updated_at DESC`
        )
        .all(companyFilter);
    } else if (isManagerRole(user.role)) {
      rows = db
        .prepare(
          `SELECT d.*, c.display_name as company_name, c.currency
           FROM dossiers d JOIN companies c ON c.id = d.company_id
           ORDER BY d.updated_at DESC`
        )
        .all();
    } else {
      if (user.companyIds.length === 0) {
        rows = [];
      } else {
        const placeholders = user.companyIds.map(() => '?').join(',');
        rows = db
          .prepare(
            `SELECT d.*, c.display_name as company_name, c.currency
             FROM dossiers d JOIN companies c ON c.id = d.company_id
             WHERE d.company_id IN (${placeholders}) ORDER BY d.updated_at DESC`
          )
          .all(...user.companyIds);
      }
    }

    res.json({ dossiers: rows });
  });

  router.post('/dossiers', requireAuth, (req: AuthenticatedRequest, res) => {
    const { companyId, periodLabel, title } = req.body as {
      companyId?: string;
      periodLabel?: string;
      title?: string;
    };

    if (!companyId || !periodLabel?.trim() || !title?.trim()) {
      res.status(400).json({ error: 'companyId, periodLabel, and title are required.' });
      return;
    }

    if (!canAccessCompany(req.user!, companyId)) {
      res.status(403).json({ error: 'Access denied for this company.' });
      return;
    }

    if (req.user!.role === 'CLIENT_VIEWER' || req.user!.role === 'AUDITOR') {
      res.status(403).json({ error: 'Read-only role cannot create dossiers.' });
      return;
    }

    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const defaultChecklist = [
      { id: 'c1', label: 'Bilan actif/passif complet', checked: false },
      { id: 'c2', label: 'Compte de produits et charges (CPC)', checked: false },
      { id: 'c3', label: 'Cohérence devise & unité', checked: false },
      { id: 'c4', label: 'Période fiscale concordante', checked: false },
    ];

    db.prepare(
      `INSERT INTO dossiers (id, company_id, period_label, title, status, version_number, created_by, checklist_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'DRAFT', 1, ?, ?, ?, ?)`
    ).run(id, companyId, periodLabel.trim(), title.trim(), req.user!.id, JSON.stringify(defaultChecklist), now, now);

    db.prepare(
      'INSERT INTO dossier_versions (id, dossier_id, version_number, status, actor_id, comment, created_at) VALUES (?, ?, 1, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), id, 'DRAFT', req.user!.id, 'Dossier initialized', now);

    logAudit({
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'DOSSIER_CREATED',
      entityType: 'dossier',
      entityId: id,
      details: { periodLabel, title },
    });

    res.status(201).json(db.prepare('SELECT * FROM dossiers WHERE id = ?').get(id));
  });

  router.get('/dossiers/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const dossier = db
      .prepare(
        `SELECT d.*, c.display_name as company_name, c.currency
         FROM dossiers d JOIN companies c ON c.id = d.company_id
         WHERE d.id = ?`
      )
      .get(req.params.id) as { id: string; company_id: string } | undefined;

    if (!dossier) {
      res.status(404).json({ error: 'Dossier not found.' });
      return;
    }
    if (!canAccessCompany(req.user!, dossier.company_id)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    const documents = db
      .prepare('SELECT * FROM documents WHERE dossier_id = ? ORDER BY created_at DESC')
      .all(dossier.id);
    const extractedValues = db
      .prepare(
        `SELECT ev.*, d.file_name
         FROM extracted_values ev
         JOIN documents d ON d.id = ev.document_id
         WHERE ev.dossier_id = ?
         ORDER BY ev.page_number ASC, ev.fact_code ASC`
      )
      .all(dossier.id);
    const versions = db
      .prepare(
        `SELECT dv.*, u.full_name as actor_name
         FROM dossier_versions dv
         LEFT JOIN users u ON u.id = dv.actor_id
         WHERE dv.dossier_id = ? ORDER BY dv.created_at DESC`
      )
      .all(dossier.id);

    res.json({ dossier, documents, extractedValues, versions });
  });

  router.post('/dossiers/:id/upload', requireAuth, upload.array('files', 10), async (req: AuthenticatedRequest, res, next) => {
    try {
      const db = getDb();
    const dossier = db.prepare('SELECT * FROM dossiers WHERE id = ?').get(req.params.id) as
      | { id: string; company_id: string; period_label: string; version_number: number }
      | undefined;

    if (!dossier) {
      res.status(404).json({ error: 'Dossier not found.' });
      return;
    }
    if (!canAccessCompany(req.user!, dossier.company_id)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }
    if (req.user!.role === 'CLIENT_VIEWER' || req.user!.role === 'AUDITOR') {
      res.status(403).json({ error: 'Read-only role cannot upload documents.' });
      return;
    }

    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) {
      res.status(400).json({ error: 'No files uploaded.' });
      return;
    }

    const now = new Date().toISOString();
    const createdDocs: unknown[] = [];

    for (const file of files) {
      const resolved = path.resolve(file.path);
      if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid storage path.' });
        return;
      }

      const fileBuf = fs.readFileSync(resolved);
      const sha256 = crypto.createHash('sha256').update(fileBuf).digest('hex');
      const docId = crypto.randomUUID();

      const extraction = await extractDocumentFile(resolved, file.mimetype, file.originalname);

      db.prepare(
        `INSERT INTO documents
          (id, dossier_id, company_id, file_name, stored_name, mime_type, size_bytes, sha256_hash, page_count, extraction_status, ocr_required, document_type, raw_text_excerpt, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'FINANCIAL_STATEMENT', ?, ?, ?)`
      ).run(
        docId,
        dossier.id,
        dossier.company_id,
        file.originalname,
        path.basename(resolved),
        file.mimetype,
        file.size,
        sha256,
        extraction.pageCount,
        extraction.ocrRequired ? 'OCR_REQUIRED' : 'EXTRACTED',
        extraction.ocrRequired ? 1 : 0,
        extraction.rawTextExcerpt,
        req.user!.id,
        now
      );

      for (const cand of extraction.candidates) {
        db.prepare(
          `INSERT INTO extracted_values
            (id, dossier_id, document_id, company_id, period_label, fact_code, source_label, raw_text, normalized_value, currency, unit, page_number, extraction_method, confidence, validation_status, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEEDS_REVIEW', ?)`
        ).run(
          crypto.randomUUID(),
          dossier.id,
          docId,
          dossier.company_id,
          dossier.period_label,
          cand.factCode,
          cand.sourceLabel,
          cand.rawText,
          cand.normalizedValue,
          cand.currency,
          cand.unit,
          cand.pageNumber,
          cand.extractionMethod,
          cand.confidence,
          now
        );
      }

      createdDocs.push(db.prepare('SELECT * FROM documents WHERE id = ?').get(docId));
    }

    db.prepare('UPDATE dossiers SET version_number = version_number + 1, updated_at = ? WHERE id = ?').run(
      now,
      dossier.id
    );

    createNotification({
      companyId: dossier.company_id,
      recipientRole: 'MANAGER',
      severity: 'INFO',
      titleFr: 'Document téléversé sur un dossier',
      titleEn: 'Document uploaded to dossier',
      titleAr: 'تم رفع وثيقة إلى الملف',
      bodyFr: `${files.length} fichier(s) ajouté(s) au dossier ${dossier.period_label}.`,
      bodyEn: `${files.length} file(s) uploaded to dossier ${dossier.period_label}.`,
      bodyAr: `تمت إضافة ${files.length} ملف(ات) إلى ملف ${dossier.period_label}.`,
      targetTab: 'dossiers',
    });

    logAudit({
      companyId: dossier.company_id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'DOCUMENTS_UPLOADED',
      entityType: 'dossier',
      entityId: dossier.id,
      details: { count: files.length, names: files.map((f) => f.originalname) },
    });

      res.status(201).json({ documents: createdDocs });
    } catch (err) {
      next(err);
    }
  });

  router.get('/documents/:id/download', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id) as
      | { id: string; company_id: string; file_name: string; stored_name: string }
      | undefined;

    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canAccessCompany(req.user!, doc.company_id)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    const resolved = path.resolve(UPLOAD_DIR, path.basename(doc.stored_name));
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Stored file unavailable on local disk.' });
      return;
    }

    res.download(resolved, doc.file_name);
  });

  router.patch('/dossiers/:id/checklist', requireAuth, requireRoles(['SYSTEM_OWNER', 'MANAGER']), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { checklist } = req.body as { checklist?: Array<{ id: string; label: string; checked: boolean }> };
    if (!Array.isArray(checklist)) {
      res.status(400).json({ error: 'checklist array required.' });
      return;
    }
    db.prepare('UPDATE dossiers SET checklist_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(checklist),
      new Date().toISOString(),
      req.params.id
    );
    res.json(db.prepare('SELECT * FROM dossiers WHERE id = ?').get(req.params.id));
  });

  router.post('/dossiers/:id/transition', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const dossier = db.prepare('SELECT * FROM dossiers WHERE id = ?').get(req.params.id) as
      | { id: string; company_id: string; status: DossierStatus; version_number: number; period_label: string; title: string }
      | undefined;

    if (!dossier) {
      res.status(404).json({ error: 'Dossier not found.' });
      return;
    }
    if (!canAccessCompany(req.user!, dossier.company_id)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    const { targetStatus, comment } = req.body as { targetStatus?: DossierStatus; comment?: string };
    if (!targetStatus) {
      res.status(400).json({ error: 'targetStatus is required.' });
      return;
    }

    const check = canTransitionDossier(dossier.status, targetStatus, req.user!.role);
    if (!check.allowed) {
      res.status(403).json({ error: check.reason });
      return;
    }

    const now = new Date().toISOString();
    const nextVersion = dossier.version_number + 1;

    db.prepare(
      `UPDATE dossiers
       SET status = ?, version_number = ?, manager_comment = COALESCE(?, manager_comment),
           submitted_at = CASE WHEN ? = 'SUBMITTED' THEN ? ELSE submitted_at END,
           reviewed_by = CASE WHEN ? IN ('APPROVED','REJECTED','NEEDS_CORRECTION','UNDER_REVIEW') THEN ? ELSE reviewed_by END,
           reviewed_at = CASE WHEN ? IN ('APPROVED','REJECTED','NEEDS_CORRECTION','UNDER_REVIEW') THEN ? ELSE reviewed_at END,
           updated_at = ?
       WHERE id = ?`
    ).run(
      targetStatus,
      nextVersion,
      comment ?? null,
      targetStatus,
      now,
      targetStatus,
      req.user!.id,
      targetStatus,
      now,
      now,
      dossier.id
    );

    db.prepare(
      'INSERT INTO dossier_versions (id, dossier_id, version_number, status, actor_id, comment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), dossier.id, nextVersion, targetStatus, req.user!.id, comment ?? '', now);

    // Approval publishes only explicitly verified, unambiguous source values.
    // A fresh approved dossier supersedes prior facts for this company/period; values
    // not verified in this revision stay unavailable instead of leaking stale data.
    if (targetStatus === 'APPROVED') {
      const extracted = db
        .prepare('SELECT fact_code, normalized_value, currency, unit, validation_status FROM extracted_values WHERE dossier_id = ?')
        .all(dossier.id) as Array<{
          fact_code: string;
          normalized_value: number | null;
          currency: string;
          unit: string;
          validation_status: string;
        }>;

      db.prepare('UPDATE financial_facts SET is_approved = 0, updated_at = ? WHERE company_id = ? AND period_label = ?')
        .run(now, dossier.company_id, dossier.period_label);

      for (const ev of selectPublishableFacts(extracted)) {
        db.prepare(
          `INSERT INTO financial_facts (id, company_id, period_label, fact_code, value, currency, unit, source_dossier_id, is_approved, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
           ON CONFLICT(company_id, period_label, fact_code) DO UPDATE SET
             value = excluded.value, currency = excluded.currency, unit = excluded.unit,
             is_approved = 1, source_dossier_id = excluded.source_dossier_id, updated_at = excluded.updated_at`
        ).run(
          crypto.randomUUID(), dossier.company_id, dossier.period_label, ev.fact_code,
          ev.normalized_value, ev.currency, ev.unit, dossier.id, now
        );
      }
    }

    const recipientRole = targetStatus === 'SUBMITTED' ? 'MANAGER' : 'CLIENT_ADMIN';
    createNotification({
      companyId: dossier.company_id,
      recipientRole,
      severity: targetStatus === 'REJECTED' || targetStatus === 'NEEDS_CORRECTION' ? 'WARNING' : 'INFO',
      titleFr: `Dossier ${dossier.period_label} : ${targetStatus}`,
      titleEn: `Dossier ${dossier.period_label}: ${targetStatus}`,
      titleAr: `حالة الملف ${dossier.period_label}: ${targetStatus}`,
      bodyFr: comment ? `${dossier.title} — ${comment}` : `${dossier.title} passé au statut ${targetStatus}.`,
      bodyEn: comment ? `${dossier.title} — ${comment}` : `${dossier.title} moved to ${targetStatus}.`,
      bodyAr: comment ? `${dossier.title} — ${comment}` : `انتقل ${dossier.title} إلى الحالة ${targetStatus}.`,
      targetTab: 'dossiers',
    });

    logAudit({
      companyId: dossier.company_id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: `DOSSIER_${targetStatus}`,
      entityType: 'dossier',
      entityId: dossier.id,
      details: { from: dossier.status, to: targetStatus, comment: comment ?? '' },
    });

    res.json(db.prepare('SELECT * FROM dossiers WHERE id = ?').get(dossier.id));
  });

  // Patch an extracted value manually (preserving full audit history)
  router.patch('/extracted-values/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const row = db.prepare('SELECT * FROM extracted_values WHERE id = ?').get(req.params.id) as
      | {
          id: string;
          dossier_id: string;
          company_id: string;
          period_label: string;
          fact_code: string;
          normalized_value: number | null;
          currency: string;
          unit: string;
        }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Extracted value not found.' });
      return;
    }
    if (!canAccessCompany(req.user!, row.company_id)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }
    if (!isManagerRole(req.user!.role)) {
      res.status(403).json({ error: 'Only an authorized manager can verify or correct extracted financial values.' });
      return;
    }

    const { normalizedValue, reason, validationStatus } = req.body as {
      normalizedValue?: number | null;
      reason?: string;
      validationStatus?: 'VERIFIED' | 'NEEDS_REVIEW' | 'REJECTED';
    };

    if (
      normalizedValue !== undefined &&
      normalizedValue !== null &&
      (typeof normalizedValue !== 'number' || !Number.isFinite(normalizedValue))
    ) {
      res.status(400).json({ error: 'normalizedValue must be a finite number or null.' });
      return;
    }
    if (validationStatus !== undefined && !['VERIFIED', 'NEEDS_REVIEW', 'REJECTED'].includes(validationStatus)) {
      res.status(400).json({ error: 'Unsupported extraction validation status.' });
      return;
    }

    const now = new Date().toISOString();
    const nextVal = normalizedValue === undefined ? row.normalized_value : normalizedValue;
    const nextStatus = validationStatus ?? 'VERIFIED';

    db.prepare(
      'INSERT INTO extracted_value_history (id, extracted_value_id, previous_value, new_value, reason, edited_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      crypto.randomUUID(),
      row.id,
      row.normalized_value,
      nextVal,
      reason?.trim() || 'Human verification correction',
      req.user!.id,
      now
    );

    db.prepare(
      'UPDATE extracted_values SET normalized_value = ?, validation_status = ?, reviewed_by = ?, updated_at = ? WHERE id = ?'
    ).run(nextVal, nextStatus, req.user!.id, now, row.id);

    // Keep the authoritative fact synchronized with the review state. A rejected,
    // pending, or cleared value must not remain usable by analysis or AI retrieval.
    const dossier = db.prepare('SELECT status FROM dossiers WHERE id = ?').get(row.dossier_id) as
      | { status: DossierStatus }
      | undefined;
    if (dossier && (dossier.status === 'APPROVED' || dossier.status === 'COMPLETED')) {
      db.prepare(
        `UPDATE financial_facts SET is_approved = 0, updated_at = ?
         WHERE company_id = ? AND period_label = ? AND fact_code = ? AND source_dossier_id = ?`
      ).run(now, row.company_id, row.period_label, row.fact_code, row.dossier_id);

      const dossierCandidates = db
        .prepare('SELECT fact_code, normalized_value, currency, unit, validation_status FROM extracted_values WHERE dossier_id = ?')
        .all(row.dossier_id) as Array<{
          fact_code: string;
          normalized_value: number | null;
          currency: string;
          unit: string;
          validation_status: string;
        }>;
      const publishable = selectPublishableFacts(dossierCandidates).find((fact) => fact.fact_code === row.fact_code);
      if (publishable) {
        db.prepare(
          `INSERT INTO financial_facts (id, company_id, period_label, fact_code, value, currency, unit, source_dossier_id, is_approved, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
           ON CONFLICT(company_id, period_label, fact_code) DO UPDATE SET
             value = excluded.value, currency = excluded.currency, unit = excluded.unit,
             source_dossier_id = excluded.source_dossier_id, is_approved = 1, updated_at = excluded.updated_at`
        ).run(
          crypto.randomUUID(), row.company_id, row.period_label, row.fact_code,
          publishable.normalized_value, publishable.currency, publishable.unit, row.dossier_id, now
        );
      }
    }

    logAudit({
      companyId: row.company_id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'EXTRACTED_VALUE_CORRECTED',
      entityType: 'extracted_value',
      entityId: row.id,
      details: { factCode: row.fact_code, from: row.normalized_value, to: nextVal, reason },
    });

    const history = db
      .prepare('SELECT * FROM extracted_value_history WHERE extracted_value_id = ? ORDER BY created_at DESC')
      .all(row.id);

    res.json({ updated: db.prepare('SELECT * FROM extracted_values WHERE id = ?').get(row.id), history });
  });

  // Launch automated end-to-end diagnosis pipeline on an approved dossier
  router.post('/dossiers/:id/launch-diagnosis', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const db = getDb();
    const dossier = db.prepare('SELECT * FROM dossiers WHERE id = ?').get(req.params.id) as
      | { id: string; company_id: string; period_label: string; status: DossierStatus; title: string }
      | undefined;

    if (!dossier) {
      res.status(404).json({ error: 'Dossier not found.' });
      return;
    }
    if (!canAccessCompany(req.user!, dossier.company_id)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    const check = canTransitionDossier(dossier.status, 'PROCESSING', req.user!.role);
    if (!check.allowed) {
      res.status(403).json({ error: check.reason });
      return;
    }

    const now = new Date().toISOString();
    const jobId = crypto.randomUUID();
    db.prepare(
      'INSERT INTO background_jobs (id, company_id, job_type, status, progress, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?, 20, ?, ?, ?)'
    ).run(jobId, dossier.company_id, 'DIAGNOSIS_PIPELINE', 'RUNNING', JSON.stringify({ dossierId: dossier.id }), now, now);

    db.prepare("UPDATE dossiers SET status = 'PROCESSING', updated_at = ? WHERE id = ?").run(now, dossier.id);

    // Diagnosis consumes only the reviewer-approved snapshot. Do not promote pending
    // extraction candidates here: diagnosis must never be a way around human review.
    const extracted = db
      .prepare('SELECT fact_code, normalized_value, currency, unit, validation_status FROM extracted_values WHERE dossier_id = ?')
      .all(dossier.id) as Array<{
        fact_code: string;
        normalized_value: number | null;
        currency: string;
        unit: string;
        validation_status: string;
      }>;

    for (const ev of selectPublishableFacts(extracted)) {
      db.prepare(
        `INSERT INTO financial_facts (id, company_id, period_label, fact_code, value, currency, unit, source_dossier_id, is_approved, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT(company_id, period_label, fact_code) DO UPDATE SET
           value = excluded.value, currency = excluded.currency, unit = excluded.unit,
           is_approved = 1, source_dossier_id = excluded.source_dossier_id, updated_at = excluded.updated_at`
      ).run(
        crypto.randomUUID(), dossier.company_id, dossier.period_label, ev.fact_code,
        ev.normalized_value, ev.currency, ev.unit, dossier.id, now
      );
    }

    const currentFacts = getFactsMap(dossier.company_id, dossier.period_label);
    const periods = (
      db
        .prepare('SELECT DISTINCT period_label FROM financial_facts WHERE company_id = ? AND is_approved = 1 ORDER BY period_label DESC')
        .all(dossier.company_id) as Array<{ period_label: string }>
    ).map((p) => p.period_label);
    const priorPeriod = periods.find((p) => p < dossier.period_label) ?? null;
    const priorFacts = priorPeriod ? getFactsMap(dossier.company_id, priorPeriod) : undefined;

    const formulas = loadFormulaCatalogFromDb();
    const indicators = calculateIndicators(currentFacts, formulas, priorFacts);
    const qualityIssues = checkFinancialDataQuality(currentFacts, priorFacts);
    const findings = detectFinancialFindings(indicators, currentFacts, priorFacts);

    const runId = crypto.randomUUID();
    const publishByDefault = isManagerRole(req.user!.role) ? 1 : 0;

    db.prepare(
      `INSERT INTO analysis_runs
        (id, company_id, dossier_id, period_label, prior_period_label, status, quality_issues_json, indicators_json, findings_json, is_published_to_client, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, 'COMPLETED', ?, ?, ?, ?, ?, ?)`
    ).run(
      runId,
      dossier.company_id,
      dossier.id,
      dossier.period_label,
      priorPeriod,
      JSON.stringify(qualityIssues),
      JSON.stringify(indicators),
      JSON.stringify(findings),
      publishByDefault,
      req.user!.id,
      now
    );

    // Trigger Autonomous Scenario Engine post-diagnosis
    const scenarios = generateAutonomousScenarios({
      baselineFacts: currentFacts,
      triggerSignals: findings.map((f) => f.id),
      formulas,
      targetCount: 25,
    });

    const scenRunId = crypto.randomUUID();
    db.prepare(
      'INSERT INTO scenario_runs (id, company_id, period_label, trigger_type, scenario_count, engine_version, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(scenRunId, dossier.company_id, dossier.period_label, 'AUTO_POST_DIAGNOSIS', scenarios.length, '1.0.0', req.user!.id, now);

    const insertScen = db.prepare(
      `INSERT INTO scenarios
        (id, scenario_run_id, company_id, period_label, fingerprint, name_fr, name_en, name_ar, family, severity, horizon, status, rationale_fr, rationale_en, rationale_ar, assumptions_json, indicators_json, baseline_deltas_json, limitations_json, mitigation_fr, mitigation_en, mitigation_ar, materiality_score, plausibility_score, novelty_score, overall_rank_score, is_published_to_client, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'GENERATED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    scenarios.forEach((sc, idx) => {
      insertScen.run(
        crypto.randomUUID(),
        scenRunId,
        dossier.company_id,
        dossier.period_label,
        sc.fingerprint,
        sc.nameFr,
        sc.nameEn,
        sc.nameAr,
        sc.family,
        sc.severity,
        sc.horizon,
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
        publishByDefault && idx < 6 ? 1 : 0,
        now
      );
    });

    db.prepare("UPDATE dossiers SET status = 'COMPLETED', updated_at = ? WHERE id = ?").run(now, dossier.id);
    db.prepare("UPDATE background_jobs SET status = 'COMPLETED', progress = 100, updated_at = ? WHERE id = ?").run(now, jobId);

    createNotification({
      companyId: dossier.company_id,
      recipientRole: 'MANAGER',
      severity: findings.some((f) => f.severity === 'CRITICAL') ? 'CRITICAL' : 'INFO',
      titleFr: `Diagnostic & ${scenarios.length} scénarios générés (${dossier.period_label})`,
      titleEn: `Diagnosis & ${scenarios.length} scenarios completed (${dossier.period_label})`,
      titleAr: `اكتمل التشخيص وتوليد ${scenarios.length} سيناريو (${dossier.period_label})`,
      bodyFr: `${findings.length} constat(s) détecté(s) pour ${dossier.title}.`,
      bodyEn: `${findings.length} finding(s) detected for ${dossier.title}.`,
      bodyAr: `تم رصد ${findings.length} ملاحظة لـ ${dossier.title}.`,
      targetTab: 'analysis',
    });

    logAudit({
      companyId: dossier.company_id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'DIAGNOSIS_COMPLETED',
      entityType: 'analysis_run',
      entityId: runId,
      details: { dossierId: dossier.id, indicatorCount: indicators.length, scenarioCount: scenarios.length },
    });

      res.json({ runId, scenRunId, indicators, qualityIssues, findings, scenarioCount: scenarios.length });
    } catch (err) {
      next(err);
    }
  });

  // ------------------------------------------------------------------
  // 4. FORMULAS & FINANCIAL ANALYSIS
  // ------------------------------------------------------------------
  router.get('/formulas', requireAuth, (_req, res) => {
    const db = getDb();
    res.json({ formulas: db.prepare('SELECT * FROM formula_versions ORDER BY family ASC, code ASC').all() });
  });

  router.patch('/formulas/:id/approve', requireAuth, requireRoles(['SYSTEM_OWNER', 'MANAGER']), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare("UPDATE formula_versions SET approval_status = 'APPROVED', approved_by = ? WHERE id = ?").run(
      req.user!.email,
      req.params.id
    );
    logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'FORMULA_APPROVED',
      entityType: 'formula_version',
      entityId: req.params.id,
      details: { approvedAt: now },
    });
    res.json(db.prepare('SELECT * FROM formula_versions WHERE id = ?').get(req.params.id));
  });

  router.get('/analysis/:companyId', requireAuth, (req: AuthenticatedRequest, res) => {
    const { companyId } = req.params;
    if (!canAccessCompany(req.user!, companyId)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    const db = getDb();
    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
    const periods = (
      db
        .prepare('SELECT DISTINCT period_label FROM financial_facts WHERE company_id = ? AND is_approved = 1 ORDER BY period_label ASC')
        .all(companyId) as Array<{ period_label: string }>
    ).map((p) => p.period_label);

    const requestedPeriod =
      typeof req.query.period === 'string' && periods.includes(req.query.period)
        ? req.query.period
        : periods[periods.length - 1] ?? null;

    const priorPeriod = requestedPeriod ? periods.filter((p) => p < requestedPeriod).pop() ?? null : null;
    const formulas = loadFormulaCatalogFromDb();

    const currentFacts = requestedPeriod ? getFactsMap(companyId, requestedPeriod) : {};
    const priorFacts = priorPeriod ? getFactsMap(companyId, priorPeriod) : undefined;
    const indicators = requestedPeriod ? calculateIndicators(currentFacts, formulas, priorFacts) : [];
    const qualityIssues = requestedPeriod ? checkFinancialDataQuality(currentFacts, priorFacts) : [];
    const findings = requestedPeriod ? detectFinancialFindings(indicators, currentFacts, priorFacts) : [];

    // Multi-period historical series for charts
    const series = periods.map((p) => {
      const f = getFactsMap(companyId, p);
      const inds = calculateIndicators(f, formulas);
      const m = new Map(inds.map((i) => [i.code, i.value]));
      return {
        period: p,
        revenue: f.revenue ?? null,
        ebitda: m.get('EBITDA') ?? null,
        netIncome: f.net_income ?? null,
        netDebt: m.get('NET_DEBT') ?? null,
        ebitdaMarginPct: m.get('EBITDA_MARGIN_PCT') ?? null,
        operatingMarginPct: m.get('OPERATING_MARGIN_PCT') ?? null,
        leverage: m.get('NET_DEBT_TO_EBITDA') ?? null,
        bfrDays: m.get('BFR_DAYS') ?? null,
      };
    });

    const runs = db
      .prepare('SELECT id, period_label, prior_period_label, status, is_published_to_client, created_at FROM analysis_runs WHERE company_id = ? ORDER BY created_at DESC LIMIT 10')
      .all(companyId);

    res.json({
      company,
      periods,
      activePeriod: requestedPeriod,
      priorPeriod,
      facts: currentFacts,
      indicators,
      qualityIssues,
      findings,
      series,
      runs,
      formulas,
    });
  });

  // ------------------------------------------------------------------
  // 5. AUTONOMOUS SCENARIO ENGINE
  // ------------------------------------------------------------------
  router.get('/scenarios/:companyId', requireAuth, (req: AuthenticatedRequest, res) => {
    const { companyId } = req.params;
    if (!canAccessCompany(req.user!, companyId)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    const db = getDb();
    const isClient = !isManagerRole(req.user!.role);
    const sql = isClient
      ? 'SELECT * FROM scenarios WHERE company_id = ? AND is_published_to_client = 1 ORDER BY overall_rank_score DESC'
      : 'SELECT * FROM scenarios WHERE company_id = ? ORDER BY created_at DESC, overall_rank_score DESC';

    const rows = db.prepare(sql).all(companyId);
    const runs = db
      .prepare('SELECT * FROM scenario_runs WHERE company_id = ? ORDER BY created_at DESC LIMIT 10')
      .all(companyId);

    res.json({ scenarios: rows, runs });
  });

  router.post('/scenarios/:companyId/generate', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { companyId } = req.params;
    if (!canAccessCompany(req.user!, companyId)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }
    if (req.user!.role === 'CLIENT_VIEWER' || req.user!.role === 'AUDITOR') {
      res.status(403).json({ error: 'Read-only role cannot trigger scenario generation.' });
      return;
    }

    const db = getDb();
    const { periodLabel, targetCount, allowCloudOptIn } = req.body as {
      periodLabel?: string;
      targetCount?: number;
      allowCloudOptIn?: boolean;
    };

    const periods = (
      db
        .prepare('SELECT DISTINCT period_label FROM financial_facts WHERE company_id = ? AND is_approved = 1 ORDER BY period_label DESC')
        .all(companyId) as Array<{ period_label: string }>
    ).map((p) => p.period_label);
    const activePeriod = periodLabel && periods.includes(periodLabel) ? periodLabel : periods[0];

    if (!activePeriod) {
      res.status(400).json({ error: 'No financial baseline available for this company yet.' });
      return;
    }

    const baselineFacts = getFactsMap(companyId, activePeriod);
    const formulas = loadFormulaCatalogFromDb();
    const indicators = calculateIndicators(baselineFacts, formulas);
    const findings = detectFinancialFindings(indicators, baselineFacts);

    const extraHypotheses = await proposeAiScenarioHypotheses({
      companyId,
      periodLabel: activePeriod,
      allowCloudOptIn: !!allowCloudOptIn,
    });

    const generated = generateAutonomousScenarios({
      baselineFacts,
      triggerSignals: findings.map((f) => f.id),
      formulas,
      targetCount: targetCount ?? 25,
      extraHypotheses,
    });

    const now = new Date().toISOString();
    const runId = crypto.randomUUID();
    db.prepare(
      'INSERT INTO scenario_runs (id, company_id, period_label, trigger_type, scenario_count, engine_version, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(runId, companyId, activePeriod, 'MANUAL_AUTONOMOUS_DISCOVERY', generated.length, '1.0.0', req.user!.id, now);

    // Deduplicate against already-stored fingerprints for this company/period
    const existingFps = new Set(
      (
        db
          .prepare('SELECT fingerprint FROM scenarios WHERE company_id = ? AND period_label = ?')
          .all(companyId, activePeriod) as Array<{ fingerprint: string }>
      ).map((r) => r.fingerprint)
    );

    const insertScen = db.prepare(
      `INSERT INTO scenarios
        (id, scenario_run_id, company_id, period_label, fingerprint, name_fr, name_en, name_ar, family, severity, horizon, status, rationale_fr, rationale_en, rationale_ar, assumptions_json, indicators_json, baseline_deltas_json, limitations_json, mitigation_fr, mitigation_en, mitigation_ar, materiality_score, plausibility_score, novelty_score, overall_rank_score, is_published_to_client, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'GENERATED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    let insertedCount = 0;
    const autoPublish = isManagerRole(req.user!.role) ? 1 : 0;

    for (const sc of generated) {
      if (existingFps.has(sc.fingerprint)) continue;
      existingFps.add(sc.fingerprint);
      insertedCount++;
      insertScen.run(
        crypto.randomUUID(),
        runId,
        companyId,
        activePeriod,
        sc.fingerprint,
        sc.nameFr,
        sc.nameEn,
        sc.nameAr,
        sc.family,
        sc.severity,
        sc.horizon,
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
        autoPublish && insertedCount <= 6 ? 1 : 0,
        now
      );
    }

    logAudit({
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'SCENARIOS_GENERATED',
      entityType: 'scenario_run',
      entityId: runId,
      details: { periodLabel: activePeriod, generated: generated.length, newlyStored: insertedCount },
    });

      res.status(201).json({
        runId,
        totalEvaluated: generated.length,
        newlyStored: insertedCount,
        deduplicatedSkipped: generated.length - insertedCount,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/scenarios/:id/status', requireAuth, requireRoles(['SYSTEM_OWNER', 'MANAGER']), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { status, isPublishedToClient } = req.body as {
      status?: 'APPROVED' | 'REJECTED' | 'ARCHIVED' | 'PUBLISHED';
      isPublishedToClient?: boolean;
    };
    const scen = db.prepare('SELECT * FROM scenarios WHERE id = ?').get(req.params.id) as
      | { id: string; company_id: string }
      | undefined;

    if (!scen) {
      res.status(404).json({ error: 'Scenario not found.' });
      return;
    }

    const publishFlag =
      isPublishedToClient !== undefined ? (isPublishedToClient ? 1 : 0) : status === 'PUBLISHED' || status === 'APPROVED' ? 1 : 0;

    db.prepare('UPDATE scenarios SET status = ?, is_published_to_client = ?, approved_by = ? WHERE id = ?').run(
      status ?? 'APPROVED',
      publishFlag,
      req.user!.id,
      scen.id
    );

    logAudit({
      companyId: scen.company_id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'SCENARIO_GOVERNANCE_UPDATED',
      entityType: 'scenario',
      entityId: scen.id,
      details: { status, publishFlag },
    });

    res.json(db.prepare('SELECT * FROM scenarios WHERE id = ?').get(scen.id));
  });

  router.post('/scenarios/:id/convert-to-action', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const scen = db.prepare('SELECT * FROM scenarios WHERE id = ?').get(req.params.id) as
      | {
          id: string;
          company_id: string;
          name_fr: string;
          name_en: string;
          name_ar: string;
          mitigation_fr: string;
          mitigation_en: string;
          severity: string;
        }
      | undefined;

    if (!scen) {
      res.status(404).json({ error: 'Scenario not found.' });
      return;
    }
    if (!canAccessCompany(req.user!, scen.company_id)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    const { ownerName, dueDate, targetIndicatorCode, baselineValue, targetValue } = req.body as {
      ownerName?: string;
      dueDate?: string;
      targetIndicatorCode?: string;
      baselineValue?: number | null;
      targetValue?: number | null;
    };

    const actionId = crypto.randomUUID();
    const now = new Date().toISOString();
    const due = dueDate || new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10);

    db.prepare(
      `INSERT INTO action_plans
        (id, company_id, title_fr, title_en, title_ar, description, linked_type, linked_ref_id, status, priority, owner_name, start_date, due_date, target_indicator_code, baseline_value, target_value, unit, evidence_required, evidence_provided, latest_assessment, assessment_note, created_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'SCENARIO', ?, 'APPROVED', ?, ?, ?, ?, ?, ?, ?, '%', 'États financiers approuvés de la période suivante', 0, 'NOT_EVIDENCED', 'Plan créé depuis scénario — en attente de preuve périodique.', ?, ?)`
    ).run(
      actionId,
      scen.company_id,
      `Mitigation : ${scen.name_fr}`,
      `Mitigation: ${scen.name_en}`,
      `إجراء وقائي: ${scen.name_ar}`,
      scen.mitigation_fr,
      scen.id,
      scen.severity === 'SEVERE_STRESS' ? 'CRITICAL' : 'HIGH',
      ownerName?.trim() || 'Direction Financière',
      now.slice(0, 10),
      due,
      targetIndicatorCode ?? null,
      baselineValue ?? null,
      targetValue ?? null,
      req.user!.id,
      now
    );

    logAudit({
      companyId: scen.company_id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'SCENARIO_CONVERTED_TO_ACTION',
      entityType: 'action_plan',
      entityId: actionId,
      details: { scenarioId: scen.id },
    });

    res.status(201).json(db.prepare('SELECT * FROM action_plans WHERE id = ?').get(actionId));
  });

  // ------------------------------------------------------------------
  // 6. BOND ISSUANCE & FINANCING MODULE
  // ------------------------------------------------------------------
  router.get('/bond-studies/:companyId', requireAuth, (req: AuthenticatedRequest, res) => {
    const { companyId } = req.params;
    if (!canAccessCompany(req.user!, companyId)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }
    const db = getDb();
    const studies = db.prepare('SELECT * FROM bond_studies WHERE company_id = ? ORDER BY updated_at DESC').all(companyId);

    // Also pull latest baseline financials for debt/EBITDA impact
    const periods = (
      db
        .prepare('SELECT DISTINCT period_label FROM financial_facts WHERE company_id = ? AND is_approved = 1 ORDER BY period_label DESC')
        .all(companyId) as Array<{ period_label: string }>
    ).map((p) => p.period_label);
    const latestFacts = periods[0] ? getFactsMap(companyId, periods[0]) : {};
    const indicators = periods[0] ? calculateIndicators(latestFacts, DEFAULT_FORMULA_CATALOG) : [];
    const byCode = new Map(indicators.map((i) => [i.code, i.value]));

    res.json({
      studies,
      baselineContext: {
        period: periods[0] ?? null,
        existingNetDebt: byCode.get('NET_DEBT') ?? null,
        baselineEbitda: byCode.get('EBITDA') ?? null,
        existingInterestExpense: latestFacts.interest_expense ?? null,
      },
    });
  });

  router.post('/bond-studies/:companyId', requireAuth, (req: AuthenticatedRequest, res) => {
    const { companyId } = req.params;
    if (!canAccessCompany(req.user!, companyId)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }
    if (req.user!.role === 'CLIENT_VIEWER' || req.user!.role === 'AUDITOR') {
      res.status(403).json({ error: 'Read-only role cannot create bond studies.' });
      return;
    }

    const { title, intendedUse, targetAmount, currency, targetFundingDate, autoSuggest, referenceCouponPct, referenceFeePct } =
      req.body as {
        title?: string;
        intendedUse?: string;
        targetAmount?: number;
        currency?: string;
        targetFundingDate?: string;
        autoSuggest?: boolean;
        referenceCouponPct?: number | null;
        referenceFeePct?: number | null;
      };

    if (!title?.trim() || !targetAmount || targetAmount <= 0) {
      res.status(400).json({ error: 'Valid title and positive targetAmount are required.' });
      return;
    }

    const tranches = autoSuggest
      ? suggestBondTranches({
          targetAmount,
          currency: currency || 'MAD',
          referenceCouponPct: referenceCouponPct ?? null,
          referenceFeePct: referenceFeePct ?? null,
        })
      : [];

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const db = getDb();
    db.prepare(
      `INSERT INTO bond_studies
        (id, company_id, title, intended_use, target_amount, currency, target_funding_date, rate_shock_bps, funding_fulfillment_pct, tranches_json, status, created_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 100, ?, 'PRELIMINARY', ?, ?)`
    ).run(
      id,
      companyId,
      title.trim(),
      intendedUse?.trim() || 'Refinancement et investissements stratégiques',
      targetAmount,
      currency || 'MAD',
      targetFundingDate || '2026-12-31',
      JSON.stringify(tranches),
      req.user!.id,
      now
    );

    logAudit({
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'BOND_STUDY_CREATED',
      entityType: 'bond_study',
      entityId: id,
    });

    res.status(201).json(db.prepare('SELECT * FROM bond_studies WHERE id = ?').get(id));
  });

  router.put('/bond-studies/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const study = db.prepare('SELECT * FROM bond_studies WHERE id = ?').get(req.params.id) as
      | { id: string; company_id: string }
      | undefined;

    if (!study) {
      res.status(404).json({ error: 'Bond study not found.' });
      return;
    }
    if (!canAccessCompany(req.user!, study.company_id)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }
    if (req.user!.role === 'CLIENT_VIEWER' || req.user!.role === 'AUDITOR') {
      res.status(403).json({ error: 'Read-only role cannot modify bond studies.' });
      return;
    }

    const { targetAmount, rateShockBps, fundingFulfillmentPct, tranches, status } = req.body as {
      targetAmount?: number;
      rateShockBps?: number;
      fundingFulfillmentPct?: number;
      tranches?: BondTrancheInput[];
      status?: string;
    };

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE bond_studies
       SET target_amount = COALESCE(?, target_amount),
           rate_shock_bps = COALESCE(?, rate_shock_bps),
           funding_fulfillment_pct = COALESCE(?, funding_fulfillment_pct),
           tranches_json = COALESCE(?, tranches_json),
           status = COALESCE(?, status),
           updated_at = ?
       WHERE id = ?`
    ).run(
      targetAmount ?? null,
      rateShockBps ?? null,
      fundingFulfillmentPct ?? null,
      tranches ? JSON.stringify(tranches) : null,
      status ?? null,
      now,
      study.id
    );

    logAudit({
      companyId: study.company_id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'BOND_STUDY_UPDATED',
      entityType: 'bond_study',
      entityId: study.id,
    });

    res.json(db.prepare('SELECT * FROM bond_studies WHERE id = ?').get(study.id));
  });

  router.post('/bond-studies/:companyId/simulate', requireAuth, (req: AuthenticatedRequest, res) => {
    const { companyId } = req.params;
    if (!canAccessCompany(req.user!, companyId)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }
    const { targetAmount, tranches, rateShockBps, fundingFulfillmentPct } = req.body as {
      targetAmount: number;
      tranches: BondTrancheInput[];
      rateShockBps?: number;
      fundingFulfillmentPct?: number;
    };

    const db = getDb();
    const periods = (
      db
        .prepare('SELECT DISTINCT period_label FROM financial_facts WHERE company_id = ? AND is_approved = 1 ORDER BY period_label DESC')
        .all(companyId) as Array<{ period_label: string }>
    ).map((p) => p.period_label);
    const latestFacts = periods[0] ? getFactsMap(companyId, periods[0]) : {};
    const indicators = periods[0] ? calculateIndicators(latestFacts, DEFAULT_FORMULA_CATALOG) : [];
    const byCode = new Map(indicators.map((i) => [i.code, i.value]));

    const simulation = simulateBondStudy({
      targetFinancingAmount: targetAmount,
      tranches: tranches ?? [],
      existingNetDebt: byCode.get('NET_DEBT') ?? null,
      baselineEbitda: byCode.get('EBITDA') ?? null,
      existingInterestExpense: latestFacts.interest_expense ?? null,
      rateShockBps: rateShockBps ?? 0,
      fundingFulfillmentPct: fundingFulfillmentPct ?? 100,
    });

    res.json({ simulation });
  });

  // ------------------------------------------------------------------
  // 7. ACTION PLANS & MONITORING ENGINE
  // ------------------------------------------------------------------
  router.get('/action-plans/:companyId', requireAuth, (req: AuthenticatedRequest, res) => {
    const { companyId } = req.params;
    if (!canAccessCompany(req.user!, companyId)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }
    const db = getDb();
    const actions = db.prepare('SELECT * FROM action_plans WHERE company_id = ? ORDER BY due_date ASC').all(companyId);
    res.json({ actions });
  });

  router.post('/action-plans/:companyId', requireAuth, (req: AuthenticatedRequest, res) => {
    const { companyId } = req.params;
    if (!canAccessCompany(req.user!, companyId)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }
    if (req.user!.role === 'CLIENT_VIEWER' || req.user!.role === 'AUDITOR') {
      res.status(403).json({ error: 'Read-only role cannot create action plans.' });
      return;
    }

    const {
      titleFr,
      titleEn,
      titleAr,
      description,
      priority,
      ownerName,
      dueDate,
      targetIndicatorCode,
      baselineValue,
      targetValue,
      unit,
      evidenceRequired,
    } = req.body as {
      titleFr?: string;
      titleEn?: string;
      titleAr?: string;
      description?: string;
      priority?: string;
      ownerName?: string;
      dueDate?: string;
      targetIndicatorCode?: string | null;
      baselineValue?: number | null;
      targetValue?: number | null;
      unit?: string | null;
      evidenceRequired?: string;
    };

    if (!titleFr?.trim() || !ownerName?.trim() || !dueDate?.trim()) {
      res.status(400).json({ error: 'titleFr, ownerName, and dueDate are required.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const db = getDb();
    db.prepare(
      `INSERT INTO action_plans
        (id, company_id, title_fr, title_en, title_ar, description, linked_type, status, priority, owner_name, start_date, due_date, target_indicator_code, baseline_value, target_value, unit, evidence_required, evidence_provided, latest_assessment, assessment_note, created_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'MANUAL', 'APPROVED', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'NOT_EVIDENCED', 'Action créée — en attente de vérification sur la période suivante.', ?, ?)`
    ).run(
      id,
      companyId,
      titleFr.trim(),
      titleEn?.trim() || titleFr.trim(),
      titleAr?.trim() || titleFr.trim(),
      description?.trim() || '',
      priority || 'HIGH',
      ownerName.trim(),
      now.slice(0, 10),
      dueDate.trim(),
      targetIndicatorCode ?? null,
      baselineValue ?? null,
      targetValue ?? null,
      unit ?? '',
      evidenceRequired?.trim() || 'États financiers approuvés',
      req.user!.id,
      now
    );

    db.prepare(
      'INSERT INTO task_status_history (id, action_plan_id, from_status, to_status, comment, actor_id, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), id, 'APPROVED', 'Action plan initialized', req.user!.id, now);

    logAudit({
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'ACTION_PLAN_CREATED',
      entityType: 'action_plan',
      entityId: id,
    });

    res.status(201).json(db.prepare('SELECT * FROM action_plans WHERE id = ?').get(id));
  });

  router.patch('/action-plans/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const action = db.prepare('SELECT * FROM action_plans WHERE id = ?').get(req.params.id) as
      | { id: string; company_id: string; status: TaskStatus }
      | undefined;

    if (!action) {
      res.status(404).json({ error: 'Action plan not found.' });
      return;
    }
    if (!canAccessCompany(req.user!, action.company_id)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    const { status, comment, evidenceProvided } = req.body as {
      status?: TaskStatus;
      comment?: string;
      evidenceProvided?: boolean;
    };

    const now = new Date().toISOString();
    const nextStatus = status ?? action.status;

    db.prepare(
      'UPDATE action_plans SET status = ?, evidence_provided = COALESCE(?, evidence_provided), updated_at = ? WHERE id = ?'
    ).run(nextStatus, evidenceProvided !== undefined ? (evidenceProvided ? 1 : 0) : null, now, action.id);

    db.prepare(
      'INSERT INTO task_status_history (id, action_plan_id, from_status, to_status, comment, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), action.id, action.status, nextStatus, comment ?? '', req.user!.id, now);

    res.json(db.prepare('SELECT * FROM action_plans WHERE id = ?').get(action.id));
  });

  router.post('/action-plans/:id/evaluate', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const action = db.prepare('SELECT * FROM action_plans WHERE id = ?').get(req.params.id) as
      | {
          id: string;
          company_id: string;
          status: TaskStatus;
          due_date: string;
          target_indicator_code: string | null;
          baseline_value: number | null;
          target_value: number | null;
          evidence_provided: number;
          title_fr: string;
        }
      | undefined;

    if (!action) {
      res.status(404).json({ error: 'Action plan not found.' });
      return;
    }
    if (!canAccessCompany(req.user!, action.company_id)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    const { measuredOverride } = req.body as { measuredOverride?: number | null };

    // Pull latest period value from approved financial engine if not overridden
    let measuredVal: number | null = measuredOverride ?? null;
    if (measuredVal === null && action.target_indicator_code) {
      const periods = (
        db
          .prepare('SELECT DISTINCT period_label FROM financial_facts WHERE company_id = ? AND is_approved = 1 ORDER BY period_label DESC')
          .all(action.company_id) as Array<{ period_label: string }>
      ).map((p) => p.period_label);
      if (periods[0]) {
        const facts = getFactsMap(action.company_id, periods[0]);
        const inds = calculateIndicators(facts, loadFormulaCatalogFromDb());
        measuredVal = inds.find((i) => i.code === action.target_indicator_code)?.value ?? null;
      }
    }

    const evalRes = evaluateActionTaskOutcome({
      taskId: action.id,
      status: action.status,
      dueDate: action.due_date,
      referenceDate: new Date().toISOString().slice(0, 10),
      targetIndicatorCode: action.target_indicator_code,
      baselineValue: action.baseline_value,
      targetValue: action.target_value,
      measuredNextPeriodValue: measuredVal,
      evidenceProvided: action.evidence_provided === 1 || measuredVal !== null,
    });

    const now = new Date().toISOString();
    db.prepare(
      'UPDATE action_plans SET status = ?, latest_assessment = ?, assessment_note = ?, evidence_provided = ?, updated_at = ? WHERE id = ?'
    ).run(
      evalRes.recommendedStatus,
      evalRes.assessment,
      evalRes.explanationFr,
      measuredVal !== null ? 1 : action.evidence_provided,
      now,
      action.id
    );

    if (evalRes.requiresFollowUp) {
      createNotification({
        companyId: action.company_id,
        recipientRole: 'MANAGER',
        severity: evalRes.assessment === 'NOT_ACHIEVED' ? 'CRITICAL' : 'WARNING',
        titleFr: `Suivi action : ${evalRes.assessment}`,
        titleEn: `Action monitoring: ${evalRes.assessment}`,
        titleAr: `متابعة الإجراء: ${evalRes.assessment}`,
        bodyFr: `${action.title_fr} — ${evalRes.explanationFr}`,
        bodyEn: `${action.title_fr} — ${evalRes.explanationEn}`,
        bodyAr: `${action.title_fr} — ${evalRes.explanationAr}`,
        targetTab: 'actions',
      });
    }

    res.json({ evaluation: evalRes, action: db.prepare('SELECT * FROM action_plans WHERE id = ?').get(action.id) });
  });

  // ------------------------------------------------------------------
  // 8. COMPANY-SCOPED AI ASSISTANT
  // ------------------------------------------------------------------
  router.get('/assistant/:companyId/history', requireAuth, (req: AuthenticatedRequest, res) => {
    const { companyId } = req.params;
    if (!canAccessCompany(req.user!, companyId)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }
    const db = getDb();
    const conv = db
      .prepare('SELECT * FROM ai_conversations WHERE company_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(companyId, req.user!.id) as { id: string } | undefined;

    if (!conv) {
      res.json({ conversationId: null, messages: [] });
      return;
    }

    const messages = db
      .prepare('SELECT * FROM ai_messages WHERE conversation_id = ? ORDER BY created_at ASC')
      .all(conv.id);
    res.json({ conversationId: conv.id, messages });
  });

  router.post('/assistant/:companyId/chat', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { companyId } = req.params;
    if (!canAccessCompany(req.user!, companyId)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    const { question, periodLabel, language, allowCloudOptIn } = req.body as {
      question?: string;
      periodLabel?: string;
      language?: 'fr' | 'en' | 'ar';
      allowCloudOptIn?: boolean;
    };

    if (!question?.trim()) {
      res.status(400).json({ error: 'Question cannot be empty.' });
      return;
    }

    const db = getDb();
    const now = new Date().toISOString();
    let conv = db
      .prepare('SELECT * FROM ai_conversations WHERE company_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(companyId, req.user!.id) as { id: string } | undefined;

    if (!conv) {
      const cid = crypto.randomUUID();
      db.prepare('INSERT INTO ai_conversations (id, company_id, user_id, title, created_at) VALUES (?, ?, ?, ?, ?)').run(
        cid,
        companyId,
        req.user!.id,
        'Analyse financière assistée',
        now
      );
      conv = { id: cid };
    }

    db.prepare(
      'INSERT INTO ai_messages (id, conversation_id, role, content, citations_json, model_used, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), conv.id, 'user', question.trim(), '[]', 'user', now);

    const reply = await askCompanyAssistant({
      companyId,
      periodLabel,
      question: question.trim(),
      language: language ?? 'fr',
      allowCloudOptIn: !!allowCloudOptIn,
    });

    const msgId = crypto.randomUUID();
    db.prepare(
      'INSERT INTO ai_messages (id, conversation_id, role, content, citations_json, model_used, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(msgId, conv.id, 'assistant', reply.answer, JSON.stringify(reply.citations), reply.modelUsed, new Date().toISOString());

    logAudit({
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'AI_ASSISTANT_QUERIED',
      entityType: 'ai_conversation',
      entityId: conv.id,
      details: { mode: reply.mode, model: reply.modelUsed },
    });

      res.json({ conversationId: conv.id, reply });
    } catch (err) {
      next(err);
    }
  });

  // ------------------------------------------------------------------
  // 9. REPORTS & REAL EXPORTS (XLSX / CSV / JSON)
  // ------------------------------------------------------------------
  router.get('/reports/:companyId/export', requireAuth, (req: AuthenticatedRequest, res) => {
    const { companyId } = req.params;
    if (!canAccessCompany(req.user!, companyId)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    const format = (typeof req.query.format === 'string' ? req.query.format : 'xlsx').toLowerCase();
    const db = getDb();
    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId) as {
      display_name: string;
      company_code: string;
      currency: string;
    };
    const periods = (
      db
        .prepare('SELECT DISTINCT period_label FROM financial_facts WHERE company_id = ? AND is_approved = 1 ORDER BY period_label DESC')
        .all(companyId) as Array<{ period_label: string }>
    ).map((p) => p.period_label);
    const activePeriod =
      typeof req.query.period === 'string' && periods.includes(req.query.period) ? req.query.period : periods[0] ?? '2025';
    const priorPeriod = periods.find((p) => p < activePeriod) ?? null;

    const currentFacts = getFactsMap(companyId, activePeriod);
    const priorFacts = priorPeriod ? getFactsMap(companyId, priorPeriod) : undefined;
    const formulas = loadFormulaCatalogFromDb();
    const indicators = calculateIndicators(currentFacts, formulas, priorFacts);
    const scenarios = db
      .prepare('SELECT name_fr, family, severity, horizon, overall_rank_score, status FROM scenarios WHERE company_id = ? ORDER BY overall_rank_score DESC LIMIT 25')
      .all(companyId);
    const actions = db
      .prepare('SELECT title_fr, status, latest_assessment, due_date, owner_name, baseline_value, target_value FROM action_plans WHERE company_id = ?')
      .all(companyId);

    logAudit({
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'REPORT_EXPORTED',
      entityType: 'report',
      entityId: companyId,
      details: { format, period: activePeriod },
    });

    if (format === 'csv') {
      const header = 'IndicatorCode,Version,Value,Unit,Status,PriorValue,VarianceAbs,VariancePct,DataNature\n';
      const lines = indicators
        .map(
          (i) =>
            `${i.code},${i.version},${i.value ?? ''},${i.unit},${i.status},${i.priorValue ?? ''},${i.varianceAbs ?? ''},${i.variancePct ?? ''},APPROVED_ACTUAL`
        )
        .join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${company.company_code}_${activePeriod}_report.csv"`);
      res.send(header + lines);
      return;
    }

    if (format === 'xlsx') {
      const wb = XLSX.utils.book_new();
      const wsInd = XLSX.utils.json_to_sheet(
        indicators.map((i) => ({
          Code: i.code,
          FormulaVersion: i.version,
          Value: i.value ?? 'N/A',
          Unit: i.unit,
          Status: i.status,
          PriorValue: i.priorValue ?? 'N/A',
          VarianceAbs: i.varianceAbs ?? 'N/A',
          VariancePct: i.variancePct ?? 'N/A',
          DataClassification: 'ACTUAL_APPROVED',
        }))
      );
      XLSX.utils.book_append_sheet(wb, wsInd, 'Indicators_Actuals');

      const wsScen = XLSX.utils.json_to_sheet(
        (scenarios as Array<Record<string, unknown>>).map((s) => ({
          ...s,
          DataClassification: 'CONDITIONAL_SIMULATION',
        }))
      );
      XLSX.utils.book_append_sheet(wb, wsScen, 'Scenarios_Simulations');

      const wsAct = XLSX.utils.json_to_sheet(actions as Array<Record<string, unknown>>);
      XLSX.utils.book_append_sheet(wb, wsAct, 'Action_Monitoring');

      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${company.company_code}_${activePeriod}_report.xlsx"`);
      res.send(buf);
      return;
    }

    res.json({
      company,
      period: activePeriod,
      generatedAt: new Date().toISOString(),
      indicators,
      scenarios,
      actions,
    });
  });

  // ------------------------------------------------------------------
  // 10. NOTIFICATIONS, USERS, AUDIT LOG, JOBS, SETTINGS, BACKUPS
  // ------------------------------------------------------------------
  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.user!;
    let rows: unknown[];
    if (isManagerRole(user.role)) {
      rows = db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50').all();
    } else if (user.companyIds.length === 0) {
      rows = [];
    } else {
      const ph = user.companyIds.map(() => '?').join(',');
      rows = db
        .prepare(`SELECT * FROM notifications WHERE company_id IN (${ph}) ORDER BY created_at DESC LIMIT 50`)
        .all(...user.companyIds);
    }
    res.json({ notifications: rows });
  });

  router.patch('/notifications/:id/read', requireAuth, (req, res) => {
    const db = getDb();
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  router.get('/users', requireAuth, requireRoles(['SYSTEM_OWNER', 'MANAGER']), (_req, res) => {
    const db = getDb();
    const users = db
      .prepare('SELECT id, email, full_name, role, is_active, mfa_enabled, created_at FROM users ORDER BY created_at DESC')
      .all();
    const memberships = db.prepare('SELECT * FROM company_memberships').all();
    res.json({ users, memberships });
  });

  router.post('/users', requireAuth, requireRoles(['SYSTEM_OWNER', 'MANAGER']), (req: AuthenticatedRequest, res) => {
    const { email, fullName, password, role, companyIds } = req.body as {
      email?: string;
      fullName?: string;
      password?: string;
      role?: UserRole;
      companyIds?: string[];
    };

    if (!email?.trim() || !fullName?.trim() || !password || password.length < 8 || !role) {
      res.status(400).json({ error: 'email, fullName, password (min 8 chars), and role are required.' });
      return;
    }

    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const cleanEmail = email.trim().toLowerCase();

    try {
      db.prepare(
        'INSERT INTO users (id, email, full_name, role, password_hash, is_active, mfa_enabled, created_at) VALUES (?, ?, ?, ?, ?, 1, 0, ?)'
      ).run(id, cleanEmail, fullName.trim(), role, hashPassword(password), now);
    } catch {
      res.status(409).json({ error: 'A user with this email already exists.' });
      return;
    }

    if (Array.isArray(companyIds)) {
      for (const cid of companyIds) {
        db.prepare(
          'INSERT OR IGNORE INTO company_memberships (id, user_id, company_id, membership_role, created_at) VALUES (?, ?, ?, ?, ?)'
        ).run(crypto.randomUUID(), id, cid, role, now);
      }
    }

    logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: id,
      details: { email: cleanEmail, role, companyIds },
    });

    res.status(201).json({ id, email: cleanEmail, full_name: fullName.trim(), role });
  });

  router.get('/audit', requireAuth, requireRoles(['SYSTEM_OWNER', 'MANAGER', 'AUDITOR']), (_req, res) => {
    const db = getDb();
    res.json({
      events: db.prepare('SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 120').all(),
      jobs: db.prepare('SELECT * FROM background_jobs ORDER BY created_at DESC LIMIT 40').all(),
    });
  });

  router.get('/system/settings', requireAuth, (_req, res) => {
    const db = getDb();
    const rows = db.prepare('SELECT key, value, updated_at FROM system_settings').all() as Array<{
      key: string;
      value: string;
    }>;
    const settings: Record<string, string> = {};
    for (const r of rows) settings[r.key] = r.value;
    res.json({
      settings,
      geminiConfigured: !!process.env.GEMINI_API_KEY,
    });
  });

  router.patch('/system/settings', requireAuth, requireRoles(['SYSTEM_OWNER', 'MANAGER']), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const updates = req.body as Record<string, string>;
    const allowedKeys = new Set([
      'local_only_mode',
      'ai_provider',
      'ollama_base_url',
      'ollama_model',
      'default_language',
      'timezone',
      'allow_client_launch_diagnosis',
    ]);
    const now = new Date().toISOString();
    for (const [k, v] of Object.entries(updates)) {
      if (allowedKeys.has(k)) {
        db.prepare(
          'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
        ).run(k, String(v), now);
      }
    }

    logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'SYSTEM_SETTINGS_UPDATED',
      entityType: 'system_settings',
      details: updates,
    });

    res.json({ ok: true });
  });

  router.get('/system/backups', requireAuth, requireRoles(['SYSTEM_OWNER', 'MANAGER']), (_req, res) => {
    const db = getDb();
    res.json({
      backups: db.prepare('SELECT * FROM backup_records ORDER BY created_at DESC LIMIT 20').all(),
    });
  });

  router.post('/system/backups', requireAuth, requireRoles(['SYSTEM_OWNER', 'MANAGER']), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const fileName = `backup_${now.replace(/[:.]/g, '-')}.json`;
    const targetPath = path.resolve(BACKUP_DIR, fileName);
    if (!targetPath.startsWith(BACKUP_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid backup path.' });
      return;
    }

    const dbBytes = fs.readFileSync(DB_PATH);
    const uploadsList = fs.readdirSync(UPLOAD_DIR).map((fname) => {
      const fpath = path.resolve(UPLOAD_DIR, fname);
      return { name: fname, base64: fs.readFileSync(fpath).toString('base64') };
    });

    const bundle = JSON.stringify({
      version: 1,
      createdAt: now,
      dbBase64: dbBytes.toString('base64'),
      uploads: uploadsList,
    });
    fs.writeFileSync(targetPath, bundle, 'utf-8');
    const stat = fs.statSync(targetPath);
    const sha256 = crypto.createHash('sha256').update(bundle).digest('hex');

    db.prepare(
      'INSERT INTO backup_records (id, file_name, size_bytes, sha256_hash, includes_documents, created_by, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)'
    ).run(id, fileName, stat.size, sha256, req.user!.email, now);

    logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'BACKUP_CREATED',
      entityType: 'backup',
      entityId: id,
      details: { fileName, sizeBytes: stat.size },
    });

    res.status(201).json(db.prepare('SELECT * FROM backup_records WHERE id = ?').get(id));
  });

  router.post('/system/backups/:id/restore', requireAuth, requireRoles(['SYSTEM_OWNER']), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const rec = db.prepare('SELECT * FROM backup_records WHERE id = ?').get(req.params.id) as
      | { id: string; file_name: string; sha256_hash: string }
      | undefined;

    if (!rec) {
      res.status(404).json({ error: 'Backup record not found.' });
      return;
    }

    const backupPath = path.resolve(BACKUP_DIR, path.basename(rec.file_name));
    if (!backupPath.startsWith(BACKUP_DIR + path.sep) || !fs.existsSync(backupPath)) {
      res.status(404).json({ error: 'Backup file missing from local disk.' });
      return;
    }

    const raw = fs.readFileSync(backupPath, 'utf-8');
    const actualHash = crypto.createHash('sha256').update(raw).digest('hex');
    if (actualHash !== rec.sha256_hash) {
      res.status(422).json({ error: 'Backup integrity check failed (SHA-256 mismatch).' });
      return;
    }

    const parsed = JSON.parse(raw) as {
      dbBase64: string;
      uploads: Array<{ name: string; base64: string }>;
    };

    resetDbConnection();
    fs.writeFileSync(DB_PATH, Buffer.from(parsed.dbBase64, 'base64'));
    for (const u of parsed.uploads ?? []) {
      const dest = path.resolve(UPLOAD_DIR, path.basename(u.name));
      if (dest.startsWith(UPLOAD_DIR + path.sep)) {
        fs.writeFileSync(dest, Buffer.from(u.base64, 'base64'));
      }
    }

    // Reopen fresh connection & audit
    getDb();
    logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'BACKUP_RESTORED',
      entityType: 'backup',
      entityId: rec.id,
    });

    res.json({ ok: true, restoredAt: new Date().toISOString() });
  });

  // Overview summary endpoint (Manager portfolio OR Client company summary)
  router.get('/overview', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.user!;
    const companyFilter = typeof req.query.companyId === 'string' ? req.query.companyId : null;

    if (companyFilter && !canAccessCompany(user, companyFilter)) {
      res.status(403).json({ error: 'Cross-company access denied.' });
      return;
    }

    const authorizedCompanies = isManagerRole(user.role)
      ? (db.prepare('SELECT * FROM companies WHERE is_archived = 0').all() as Array<{ id: string; display_name: string; currency: string; is_demo: number }>)
      : user.companyIds.length > 0
      ? (db
          .prepare(`SELECT * FROM companies WHERE id IN (${user.companyIds.map(() => '?').join(',')}) AND is_archived = 0`)
          .all(...user.companyIds) as Array<{ id: string; display_name: string; currency: string; is_demo: number }>)
      : [];

    const targetIds = companyFilter ? [companyFilter] : authorizedCompanies.map((c) => c.id);
    if (targetIds.length === 0) {
      res.json({ companies: [], pendingDossiers: [], overdueActions: [], unreadNotifications: 0, companySummaries: [] });
      return;
    }

    const ph = targetIds.map(() => '?').join(',');
    const pendingDossiers = db
      .prepare(
        `SELECT d.*, c.display_name as company_name FROM dossiers d JOIN companies c ON c.id = d.company_id
         WHERE d.company_id IN (${ph}) AND d.status IN ('SUBMITTED', 'UNDER_REVIEW', 'NEEDS_CORRECTION', 'APPROVED')
         ORDER BY d.updated_at DESC LIMIT 10`
      )
      .all(...targetIds);

    const overdueActions = db
      .prepare(
        `SELECT a.*, c.display_name as company_name FROM action_plans a JOIN companies c ON c.id = a.company_id
         WHERE a.company_id IN (${ph}) AND (a.status = 'OVERDUE' OR a.latest_assessment IN ('NOT_ACHIEVED', 'NOT_EVIDENCED'))
         ORDER BY a.due_date ASC LIMIT 10`
      )
      .all(...targetIds);

    const unreadRow = db
      .prepare(`SELECT COUNT(*) as cnt FROM notifications WHERE company_id IN (${ph}) AND is_read = 0`)
      .get(...targetIds) as { cnt: number };

    const formulas = loadFormulaCatalogFromDb();
    const companySummaries = authorizedCompanies
      .filter((c) => !companyFilter || c.id === companyFilter)
      .map((c) => {
        const periods = (
          db
            .prepare('SELECT DISTINCT period_label FROM financial_facts WHERE company_id = ? AND is_approved = 1 ORDER BY period_label DESC')
            .all(c.id) as Array<{ period_label: string }>
        ).map((p) => p.period_label);
        const latest = periods[0] ?? null;
        const prior = periods[1] ?? null;
        const facts = latest ? getFactsMap(c.id, latest) : {};
        const inds = latest ? calculateIndicators(facts, formulas, prior ? getFactsMap(c.id, prior) : undefined) : [];
        const m = new Map(inds.map((i) => [i.code, i]));
        const scenCount = (
          db.prepare('SELECT COUNT(*) as cnt FROM scenarios WHERE company_id = ?').get(c.id) as { cnt: number }
        ).cnt;

        return {
          companyId: c.id,
          displayName: c.display_name,
          currency: c.currency,
          isDemo: c.is_demo === 1,
          latestPeriod: latest,
          revenue: m.get('REVENUE')?.value ?? null,
          ebitdaMarginPct: m.get('EBITDA_MARGIN_PCT')?.value ?? null,
          netDebtToEbitda: m.get('NET_DEBT_TO_EBITDA')?.value ?? null,
          bfrDays: m.get('BFR_DAYS')?.value ?? null,
          scenarioCount: scenCount,
        };
      });

    res.json({
      companies: authorizedCompanies,
      pendingDossiers,
      overdueActions,
      unreadNotifications: unreadRow.cnt,
      companySummaries,
    });
  });

  // Clean error handler for multer/upload errors
  router.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(400).json({ error: err.message || 'Invalid request.' });
  });

  return router;
}
