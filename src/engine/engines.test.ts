import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateIndicators,
  checkFinancialDataQuality,
  DEFAULT_FORMULA_CATALOG,
  detectFinancialFindings,
  roundDecimal,
} from './financial';
import { canTransitionDossier } from './dossierStateMachine';
import { computeScenarioFingerprint, generateAutonomousScenarios } from './scenario';
import { simulateBondStudy, suggestBondTranches } from './bond';
import { evaluateActionTaskOutcome } from './monitoring';
import { selectPublishableFacts } from './provenance';
import { normalizeLoginIdentifier } from '../lib/loginIdentifier';

test('financial engine computes deterministic indicators and never turns missing values into zero', () => {
  const facts = {
    revenue: 1000,
    cogs: 600,
    operating_expenses: 200,
    ebitda: 200,
    ebit: 150,
    net_income: 95,
    cash: 120,
    total_debt: 520,
    equity: 400,
    receivables: 180,
    inventory: 140,
    payables: 120,
    // interest_expense and capex intentionally missing
  };

  const results = calculateIndicators(facts, DEFAULT_FORMULA_CATALOG);
  const byCode = new Map(results.map((r) => [r.code, r]));

  assert.equal(byCode.get('GROSS_MARGIN')?.value, 400);
  assert.equal(byCode.get('GROSS_MARGIN_PCT')?.value, 40);
  assert.equal(byCode.get('EBITDA_MARGIN_PCT')?.value, 20);
  assert.equal(byCode.get('NET_DEBT')?.value, 400);
  assert.equal(byCode.get('NET_DEBT_TO_EBITDA')?.value, 2);
  assert.equal(byCode.get('BFR')?.value, 200);
  assert.equal(byCode.get('BFR_DAYS')?.value, roundDecimal((200 / 1000) * 365, 2));

  // Missing inputs remain null with MISSING_INPUTS status
  const ic = byCode.get('INTEREST_COVERAGE');
  assert.equal(ic?.status, 'MISSING_INPUTS');
  assert.equal(ic?.value, null);
  assert.ok(ic?.missingInputs.includes('interest_expense'));

  const quality = checkFinancialDataQuality(facts);
  assert.equal(quality.length, 0);
});

test('financial engine flags reconciliation mismatch and period variance', () => {
  const prior = { revenue: 1000, cogs: 600, operating_expenses: 200, ebitda: 200, ebit: 150, net_income: 90, cash: 100, total_debt: 400, equity: 400 };
  const current = { revenue: 1300, cogs: 800, operating_expenses: 300, ebitda: 450, ebit: 100, net_income: 50, cash: 80, total_debt: 700, equity: 420 };

  const quality = checkFinancialDataQuality(current, prior);
  assert.ok(quality.some((q) => q.code === 'RECONCILIATION_VARIANCE'));
  assert.ok(quality.some((q) => q.code === 'LARGE_YOY_MOVEMENT' && q.field === 'revenue'));

  const indicators = calculateIndicators(current, DEFAULT_FORMULA_CATALOG, prior);
  const findings = detectFinancialFindings(indicators, current, prior);
  assert.ok(findings.some((f) => f.id === 'finding-margin-pressure'));
});

test('dossier state machine enforces manager approval before diagnosis', () => {
  assert.equal(canTransitionDossier('DRAFT', 'SUBMITTED', 'CLIENT_ADMIN').allowed, true);
  assert.equal(canTransitionDossier('SUBMITTED', 'APPROVED', 'CLIENT_ADMIN').allowed, false);
  assert.equal(canTransitionDossier('SUBMITTED', 'APPROVED', 'MANAGER').allowed, true);
  assert.equal(canTransitionDossier('SUBMITTED', 'DIAGNOSIS_QUEUED', 'CLIENT_ADMIN').allowed, false);
  assert.equal(canTransitionDossier('APPROVED', 'DIAGNOSIS_QUEUED', 'CLIENT_ADMIN').allowed, true);
});

test('autonomous scenario engine produces >= 25 unique diverse scenarios including combined stress', () => {
  const baseline = {
    revenue: 1200,
    cogs: 720,
    operating_expenses: 240,
    ebitda: 240,
    ebit: 180,
    net_income: 110,
    cash: 150,
    total_debt: 600,
    equity: 500,
    receivables: 210,
    inventory: 160,
    payables: 140,
    interest_expense: 35,
    capex: 110,
  };

  const scenarios = generateAutonomousScenarios({ baselineFacts: baseline, targetCount: 25 });
  assert.ok(scenarios.length >= 25, `Expected >= 25 scenarios, got ${scenarios.length}`);
  assert.equal(scenarios[0].severity, 'BASELINE');
  assert.ok(scenarios.some((s) => s.family === 'combined_multi_variable'));

  // All fingerprints unique
  const fps = new Set(scenarios.map((s) => s.fingerprint));
  assert.equal(fps.size, scenarios.length);

  // Deduplication helper check
  assert.equal(
    computeScenarioFingerprint([{ driver: 'revenue', changePercent: -10 }, { driver: 'cogs', changePercent: 5 }]),
    computeScenarioFingerprint([{ driver: 'cogs', changePercent: 5 }, { driver: 'revenue', changePercent: -10 }])
  );
});

