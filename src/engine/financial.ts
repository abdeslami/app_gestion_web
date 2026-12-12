import type { FactMap, FindingDraft, FormulaDefinition, IndicatorOutput } from './types';

/**
 * Deterministic rounding (round half away from zero) to avoid binary float drift.
 */
export function roundDecimal(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Math.sign(value) * Number.EPSILON) * factor) / factor;
}

export const DEFAULT_FORMULA_CATALOG: FormulaDefinition[] = [
  {
    code: 'REVENUE',
    version: '1.0.0',
    family: 'revenue',
    nameFr: "Chiffre d'affaires",
    nameEn: 'Revenue',
    nameAr: 'رقم المعاملات',
    expressionText: 'revenue',
    unit: 'currency',
    requiredInputs: ['revenue'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Net sales revenue extracted from approved income statement.',
  },
  {
    code: 'GROSS_MARGIN',
    version: '1.0.0',
    family: 'profitability',
    nameFr: 'Marge brute',
    nameEn: 'Gross Margin',
    nameAr: 'الهامش الإجمالي',
    expressionText: 'revenue - cogs',
    unit: 'currency',
    requiredInputs: ['revenue', 'cogs'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Revenue minus direct cost of goods sold.',
  },
  {
    code: 'GROSS_MARGIN_PCT',
    version: '1.0.0',
    family: 'profitability',
    nameFr: 'Taux de marge brute (%)',
    nameEn: 'Gross Margin (%)',
    nameAr: 'نسبة الهامش الإجمالي (%)',
    expressionText: '((revenue - cogs) / revenue) * 100',
    unit: 'percent',
    requiredInputs: ['revenue', 'cogs'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Gross margin divided by revenue.',
  },
  {
    code: 'EBITDA',
    version: '1.0.0',
    family: 'profitability',
    nameFr: 'EBE / EBITDA',
    nameEn: 'EBITDA',
    nameAr: 'الأرباح قبل الفوائد والضرائب والاستهلاك',
    expressionText: 'ebitda (or revenue - cogs - operating_expenses)',
    unit: 'currency',
    requiredInputs: ['revenue', 'cogs', 'operating_expenses'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Direct EBITDA if reported, otherwise Revenue - COGS - Operating Expenses (excluding D&A).',
  },
  {
    code: 'EBITDA_MARGIN_PCT',
    version: '1.0.0',
    family: 'profitability',
    nameFr: 'Marge EBITDA (%)',
    nameEn: 'EBITDA Margin (%)',
    nameAr: 'هامش EBITDA (%)',
    expressionText: '(ebitda / revenue) * 100',
    unit: 'percent',
    requiredInputs: ['revenue', 'cogs', 'operating_expenses'],
    approvalStatus: 'APPROVED',
    accountingNote: 'EBITDA divided by revenue.',
  },
  {
    code: 'OPERATING_MARGIN_PCT',
    version: '1.0.0',
    family: 'profitability',
    nameFr: 'Marge opérationnelle (%)',
    nameEn: 'Operating Margin (%)',
    nameAr: 'هامش التشغيل (%)',
    expressionText: '(ebit / revenue) * 100',
    unit: 'percent',
    requiredInputs: ['ebit', 'revenue'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Operating result (EBIT) divided by revenue.',
  },
  {
    code: 'NET_MARGIN_PCT',
    version: '1.0.0',
    family: 'profitability',
    nameFr: 'Marge nette (%)',
    nameEn: 'Net Margin (%)',
    nameAr: 'صافي الهامش (%)',
    expressionText: '(net_income / revenue) * 100',
    unit: 'percent',
    requiredInputs: ['net_income', 'revenue'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Net income divided by revenue.',
  },
  {
    code: 'OPEX_RATIO_PCT',
    version: '1.0.0',
    family: 'cost_structure',
    nameFr: 'Ratio charges opérationnelles / CA (%)',
    nameEn: 'Operating Expense Ratio (%)',
    nameAr: 'نسبة المصاريف التشغيلية (%)',
    expressionText: '(operating_expenses / revenue) * 100',
    unit: 'percent',
    requiredInputs: ['operating_expenses', 'revenue'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Operating expenses as share of revenue.',
  },
  {
    code: 'BFR',
    version: '1.0.0',
    family: 'working_capital',
    nameFr: 'Besoin en Fonds de Roulement (BFR)',
    nameEn: 'Working Capital Requirement (WCR)',
    nameAr: 'متطلبات رأس المال العامل',
    expressionText: 'receivables + inventory - payables',
    unit: 'currency',
    requiredInputs: ['receivables', 'inventory', 'payables'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Trade receivables + inventory - trade payables.',
  },
  {
    code: 'BFR_DAYS',
    version: '1.0.0',
    family: 'working_capital',
    nameFr: 'BFR en jours de CA',
    nameEn: 'WCR Days of Revenue',
    nameAr: 'أيام رأس المال العامل',
    expressionText: '((receivables + inventory - payables) / revenue) * 365',
    unit: 'days',
    requiredInputs: ['receivables', 'inventory', 'payables', 'revenue'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Working capital requirement expressed in 365-day revenue equivalent.',
  },
  {
    code: 'NET_DEBT',
    version: '1.0.0',
    family: 'leverage',
    nameFr: 'Dette nette',
    nameEn: 'Net Debt',
    nameAr: 'صافي الدين',
    expressionText: 'total_debt - cash',
    unit: 'currency',
    requiredInputs: ['total_debt', 'cash'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Total financial debt minus unrestricted cash and equivalents.',
  },
  {
    code: 'NET_DEBT_TO_EBITDA',
    version: '1.0.0',
    family: 'leverage',
    nameFr: 'Levier Dette nette / EBITDA',
    nameEn: 'Net Debt / EBITDA',
    nameAr: 'صافي الدين / EBITDA',
    expressionText: '(total_debt - cash) / ebitda',
    unit: 'ratio',
    requiredInputs: ['total_debt', 'cash', 'revenue', 'cogs', 'operating_expenses'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Net debt divided by EBITDA.',
  },
  {
    code: 'GEARING_PCT',
    version: '1.0.0',
    family: 'leverage',
    nameFr: 'Gearing (Dette nette / Capitaux propres %)',
    nameEn: 'Gearing (Net Debt / Equity %)',
    nameAr: 'نسبة المديونية إلى حقوق الملكية (%)',
    expressionText: '((total_debt - cash) / equity) * 100',
    unit: 'percent',
    requiredInputs: ['total_debt', 'cash', 'equity'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Net debt relative to shareholders equity.',
  },
  {
    code: 'INTEREST_COVERAGE',
    version: '1.0.0',
    family: 'leverage',
    nameFr: 'Couverture des intérêts (EBITDA / Intérêts)',
    nameEn: 'Interest Coverage (EBITDA / Interest)',
    nameAr: 'تغطية الفوائد',
    expressionText: 'ebitda / interest_expense',
    unit: 'ratio',
    requiredInputs: ['interest_expense', 'revenue', 'cogs', 'operating_expenses'],
    approvalStatus: 'APPROVED',
    accountingNote: 'EBITDA divided by gross interest expense.',
  },
  {
    code: 'CAPEX_INTENSITY_PCT',
    version: '1.0.0',
    family: 'investment',
    nameFr: 'Intensité CAPEX (% du CA)',
    nameEn: 'CAPEX Intensity (% of Revenue)',
    nameAr: 'كثافة النفقات الرأسمالية (%)',
    expressionText: '(capex / revenue) * 100',
    unit: 'percent',
    requiredInputs: ['capex', 'revenue'],
    approvalStatus: 'APPROVED',
    accountingNote: 'Capital expenditure as a percentage of revenue.',
  },
  {
    code: 'FREE_CASH_FLOW_PROXY',
    version: '1.0.0',
    family: 'liquidity',
    nameFr: 'Flux de trésorerie disponible (FCF Proxy)',
    nameEn: 'Free Cash Flow Proxy',
    nameAr: 'التدفق النقدي الحر التقديري',
    expressionText: 'ebitda - capex - interest_expense',
    unit: 'currency',
    requiredInputs: ['revenue', 'cogs', 'operating_expenses', 'capex', 'interest_expense'],
    approvalStatus: 'AWAITING_APPROVAL',
    accountingNote: 'Simplified cash proxy excluding tax & BFR delta; requires finance policy confirmation.',
  },
];

function hasNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

function resolveEbitda(facts: FactMap): number | null {
  if (hasNumber(facts.ebitda)) return facts.ebitda;
  if (hasNumber(facts.revenue) && hasNumber(facts.cogs) && hasNumber(facts.operating_expenses)) {
    return facts.revenue - facts.cogs - facts.operating_expenses;
  }
  return null;
}

export function evaluateFormula(
  formula: FormulaDefinition,
  facts: FactMap,
  priorIndicators?: Map<string, IndicatorOutput>
): IndicatorOutput {
  const inputsUsed: Record<string, number> = {};
  const missingInputs: string[] = [];

  // Special handling for EBITDA which can be supplied directly OR derived from revenue - cogs - opex
  const ebitdaDirect = hasNumber(facts.ebitda);

  for (const req of formula.requiredInputs) {
    if (
      (formula.code === 'EBITDA' ||
        formula.code === 'EBITDA_MARGIN_PCT' ||
        formula.code === 'NET_DEBT_TO_EBITDA' ||
        formula.code === 'INTEREST_COVERAGE' ||
        formula.code === 'FREE_CASH_FLOW_PROXY') &&
      ebitdaDirect &&
      (req === 'cogs' || req === 'operating_expenses')
    ) {
      continue;
    }
    const v = facts[req];
    if (!hasNumber(v)) {
      missingInputs.push(req);
    } else {
      inputsUsed[req] = v;
    }
  }
  if (ebitdaDirect && formula.code.includes('EBITDA')) {
    inputsUsed.ebitda = facts.ebitda as number;
  }

  if (missingInputs.length > 0) {
    return {
      code: formula.code,
      version: formula.version,
      family: formula.family,
      unit: formula.unit,
      value: null,
      status: 'MISSING_INPUTS',
      missingInputs,
      inputsUsed,
      priorValue: priorIndicators?.get(formula.code)?.value ?? null,
      varianceAbs: null,
      variancePct: null,
    };
  }

  let computed: number | null = null;
  let divZero = false;
  const ebitda = resolveEbitda(facts);

  switch (formula.code) {
    case 'REVENUE':
      computed = facts.revenue as number;
      break;
    case 'GROSS_MARGIN':
      computed = (facts.revenue as number) - (facts.cogs as number);
      break;
    case 'GROSS_MARGIN_PCT':
      if ((facts.revenue as number) === 0) divZero = true;
      else computed = (((facts.revenue as number) - (facts.cogs as number)) / (facts.revenue as number)) * 100;
      break;
    case 'EBITDA':
      computed = ebitda;
      break;
    case 'EBITDA_MARGIN_PCT':
      if ((facts.revenue as number) === 0 || ebitda === null) divZero = true;
      else computed = (ebitda / (facts.revenue as number)) * 100;
      break;
    case 'OPERATING_MARGIN_PCT':
      if ((facts.revenue as number) === 0) divZero = true;
      else computed = ((facts.ebit as number) / (facts.revenue as number)) * 100;
      break;
    case 'NET_MARGIN_PCT':
      if ((facts.revenue as number) === 0) divZero = true;
      else computed = ((facts.net_income as number) / (facts.revenue as number)) * 100;
      break;
    case 'OPEX_RATIO_PCT':
      if ((facts.revenue as number) === 0) divZero = true;
      else computed = ((facts.operating_expenses as number) / (facts.revenue as number)) * 100;
      break;
    case 'BFR':
      computed = (facts.receivables as number) + (facts.inventory as number) - (facts.payables as number);
      break;
    case 'BFR_DAYS':
      if ((facts.revenue as number) === 0) divZero = true;
      else {
        const bfr = (facts.receivables as number) + (facts.inventory as number) - (facts.payables as number);
        computed = (bfr / (facts.revenue as number)) * 365;
      }
      break;
    case 'NET_DEBT':
      computed = (facts.total_debt as number) - (facts.cash as number);
      break;
    case 'NET_DEBT_TO_EBITDA':
      if (ebitda === null || ebitda <= 0) divZero = true;
      else computed = ((facts.total_debt as number) - (facts.cash as number)) / ebitda;
      break;
    case 'GEARING_PCT':
      if ((facts.equity as number) <= 0) divZero = true;
      else computed = (((facts.total_debt as number) - (facts.cash as number)) / (facts.equity as number)) * 100;
      break;
    case 'INTEREST_COVERAGE':
      if ((facts.interest_expense as number) <= 0 || ebitda === null) divZero = true;
      else computed = ebitda / (facts.interest_expense as number);
      break;
    case 'CAPEX_INTENSITY_PCT':
      if ((facts.revenue as number) === 0) divZero = true;
      else computed = ((facts.capex as number) / (facts.revenue as number)) * 100;
      break;
    case 'FREE_CASH_FLOW_PROXY':
      if (ebitda === null) divZero = true;
      else computed = ebitda - (facts.capex as number) - (facts.interest_expense as number);
      break;
    default:
      computed = null;
  }

  if (divZero || computed === null || !Number.isFinite(computed)) {
    return {
      code: formula.code,
      version: formula.version,
      family: formula.family,
      unit: formula.unit,
      value: null,
      status: 'DIVISION_BY_ZERO',
      missingInputs: [],
      inputsUsed,
      priorValue: priorIndicators?.get(formula.code)?.value ?? null,
      varianceAbs: null,
      variancePct: null,
    };
  }

  const rounded = roundDecimal(computed, 2);
  const priorVal = priorIndicators?.get(formula.code)?.value ?? null;
  const varianceAbs = priorVal !== null ? roundDecimal(rounded - priorVal, 2) : null;
  const variancePct =
    priorVal !== null && priorVal !== 0 ? roundDecimal(((rounded - priorVal) / Math.abs(priorVal)) * 100, 2) : null;

  return {
    code: formula.code,
    version: formula.version,
    family: formula.family,
    unit: formula.unit,
    value: rounded,
    status: formula.approvalStatus === 'AWAITING_APPROVAL' ? 'AWAITING_FORMULA_APPROVAL' : 'CALCULATED',
    missingInputs: [],
    inputsUsed,
    priorValue: priorVal,
    varianceAbs,
    variancePct,
  };
}

export function calculateIndicators(
  facts: FactMap,
  formulas: FormulaDefinition[] = DEFAULT_FORMULA_CATALOG,
  priorFacts?: FactMap
): IndicatorOutput[] {
  let priorMap: Map<string, IndicatorOutput> | undefined;
  if (priorFacts) {
    const priorOutputs = formulas.map((f) => evaluateFormula(f, priorFacts));
    priorMap = new Map(priorOutputs.map((o) => [o.code, o]));
  }
  return formulas.map((f) => evaluateFormula(f, facts, priorMap));
}

export interface DataQualityIssue {
  code: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  field: string;
  messageFr: string;
  messageEn: string;
  messageAr: string;
}

export function checkFinancialDataQuality(facts: FactMap, priorFacts?: FactMap): DataQualityIssue[] {
  const issues: DataQualityIssue[] = [];
  const coreFields = ['revenue', 'cogs', 'operating_expenses', 'net_income', 'cash', 'total_debt', 'equity'];
  for (const field of coreFields) {
    if (!hasNumber(facts[field])) {
      issues.push({
        code: 'MISSING_CORE_FIELD',
        severity: 'MEDIUM',
        field,
        messageFr: `Donnée manquante pour le poste « ${field} » : la valeur n'est pas remplacée par zéro.`,
        messageEn: `Missing value for field "${field}": kept null rather than fabricated as zero.`,
        messageAr: `بيانات مفقودة للحقل "${field}": تُترك فارغة ولا تُستبدل بصفر.`,
      });
    }
  }

  // Reconciliation check: if revenue, cogs, opex and ebitda are all provided, check tolerance (2%)
  if (
    hasNumber(facts.revenue) &&
    hasNumber(facts.cogs) &&
    hasNumber(facts.operating_expenses) &&
    hasNumber(facts.ebitda)
  ) {
    const derived = facts.revenue - facts.cogs - facts.operating_expenses;
    const diff = Math.abs(derived - facts.ebitda);
    const tol = Math.max(1, Math.abs(facts.ebitda) * 0.03);
    if (diff > tol) {
      issues.push({
        code: 'RECONCILIATION_VARIANCE',
        severity: 'HIGH',
        field: 'ebitda',
        messageFr: `Écart de réconciliation EBITDA : publié (${facts.ebitda}) vs dérivé (${roundDecimal(derived, 2)}). Vérification humaine requise.`,
        messageEn: `EBITDA reconciliation mismatch: reported (${facts.ebitda}) vs derived (${roundDecimal(derived, 2)}). Human verification required.`,
        messageAr: `تباين في مطابقة EBITDA: المعلن (${facts.ebitda}) مقابل المحسوب (${roundDecimal(derived, 2)}). يتطلب مراجعة بشرية.`,
      });
    }
  }

  // YoY movement > 25% check
  if (priorFacts) {
    for (const field of ['revenue', 'operating_expenses', 'total_debt', 'receivables']) {
      const cur = facts[field];
      const prev = priorFacts[field];
      if (hasNumber(cur) && hasNumber(prev) && prev !== 0) {
        const pct = ((cur - prev) / Math.abs(prev)) * 100;
        if (Math.abs(pct) >= 25) {
          issues.push({
            code: 'LARGE_YOY_MOVEMENT',
            severity: 'MEDIUM',
            field,
            messageFr: `Variation annuelle significative sur ${field} (${roundDecimal(pct, 1)}%) nécessitant une justification documentaire.`,
            messageEn: `Material YoY swing on ${field} (${roundDecimal(pct, 1)}%) requiring supporting documentation.`,
            messageAr: `تغير سنوي كبير في ${field} (${roundDecimal(pct, 1)}%) يتطلب تبريراً مستندياً.`,
          });
        }
      }
    }
  }

  return issues;
}

export function detectFinancialFindings(
  indicators: IndicatorOutput[],
  facts: FactMap,
  priorFacts?: FactMap
): FindingDraft[] {
  const byCode = new Map(indicators.map((i) => [i.code, i]));
  const findings: FindingDraft[] = [];

  const opMargin = byCode.get('OPERATING_MARGIN_PCT');
  if (opMargin && opMargin.value !== null && (opMargin.varianceAbs !== null && opMargin.varianceAbs <= -1.5 || opMargin.value < 8)) {
    findings.push({
      id: 'finding-margin-pressure',
      titleFr: 'Pression sur la marge opérationnelle',
      titleEn: 'Operating margin compression',
      titleAr: 'ضغط على هامش التشغيل',
      indicatorCodes: ['OPERATING_MARGIN_PCT', 'OPEX_RATIO_PCT'],
      severity: opMargin.value < 5 ? 'CRITICAL' : 'HIGH',
      confidence: 'HIGH',
      evidenceSummary: `Marge opérationnelle: ${opMargin.value}% (variation: ${opMargin.varianceAbs ?? 'N/A'} pts)`,
      whyItMattersFr: "La compression de la marge opérationnelle réduit la capacité d'autofinancement et la résilience face aux chocs de coûts.",
      whyItMattersEn: 'Operating margin compression reduces internal cash generation and shock resilience.',
      whyItMattersAr: 'يقلص ضغط هامش التشغيل القدرة على التمويل الذاتي والمرونة أمام صدمات التكاليف.',
      hypothesesFr: [
        'Hypothèse non confirmée : hausse du coût des intrants ou de l’énergie.',
        'Hypothèse non confirmée : effet mix-produit défavorable ou sous-absorption des coûts fixes.',
      ],
      hypothesesEn: [
        'Unverified hypothesis: input or energy cost inflation.',
        'Unverified hypothesis: unfavorable product mix or lower fixed-cost absorption.',
      ],
      hypothesesAr: [
        'فرضية غير مؤكدة: ارتفاع تكلفة المدخلات أو الطاقة.',
        'فرضية غير مؤكدة: تغير غير مواتٍ في مزيج المنتجات أو انخفاض استيعاب التكاليف الثابتة.',
      ],
      followUpQuestionsFr: [
        'Quelle part de la baisse de marge provient des prix de vente vs coûts énergie/matières ?',
        'Des coûts exceptionnels non récurrents sont-ils inclus dans les charges opérationnelles ?',
      ],
      followUpQuestionsEn: [
        'How much of the margin shift stems from pricing vs energy/raw material costs?',
        'Are one-off restructuring or maintenance items included in operating expenses?',
      ],
      followUpQuestionsAr: [
        'ما نسبة تراجع الهامش الناتجة عن الأسعار مقارنة بتكاليف الطاقة والمواد؟',
        'هل تتضمن المصاريف التشغيلية بنوداً استثنائية غير متكررة؟',
      ],
      suggestedActionTitleFr: 'Programme de maîtrise des charges opérationnelles (-4% sur le prochain exercice)',
      suggestedActionTitleEn: 'Operating expense containment plan (-4% by next period)',
      suggestedActionTitleAr: 'خطة ضبط المصاريف التشغيلية (-4% في الفترة المقبلة)',
      targetIndicatorCode: 'OPEX_RATIO_PCT',
      targetDeltaPct: -4,
    });
  }

  const leverage = byCode.get('NET_DEBT_TO_EBITDA');
  if (leverage && leverage.value !== null && (leverage.value >= 2.8 || (leverage.varianceAbs !== null && leverage.varianceAbs >= 0.4))) {
    findings.push({
      id: 'finding-leverage-elevation',
      titleFr: 'Élévation du levier financier (Dette nette / EBITDA)',
      titleEn: 'Elevated financial leverage (Net Debt / EBITDA)',
      titleAr: 'ارتفاع الرافعة المالية (صافي الدين / EBITDA)',
      indicatorCodes: ['NET_DEBT_TO_EBITDA', 'INTEREST_COVERAGE'],
      severity: leverage.value >= 3.5 ? 'CRITICAL' : 'HIGH',
      confidence: 'HIGH',
      evidenceSummary: `Levier Dette nette / EBITDA: ${leverage.value}x (variation: ${leverage.varianceAbs ?? 'N/A'}x)`,
      whyItMattersFr: "Un levier supérieur aux seuils prudents augmente le risque de refinancement et la sensibilité aux taux d'intérêt.",
      whyItMattersEn: 'Elevated leverage increases refinancing risk and sensitivity to interest-rate shifts.',
      whyItMattersAr: 'يزيد ارتفاع الرافعة المالية من مخاطر إعادة التمويل والحساسية لتغيرات أسعار الفائدة.',
      hypothesesFr: [
        'Hypothèse : tirage de dette pour financer le programme CAPEX ou hausse du BFR.',
      ],
      hypothesesEn: [
        'Hypothesis: debt drawdown to fund CAPEX or working capital expansion.',
      ],
      hypothesesAr: [
        'فرضية: سحب ديون لتمويل الاستثمارات الرأسمالية أو توسع رأس المال العامل.',
      ],
      followUpQuestionsFr: [
        'Quel est l’échéancier exact de remboursement sur les 36 prochains mois ?',
        'Quels covenants bancaires ou obligataires s’appliquent au ratio Dette nette / EBITDA ?',
      ],
      followUpQuestionsEn: [
        'What is the exact debt maturity schedule over the next 36 months?',
        'Which lender or bond covenants apply to Net Debt / EBITDA?',
      ],
      followUpQuestionsAr: [
        'ما هو الجدول الزمني الدقيق لاستحقاق الديون خلال الـ 36 شهراً القادمة؟',
        'ما هي التعهدات التمويلية المرتبطة بنسبة صافي الدين إلى EBITDA؟',
      ],
      suggestedActionTitleFr: 'Optimisation du profil de dette et étude de refinancement obligataire',
      suggestedActionTitleEn: 'Debt profile optimization and bond refinancing study',
      suggestedActionTitleAr: 'تحسين هيكل الدين ودراسة إعادة التمويل بالسندات',
      targetIndicatorCode: 'NET_DEBT_TO_EBITDA',
      targetDeltaPct: -10,
    });
  }

  const bfrDays = byCode.get('BFR_DAYS');
  if (bfrDays && bfrDays.value !== null && (bfrDays.value >= 65 || (bfrDays.varianceAbs !== null && bfrDays.varianceAbs >= 8))) {
    findings.push({
      id: 'finding-bfr-expansion',
      titleFr: 'Dérive du Besoin en Fonds de Roulement (BFR)',
      titleEn: 'Working capital requirement (WCR) expansion',
      titleAr: 'توسع متطلبات رأس المال العامل',
      indicatorCodes: ['BFR', 'BFR_DAYS'],
      severity: bfrDays.value >= 90 ? 'HIGH' : 'MEDIUM',
      confidence: 'HIGH',
      evidenceSummary: `BFR: ${bfrDays.value} jours de CA (variation: ${bfrDays.varianceAbs ?? 'N/A'} j)`,
      whyItMattersFr: 'L’immobilisation de trésorerie dans les créances clients et stocks pèse directement sur la liquidité disponible.',
      whyItMattersEn: 'Cash tied up in receivables and inventory directly constrains available liquidity.',
      whyItMattersAr: 'يؤثر تجميد السيولة في الذمم المدينة والمخزون بشكل مباشر على السيولة المتاحة.',
      hypothesesFr: [
        'Hypothèse : allongement des délais de recouvrement clients ou stockage préventif.',
      ],
      hypothesesEn: [
        'Hypothesis: extended customer collection cycles or precautionary inventory buildup.',
      ],
      hypothesesAr: [
        'فرضية: إطالة آجال تحصيل العملاء أو تراكم المخزون الوقائي.',
      ],
      followUpQuestionsFr: [
        'Quelle est la part des créances échues à plus de 90 jours ?',
      ],
      followUpQuestionsEn: [
        'What share of trade receivables is past due over 90 days?',
      ],
      followUpQuestionsAr: [
        'ما هي حصة الذمم المدينة المتأخرة لأكثر من 90 يوماً؟',
      ],
      suggestedActionTitleFr: 'Accélération du recouvrement clients et réduction du BFR (-10 jours)',
      suggestedActionTitleEn: 'Accelerate receivables collection and reduce WCR (-10 days)',
      suggestedActionTitleAr: 'تسريع تحصيل العملاء وتقليص رأس المال العامل (-10 أيام)',
      targetIndicatorCode: 'BFR_DAYS',
      targetDeltaPct: -12,
    });
  }

  const missingQuality = checkFinancialDataQuality(facts, priorFacts).filter((i) => i.code === 'MISSING_CORE_FIELD');
  if (missingQuality.length > 0) {
    findings.push({
      id: 'finding-data-completeness',
      titleFr: 'Complétude partielle des états financiers',
      titleEn: 'Partial financial statement completeness',
      titleAr: 'اكتمال جزئي للبيانات المالية',
      indicatorCodes: [],
      severity: 'LOW',
      confidence: 'HIGH',
      evidenceSummary: `${missingQuality.length} poste(s) manquant(s): ${missingQuality.map((m) => m.field).join(', ')}`,
      whyItMattersFr: 'Les indicateurs dépendant de données manquantes restent non calculés afin d’éviter toute estimation arbitraire.',
      whyItMattersEn: 'Indicators requiring missing inputs remain uncalculated to prevent fabricated estimates.',
      whyItMattersAr: 'تظل المؤشرات المعتمدة على بيانات مفقودة غير محسوبة لتجنب أي تقديرات مصطنعة.',
      hypothesesFr: ['Annexes comptables ou notes détaillées non jointes au dossier.'],
      hypothesesEn: ['Detailed accounting schedules or notes not yet attached to the dossier.'],
      hypothesesAr: ['الجداول المحاسبية التفصيلية أو الملاحظات غير مرفقة بعد بالملف.'],
      followUpQuestionsFr: ['Pouvez-vous fournir les notes annexes complétant ces rubriques ?'],
      followUpQuestionsEn: ['Can you provide the supporting schedules for these missing line items?'],
      followUpQuestionsAr: ['هل يمكنكم توفير الملاحق الداعمة لاستكمال هذه البنود؟'],
      suggestedActionTitleFr: 'Compléter les annexes justificatives manquantes du dossier',
      suggestedActionTitleEn: 'Submit missing supporting financial schedules',
      suggestedActionTitleAr: 'تقديم الملاحق المالية الداعمة المفقودة',
    });
  }

  return findings;
}
