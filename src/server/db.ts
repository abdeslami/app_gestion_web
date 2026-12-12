import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOAD_DIR = path.resolve(DATA_DIR, 'uploads');
export const BACKUP_DIR = path.resolve(DATA_DIR, 'backups');
export const DB_PATH = path.resolve(DATA_DIR, 'platform.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

let _db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!_db) {
    _db = new DatabaseSync(DB_PATH);
    _db.exec('PRAGMA journal_mode = WAL;');
    _db.exec('PRAGMA foreign_keys = ON;');
    initSchema(_db);
  }
  return _db;
}

export function resetDbConnection(): void {
  if (_db) {
    try {
      _db.close();
    } catch {
      // ignore close errors
    }
    _db = null;
  }
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES groups(id),
      legal_name TEXT NOT NULL,
      display_name TEXT NOT NULL,
      company_code TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'MA',
      currency TEXT NOT NULL DEFAULT 'MAD',
      fiscal_year_end TEXT NOT NULL DEFAULT '12-31',
      sector TEXT NOT NULL DEFAULT 'Industrie',
      reporting_frequency TEXT NOT NULL DEFAULT 'ANNUAL',
      is_demo INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_memberships (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      membership_role TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, company_id)
    );

    CREATE TABLE IF NOT EXISTS dossiers (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      period_label TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      version_number INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL REFERENCES users(id),
      submitted_at TEXT,
      reviewed_by TEXT REFERENCES users(id),
      reviewed_at TEXT,
      manager_comment TEXT NOT NULL DEFAULT '',
      checklist_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dossier_versions (
      id TEXT PRIMARY KEY,
      dossier_id TEXT NOT NULL REFERENCES dossiers(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      status TEXT NOT NULL,
      actor_id TEXT NOT NULL REFERENCES users(id),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      dossier_id TEXT NOT NULL REFERENCES dossiers(id) ON DELETE CASCADE,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256_hash TEXT NOT NULL,
      page_count INTEGER NOT NULL DEFAULT 1,
      extraction_status TEXT NOT NULL DEFAULT 'PENDING',
      ocr_required INTEGER NOT NULL DEFAULT 0,
      document_type TEXT NOT NULL DEFAULT 'FINANCIAL_STATEMENT',
      raw_text_excerpt TEXT NOT NULL DEFAULT '',
      uploaded_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS extracted_values (
      id TEXT PRIMARY KEY,
      dossier_id TEXT NOT NULL REFERENCES dossiers(id) ON DELETE CASCADE,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      period_label TEXT NOT NULL,
      fact_code TEXT NOT NULL,
      source_label TEXT NOT NULL,
      raw_text TEXT NOT NULL,
      normalized_value REAL,
      currency TEXT NOT NULL DEFAULT 'MAD',
      unit TEXT NOT NULL DEFAULT 'KMAD',
      page_number INTEGER NOT NULL DEFAULT 1,
      extraction_method TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 0.85,
      validation_status TEXT NOT NULL DEFAULT 'NEEDS_REVIEW',
      reviewed_by TEXT REFERENCES users(id),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS extracted_value_history (
      id TEXT PRIMARY KEY,
      extracted_value_id TEXT NOT NULL REFERENCES extracted_values(id) ON DELETE CASCADE,
      previous_value REAL,
      new_value REAL,
      reason TEXT NOT NULL,
      edited_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS financial_facts (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      period_label TEXT NOT NULL,
      fact_code TEXT NOT NULL,
      value REAL,
      currency TEXT NOT NULL DEFAULT 'MAD',
      unit TEXT NOT NULL DEFAULT 'KMAD',
      source_dossier_id TEXT REFERENCES dossiers(id),
      is_approved INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(company_id, period_label, fact_code)
    );

    CREATE TABLE IF NOT EXISTS formula_versions (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      version TEXT NOT NULL,
      family TEXT NOT NULL,
      name_fr TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      expression_text TEXT NOT NULL,
      unit TEXT NOT NULL,
      required_inputs_json TEXT NOT NULL,
      approval_status TEXT NOT NULL,
      accounting_note TEXT NOT NULL,
      approved_by TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(code, version)
    );

    CREATE TABLE IF NOT EXISTS analysis_runs (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      dossier_id TEXT REFERENCES dossiers(id),
      period_label TEXT NOT NULL,
      prior_period_label TEXT,
      status TEXT NOT NULL,
      quality_issues_json TEXT NOT NULL DEFAULT '[]',
      indicators_json TEXT NOT NULL DEFAULT '[]',
      findings_json TEXT NOT NULL DEFAULT '[]',
      is_published_to_client INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scenario_runs (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      period_label TEXT NOT NULL,
      trigger_type TEXT NOT NULL,
      scenario_count INTEGER NOT NULL,
      engine_version TEXT NOT NULL DEFAULT '1.0.0',
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scenarios (
      id TEXT PRIMARY KEY,
      scenario_run_id TEXT NOT NULL REFERENCES scenario_runs(id) ON DELETE CASCADE,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      period_label TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      name_fr TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      family TEXT NOT NULL,
      severity TEXT NOT NULL,
      horizon TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'GENERATED',
      rationale_fr TEXT NOT NULL,
      rationale_en TEXT NOT NULL,
      rationale_ar TEXT NOT NULL,
      assumptions_json TEXT NOT NULL,
      indicators_json TEXT NOT NULL,
      baseline_deltas_json TEXT NOT NULL,
      limitations_json TEXT NOT NULL,
      mitigation_fr TEXT NOT NULL,
      mitigation_en TEXT NOT NULL,
      mitigation_ar TEXT NOT NULL,
      materiality_score REAL NOT NULL,
      plausibility_score REAL NOT NULL,
      novelty_score REAL NOT NULL,
      overall_rank_score REAL NOT NULL,
      is_published_to_client INTEGER NOT NULL DEFAULT 0,
      approved_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bond_studies (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      intended_use TEXT NOT NULL,
      target_amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'MAD',
      target_funding_date TEXT NOT NULL,
      rate_shock_bps INTEGER NOT NULL DEFAULT 0,
      funding_fulfillment_pct INTEGER NOT NULL DEFAULT 100,
      tranches_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PRELIMINARY',
      created_by TEXT NOT NULL REFERENCES users(id),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS action_plans (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      title_fr TEXT NOT NULL,
      title_en TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      description TEXT NOT NULL,
      linked_type TEXT NOT NULL,
      linked_ref_id TEXT,
      status TEXT NOT NULL DEFAULT 'PROPOSED',
      priority TEXT NOT NULL DEFAULT 'HIGH',
      owner_name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      target_indicator_code TEXT,
      baseline_value REAL,
      target_value REAL,
      unit TEXT,
      evidence_required TEXT NOT NULL DEFAULT '',
      evidence_provided INTEGER NOT NULL DEFAULT 0,
      latest_assessment TEXT NOT NULL DEFAULT 'NOT_EVIDENCED',
      assessment_note TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL REFERENCES users(id),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_status_history (
      id TEXT PRIMARY KEY,
      action_plan_id TEXT NOT NULL REFERENCES action_plans(id) ON DELETE CASCADE,
      from_status TEXT,
      to_status TEXT NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      actor_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      citations_json TEXT NOT NULL DEFAULT '[]',
      model_used TEXT NOT NULL DEFAULT 'deterministic-local',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
      recipient_role TEXT,
      severity TEXT NOT NULL DEFAULT 'INFO',
      title_fr TEXT NOT NULL,
      title_en TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      body_fr TEXT NOT NULL,
      body_en TEXT NOT NULL,
      body_ar TEXT NOT NULL,
      target_tab TEXT NOT NULL DEFAULT 'overview',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      company_id TEXT,
      actor_id TEXT,
      actor_email TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS background_jobs (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      job_type TEXT NOT NULL,
      status TEXT NOT NULL,
      progress INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS backup_records (
      id TEXT PRIMARY KEY,
      file_name TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256_hash TEXT NOT NULL,
      includes_documents INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_dossiers_company ON dossiers(company_id);
    CREATE INDEX IF NOT EXISTS idx_facts_company_period ON financial_facts(company_id, period_label);
    CREATE INDEX IF NOT EXISTS idx_scenarios_company ON scenarios(company_id);
    CREATE INDEX IF NOT EXISTS idx_actions_company ON action_plans(company_id);
    CREATE INDEX IF NOT EXISTS idx_audit_company ON audit_events(company_id);
  `);
}