test('bond engine never invents missing market rates and reconciles tranche totals', () => {
  const draftMissing = suggestBondTranches({ targetAmount: 500, currency: 'MAD' });
  const simMissing = simulateBondStudy({
    targetFinancingAmount: 500,
    tranches: draftMissing,
    existingNetDebt: 400,
    baselineEbitda: 240,
  });
  assert.equal(simMissing.isReconciled, true);
  assert.ok(simMissing.missingMarketInputs.length > 0);
  assert.equal(simMissing.weightedAverageCouponPct, null);
  assert.equal(simMissing.isPreliminary, true);

  const draftComplete = suggestBondTranches({
    targetAmount: 500,
    currency: 'MAD',
    referenceCouponPct: 4.5,
    referenceFeePct: 0.5,
  });
  const simComplete = simulateBondStudy({
    targetFinancingAmount: 500,
    tranches: draftComplete,
    existingNetDebt: 400,
    baselineEbitda: 240,
    existingInterestExpense: 25,
  });
  assert.equal(simComplete.missingMarketInputs.length, 0);
  assert.ok(simComplete.annualSchedule.length === 10);
  assert.ok((simComplete.totalInterestOverLife ?? 0) > 0);
  assert.equal(simComplete.postIssuanceNetDebt, 900);
});

test('demo test usernames and full email identifiers resolve consistently', () => {
  assert.equal(normalizeLoginIdentifier('  Manager  '), 'manager@demo.local');
  assert.equal(normalizeLoginIdentifier('CLIENT.ATLAS@DEMO.LOCAL'), 'client.atlas@demo.local');
  assert.equal(normalizeLoginIdentifier('person@example.com'), 'person@example.com');
  assert.equal(normalizeLoginIdentifier('user name'), 'user name');
});

test('only verified, finite, non-conflicting extracted facts can be published as financial facts', () => {
  const candidates = [
    { fact_code: 'revenue', normalized_value: 100, currency: 'MAD', unit: 'KMAD', validation_status: 'NEEDS_REVIEW' },
    { fact_code: 'cogs', normalized_value: 50, currency: 'MAD', unit: 'KMAD', validation_status: 'VERIFIED' },
    { fact_code: 'cogs', normalized_value: 55, currency: 'MAD', unit: 'KMAD', validation_status: 'VERIFIED' },
    { fact_code: 'cash', normalized_value: Number.NaN, currency: 'MAD', unit: 'KMAD', validation_status: 'VERIFIED' },
    { fact_code: 'equity', normalized_value: 20, currency: 'MAD', unit: 'KMAD', validation_status: 'VERIFIED' },
    { fact_code: 'equity', normalized_value: 20, currency: 'MAD', unit: 'MAD', validation_status: 'VERIFIED' },
    { fact_code: 'debt', normalized_value: 40, currency: 'MAD', unit: 'KMAD', validation_status: 'VERIFIED' },
    { fact_code: 'debt', normalized_value: 40, currency: 'MAD', unit: 'KMAD', validation_status: 'VERIFIED' },
  ];

  assert.deepEqual(selectPublishableFacts(candidates).map((fact) => fact.fact_code), ['debt']);
});

test('monitoring engine distinguishes achieved, partially achieved, not achieved, and not evidenced', () => {
  const notEvidenced = evaluateActionTaskOutcome({
    taskId: 't1',
    status: 'IN_PROGRESS',
    dueDate: '2026-01-01',
    referenceDate: '2026-06-01',
    targetIndicatorCode: 'OPEX_RATIO_PCT',
    baselineValue: 22,
    targetValue: 18,
    measuredNextPeriodValue: null,
    evidenceProvided: false,
  });
  assert.equal(notEvidenced.assessment, 'NOT_EVIDENCED');
  assert.equal(notEvidenced.recommendedStatus, 'OVERDUE');

  const achieved = evaluateActionTaskOutcome({
    taskId: 't2',
    status: 'IN_PROGRESS',
    dueDate: '2026-12-31',
    referenceDate: '2026-06-01',
    targetIndicatorCode: 'OPEX_RATIO_PCT',
    baselineValue: 22,
    targetValue: 18,
    measuredNextPeriodValue: 17.5,
    evidenceProvided: true,
  });
  assert.equal(achieved.assessment, 'ACHIEVED');
  assert.equal(achieved.recommendedStatus, 'COMPLETED');

  const partial = evaluateActionTaskOutcome({
    taskId: 't3',
    status: 'IN_PROGRESS',
    dueDate: '2026-12-31',
    referenceDate: '2026-06-01',
    targetIndicatorCode: 'OPEX_RATIO_PCT',
    baselineValue: 22,
    targetValue: 18,
    measuredNextPeriodValue: 20,
    evidenceProvided: true,
  });
  assert.equal(partial.assessment, 'PARTIALLY_ACHIEVED');

  const notAchieved = evaluateActionTaskOutcome({
    taskId: 't4',
    status: 'IN_PROGRESS',
    dueDate: '2026-12-31',
    referenceDate: '2026-06-01',
    targetIndicatorCode: 'OPEX_RATIO_PCT',
    baselineValue: 22,
    targetValue: 18,
    measuredNextPeriodValue: 23,
    evidenceProvided: true,
  });
  assert.equal(notAchieved.assessment, 'NOT_ACHIEVED');
});
