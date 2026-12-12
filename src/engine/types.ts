export type UserRole =
  | 'SYSTEM_OWNER'
  | 'MANAGER'
  | 'CLIENT_ADMIN'
  | 'CLIENT_VIEWER'
  | 'AUDITOR';

export type DossierStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'NEEDS_CORRECTION'
  | 'REJECTED'
  | 'APPROVED'
  | 'DIAGNOSIS_QUEUED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED';

export type TaskStatus =
  | 'PROPOSED'
  | 'APPROVAL_PENDING'
  | 'APPROVED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'PARTIALLY_COMPLETED'
  | 'OVERDUE'
  | 'BLOCKED'
  | 'CANCELLED';

export type EvidenceAssessment =
  | 'NOT_EVIDENCED'
  | 'ACHIEVED'
  | 'PARTIALLY_ACHIEVED'
  | 'NOT_ACHIEVED';

export type FactMap = Record<string, number | null | undefined>;

export interface FormulaDefinition {
  code: string;
  version: string;
  family:
    | 'revenue'
    | 'profitability'
    | 'cost_structure'
    | 'liquidity'
    | 'working_capital'
    | 'leverage'
    | 'investment';
  nameFr: string;
  nameEn: string;
  nameAr: string;
  expressionText: string;
  unit: 'currency' | 'percent' | 'ratio' | 'days';
  requiredInputs: string[];
  approvalStatus: 'APPROVED' | 'AWAITING_APPROVAL';
  accountingNote: string;
}

export interface IndicatorOutput {
  code: string;
  version: string;
  family: FormulaDefinition['family'];
  unit: FormulaDefinition['unit'];
  value: number | null;
  status: 'CALCULATED' | 'MISSING_INPUTS' | 'DIVISION_BY_ZERO' | 'AWAITING_FORMULA_APPROVAL';
  missingInputs: string[];
  inputsUsed: Record<string, number>;
  priorValue: number | null;
  varianceAbs: number | null;
  variancePct: number | null;
}

export interface FindingDraft {
  id: string;
  titleFr: string;
  titleEn: string;
  titleAr: string;
  indicatorCodes: string[];
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  evidenceSummary: string;
  whyItMattersFr: string;
  whyItMattersEn: string;
  whyItMattersAr: string;
  hypothesesFr: string[];
  hypothesesEn: string[];
  hypothesesAr: string[];
  followUpQuestionsFr: string[];
  followUpQuestionsEn: string[];
  followUpQuestionsAr: string[];
  suggestedActionTitleFr: string;
  suggestedActionTitleEn: string;
  suggestedActionTitleAr: string;
  targetIndicatorCode?: string;
  targetDeltaPct?: number;
}

export type ScenarioFamily =
  | 'commercial_activity'
  | 'cost_operations'
  | 'financial_treasury'
  | 'investment_project'
  | 'credit_counterparty'
  | 'combined_multi_variable'
  | 'strategic';

export type ScenarioSeverity = 'OPTIMISTIC' | 'BASELINE' | 'MODERATE' | 'ADVERSE' | 'SEVERE_STRESS';

export interface ScenarioAssumptionInput {
  driver: string;
  labelFr: string;
  labelEn: string;
  labelAr: string;
  baselineValue: number | null;
  changePercent: number | null;
  changeAbsolute: number | null;
  unit: string;
  sourceType: 'historical_observation' | 'user_input' | 'approved_policy' | 'configurable_stress_range' | 'ai_proposal';
  approvalStatus: 'pending_review' | 'approved' | 'provisional' | 'missing';
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface GeneratedScenario {
  fingerprint: string;
  nameFr: string;
  nameEn: string;
  nameAr: string;
  family: ScenarioFamily;
  severity: ScenarioSeverity;
  horizon: string;
  rationaleFr: string;
  rationaleEn: string;
  rationaleAr: string;
  triggerSignals: string[];
  assumptions: ScenarioAssumptionInput[];
  projectedFacts: Record<string, number | null>;
  indicators: IndicatorOutput[];
  baselineDeltas: Record<string, { baseline: number | null; scenario: number | null; deltaAbs: number | null; deltaPct: number | null }>;
  materialityScore: number;
  plausibilityScore: number;
  noveltyScore: number;
  overallRankScore: number;
  limitationsFr: string[];
  limitationsEn: string[];
  limitationsAr: string[];
  mitigationFr: string;
  mitigationEn: string;
  mitigationAr: string;
}
