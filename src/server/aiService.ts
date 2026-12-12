import { GoogleGenAI, Type } from '@google/genai';
import { getDb } from './db';
import { calculateIndicators, DEFAULT_FORMULA_CATALOG } from '../engine/financial';
import type { ScenarioFamily, ScenarioSeverity } from '../engine/types';

export interface AssistantReply {
  answer: string;
  citations: Array<{
    sourceType: 'INDICATOR' | 'DOCUMENT' | 'SCENARIO' | 'ACTION';
    label: string;
    period?: string;
    page?: number;
    formulaVersion?: string;
    value?: string;
  }>;
  modelUsed: string;
  mode: 'LOCAL_DETERMINISTIC' | 'LOCAL_OLLAMA' | 'CONNECTED_GEMINI';
}

function getSetting(key: string, fallback: string): string {
  const db = getDb();
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value ?? fallback;
}

function buildCompanyScopedContext(companyId: string, periodLabel?: string) {
  const db = getDb();
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId) as
    | { id: string; display_name: string; currency: string; sector: string; is_demo: number }
    | undefined;

  const periodsRows = db
    .prepare('SELECT DISTINCT period_label FROM financial_facts WHERE company_id = ? ORDER BY period_label DESC')
    .all(companyId) as Array<{ period_label: string }>;
  const periods = periodsRows.map((p) => p.period_label);
  const activePeriod = periodLabel && periods.includes(periodLabel) ? periodLabel : periods[0] ?? '2025';
  const priorPeriod = periods.find((p) => p < activePeriod) ?? null;

  const loadFacts = (p: string | null) => {
    if (!p) return {};
    const rows = db
      .prepare('SELECT fact_code, value FROM financial_facts WHERE company_id = ? AND period_label = ?')
      .all(companyId, p) as Array<{ fact_code: string; value: number | null }>;
    const map: Record<string, number | null> = {};
    for (const r of rows) map[r.fact_code] = r.value;
    return map;
  };

  const currentFacts = loadFacts(activePeriod);
  const priorFacts = loadFacts(priorPeriod);
  const indicators = calculateIndicators(currentFacts, DEFAULT_FORMULA_CATALOG, priorPeriod ? priorFacts : undefined);

  const docs = db
    .prepare(
      'SELECT id, file_name, page_count, raw_text_excerpt, created_at FROM documents WHERE company_id = ? ORDER BY created_at DESC LIMIT 5'
    )
    .all(companyId) as Array<{ id: string; file_name: string; page_count: number; raw_text_excerpt: string }>;

  const extracted = db
    .prepare(
      `SELECT e.fact_code, e.source_label, e.normalized_value, e.unit, e.page_number, d.file_name
       FROM extracted_values e
       JOIN documents d ON d.id = e.document_id
       WHERE e.company_id = ? AND e.period_label = ?
       LIMIT 16`
    )
    .all(companyId, activePeriod) as Array<{
    fact_code: string;
    source_label: string;
    normalized_value: number | null;
    unit: string;
    page_number: number;
    file_name: string;
  }>;

  const actions = db
    .prepare(
      'SELECT id, title_fr, title_en, status, latest_assessment, assessment_note, due_date FROM action_plans WHERE company_id = ? LIMIT 8'
    )
    .all(companyId) as Array<{
    id: string;
    title_fr: string;
    title_en: string;
    status: string;
    latest_assessment: string;
    assessment_note: string;
    due_date: string;
  }>;

  const scenarios = db
    .prepare(
      'SELECT id, name_fr, name_en, severity, overall_rank_score FROM scenarios WHERE company_id = ? ORDER BY overall_rank_score DESC LIMIT 6'
    )
    .all(companyId) as Array<{ id: string; name_fr: string; name_en: string; severity: string; overall_rank_score: number }>;

  return { company, activePeriod, priorPeriod, currentFacts, priorFacts, indicators, docs, extracted, actions, scenarios };
}

function generateDeterministicGroundedReply(
  question: string,
  lang: 'fr' | 'en' | 'ar',
  ctx: ReturnType<typeof buildCompanyScopedContext>
): AssistantReply {
  const q = question.toLowerCase();
  const indByCode = new Map(ctx.indicators.map((i) => [i.code, i]));
  const citations: AssistantReply['citations'] = [];

  const rev = indByCode.get('REVENUE');
  const ebitdaMargin = indByCode.get('EBITDA_MARGIN_PCT');
  const opMargin = indByCode.get('OPERATING_MARGIN_PCT');
  const netDebt = indByCode.get('NET_DEBT');
  const leverage = indByCode.get('NET_DEBT_TO_EBITDA');
  const bfrDays = indByCode.get('BFR_DAYS');

  const pushIndCitation = (code: string, label: string) => {
    const ind = indByCode.get(code);
    if (ind && ind.value !== null) {
      citations.push({
        sourceType: 'INDICATOR',
        label,
        period: ctx.activePeriod,
        formulaVersion: `v${ind.version}`,
        value: `${ind.value} (${ind.unit})`,
      });
    }
  };

  pushIndCitation('OPERATING_MARGIN_PCT', 'Operating Margin (%)');
  pushIndCitation('NET_DEBT', 'Net Debt');
  pushIndCitation('NET_DEBT_TO_EBITDA', 'Net Debt / EBITDA');
  pushIndCitation('BFR_DAYS', 'WCR Days');

  if (ctx.extracted[0]) {
    citations.push({
      sourceType: 'DOCUMENT',
      label: ctx.extracted[0].file_name,
      period: ctx.activePeriod,
      page: ctx.extracted[0].page_number,
    });
  }

  // Missing data / clarification detection
  const missingIndicators = ctx.indicators.filter((i) => i.status === 'MISSING_INPUTS');

  let answer = '';
  if (lang === 'en') {
    if (q.includes('action') || q.includes('overdue') || q.includes('task')) {
      const overdue = ctx.actions.filter((a) => a.status === 'OVERDUE' || a.latest_assessment === 'NOT_ACHIEVED');
      answer =
        overdue.length > 0
          ? `Approved monitoring records for ${ctx.company?.display_name ?? 'this company'} highlight ${overdue.length} action(s) requiring attention: "${overdue[0].title_en}" (${overdue[0].latest_assessment}). ${overdue[0].assessment_note} Should we draft a revised cost-containment action plan for the next reporting period?`
          : `All tracked actions for ${ctx.company?.display_name} are currently on track or awaiting next-period evidence.`;
    } else if (q.includes('scenario') || q.includes('stress') || q.includes('risk')) {
      answer =
        ctx.scenarios.length > 0
          ? `Based on approved ${ctx.activePeriod} figures (Revenue: ${rev?.value ?? 'N/A'} KMAD, EBITDA margin: ${ebitdaMargin?.value ?? 'N/A'}%, Net Debt/EBITDA: ${leverage?.value ?? 'N/A'}x), the top ranked scenarios include "${ctx.scenarios[0].name_en}" (${ctx.scenarios[0].severity}). Note: these are conditional simulations, not official forecasts.`
          : `No scenario run exists yet for ${ctx.activePeriod}. You can launch the Autonomous Scenario Engine from the Scenarios tab.`;
    } else {
      answer = `Approved figures for ${ctx.company?.display_name ?? ''} (${ctx.activePeriod}${ctx.priorPeriod ? ` vs ${ctx.priorPeriod}` : ''}) show: Operating margin at ${opMargin?.value ?? 'not available in approved data'}% (${opMargin?.varianceAbs !== null && opMargin?.varianceAbs !== undefined ? `${opMargin.varianceAbs > 0 ? '+' : ''}${opMargin.varianceAbs} pts YoY` : 'no prior baseline'}), Net Debt at ${netDebt?.value ?? 'not available'} KMAD, and Net Debt/EBITDA at ${leverage?.value ?? 'not available'}x. WCR stands at ${bfrDays?.value ?? 'N/A'} days. I cannot determine operational root causes from financial statements alone—was this shift driven by input cost inflation, volume changes, or planned CAPEX?`;
      if (missingIndicators.length > 0) {
        answer += ` Missing inputs remain uncalculated for: ${missingIndicators.map((m) => m.code).join(', ')}.`;
      }
    }
  } else if (lang === 'ar') {
    answer = `تُظهر الأرقام المعتمدة لشركة ${ctx.company?.display_name ?? ''} (${ctx.activePeriod}) أن هامش التشغيل يبلغ ${opMargin?.value ?? 'غير متوفر'}% وصافي الدين ${netDebt?.value ?? 'غير متوفر'} ألف درهم، والرافعة المالية (صافي الدين / EBITDA) ${leverage?.value ?? 'غير متوفر'}x، وأيام رأس المال العامل ${bfrDays?.value ?? 'غير متوفر'} يوماً. لا يمكنني تحديد الأسباب التشغيلية من القوائم المالية وحدها: هل يعود هذا التطور إلى ارتفاع تكاليف المدخلات أم تغير حجم المبيعات أم برنامج الاستثمار؟`;
  } else {
    // French default
    if (q.includes('action') || q.includes('retard') || q.includes('plan')) {
      const overdue = ctx.actions.filter((a) => a.status === 'OVERDUE' || a.latest_assessment === 'NOT_ACHIEVED');
      answer =
        overdue.length > 0
          ? `Les données de suivi approuvées pour ${ctx.company?.display_name ?? 'cette entité'} signalent ${overdue.length} action(s) critique(s) : « ${overdue[0].title_fr} » (${overdue[0].latest_assessment}). ${overdue[0].assessment_note} Souhaitez-vous réviser ce plan d’action pour la prochaine période ?`
          : `Aucune action en retard ou non atteinte n’est détectée dans les données approuvées de ${ctx.company?.display_name}.`;
    } else if (q.includes('scénario') || q.includes('scenario') || q.includes('stress') || q.includes('risque')) {
      answer =
        ctx.scenarios.length > 0
          ? `Sur la base des chiffres approuvés ${ctx.activePeriod} (CA : ${rev?.value ?? 'N/D'} KMAD, marge EBITDA : ${ebitdaMargin?.value ?? 'N/D'}%, levier : ${leverage?.value ?? 'N/D'}x), les scénarios prioritaires incluent « ${ctx.scenarios[0].name_fr} » (${ctx.scenarios[0].severity}). Rappel : il s'agit de simulations conditionnelles et non de prévisions officielles.`
          : `Aucun jeu de scénarios n'a encore été exécuté pour ${ctx.activePeriod}.`;
    } else {
      answer = `Les chiffres approuvés pour ${ctx.company?.display_name ?? ''} (${ctx.activePeriod}${ctx.priorPeriod ? ` vs ${ctx.priorPeriod}` : ''}) indiquent une marge opérationnelle de ${opMargin?.value ?? 'non disponible dans les données approuvées'}% (${opMargin?.varianceAbs !== null && opMargin?.varianceAbs !== undefined ? `${opMargin.varianceAbs > 0 ? '+' : ''}${opMargin.varianceAbs} pts` : 'base antérieure indisponible'}), une dette nette de ${netDebt?.value ?? 'non disponible'} KMAD et un levier Dette nette / EBITDA de ${leverage?.value ?? 'non disponible'}x. Le BFR s'établit à ${bfrDays?.value ?? 'N/D'} jours de CA. Je ne peux pas déterminer la cause opérationnelle à partir des seuls états financiers : s'agit-il d'un investissement majeur, d'une hausse des coûts d'intrants ou d'une baisse des volumes ?`;
      if (missingIndicators.length > 0) {
        answer += ` Indicateurs non calculés faute de données : ${missingIndicators.map((m) => m.code).join(', ')}.`;
      }
    }
  }

  return {
    answer,
    citations,
    modelUsed: 'deterministic-rag-engine-v1',
    mode: 'LOCAL_DETERMINISTIC',
  };
}

export async function askCompanyAssistant(params: {
  companyId: string;
  periodLabel?: string;
  question: string;
  language: 'fr' | 'en' | 'ar';
  allowCloudOptIn?: boolean;
}): Promise<AssistantReply> {
  const ctx = buildCompanyScopedContext(params.companyId, params.periodLabel);
  const localOnly = getSetting('local_only_mode', 'true') === 'true';
  const ollamaUrl = getSetting('ollama_base_url', 'http://127.0.0.1:11434');
  const ollamaModel = getSetting('ollama_model', 'qwen2.5:7b-instruct');

  const compactContext = {
    company: ctx.company?.display_name,
    currency: ctx.company?.currency,
    period: ctx.activePeriod,
    priorPeriod: ctx.priorPeriod,
    indicators: ctx.indicators.map((i) => ({
      code: i.code,
      version: i.version,
      value: i.value,
      unit: i.unit,
      status: i.status,
      varianceAbs: i.varianceAbs,
      variancePct: i.variancePct,
    })),
    sourceDocuments: ctx.extracted.slice(0, 8),
    actions: ctx.actions.slice(0, 4),
    topScenarios: ctx.scenarios.slice(0, 4),
  };

  // 1. Try local Ollama first if running on host (strictly local network, no internet)
  if (localOnly || !params.allowCloudOptIn) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1800);
      const res = await fetch(`${ollamaUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: ollamaModel,
          stream: false,
          prompt: `You are an enterprise financial assistant. Respond in ${params.language}. Use ONLY the JSON approved data below. Never invent numbers. Distinguish facts from hypotheses. Ask clarifying questions when causes or inputs are missing.\nDATA:\n${JSON.stringify(compactContext)}\nQUESTION:\n${params.question}`,
        }),
      });
      clearTimeout(timeout);
      if (res.ok) {
        const json = (await res.json()) as { response?: string };
        if (json.response && json.response.trim().length > 0) {
          const fallbackCites = generateDeterministicGroundedReply(params.question, params.language, ctx).citations;
          return {
            answer: json.response.trim(),
            citations: fallbackCites,
            modelUsed: `ollama:${ollamaModel}`,
            mode: 'LOCAL_OLLAMA',
          };
        }
      }
    } catch {
      // Ollama not running locally — fall back cleanly to deterministic grounded engine
    }

    return generateDeterministicGroundedReply(params.question, params.language, ctx);
  }

  // 2. Connected Mode (only when local_only_mode is false AND user opted in AND GEMINI_API_KEY is configured)
  if (!localOnly && params.allowCloudOptIn && process.env.GEMINI_API_KEY) {
    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Approved Company Context (JSON):\n${JSON.stringify(compactContext)}\n\nUser Question (${params.language}): ${params.question}`,
        config: {
          systemInstruction:
            'You are a strict enterprise financial decision-support assistant. Answer in the requested language (fr, en, or ar). ' +
            'Rules: (1) Never invent or calculate new financial figures outside the provided JSON; say "not available in the approved data" if missing. ' +
            '(2) Clearly separate reported actuals, hypotheses, and recommendations. ' +
            '(3) Ask clarifying questions when root causes or assumptions are missing. ' +
            '(4) Cite the period and indicator codes/documents used. Keep answers concise and analytical.',
        },
      });

      const text = response.text?.trim();
      if (text) {
        const fallbackCites = generateDeterministicGroundedReply(params.question, params.language, ctx).citations;
        return {
          answer: text,
          citations: fallbackCites,
          modelUsed: 'gemini-4-hydrogen',
          mode: 'CONNECTED_GEMINI',
        };
      }
    } catch {
      // Graceful fallback if cloud request fails
    }
  }

  return generateDeterministicGroundedReply(params.question, params.language, ctx);
}

export async function proposeAiScenarioHypotheses(params: {
  companyId: string;
  periodLabel: string;
  allowCloudOptIn?: boolean;
}): Promise<
  Array<{
    nameFr: string;
    nameEn: string;
    nameAr: string;
    family: ScenarioFamily;
    severity: ScenarioSeverity;
    rationaleFr: string;
    rationaleEn: string;
    rationaleAr: string;
    shocks: Array<{
      driver: string;
      labelFr: string;
      labelEn: string;
      labelAr: string;
      changePercent: number;
      unit: string;
      sourceType: 'ai_proposal';
    }>;
  }>
> {
  const localOnly = getSetting('local_only_mode', 'true') === 'true';
  if (localOnly || !params.allowCloudOptIn || !process.env.GEMINI_API_KEY) {
    return [];
  }

  const ctx = buildCompanyScopedContext(params.companyId, params.periodLabel);
  try {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Propose 2 additional realistic, company-specific financial stress or strategic scenario hypotheses based on these indicators: ${JSON.stringify(
        ctx.indicators.filter((i) => i.value !== null).map((i) => ({ code: i.code, value: i.value, variancePct: i.variancePct }))
      )}`,
      config: {
        systemInstruction:
          'Output structured JSON scenario hypotheses using only drivers from: revenue, cogs, operating_expenses, receivables, inventory, payables, total_debt, cash, interest_expense, capex.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              nameFr: { type: Type.STRING },
              nameEn: { type: Type.STRING },
              nameAr: { type: Type.STRING },
              family: { type: Type.STRING },
              severity: { type: Type.STRING },
              rationaleFr: { type: Type.STRING },
              rationaleEn: { type: Type.STRING },
              rationaleAr: { type: Type.STRING },
              shocks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    driver: { type: Type.STRING },
                    changePercent: { type: Type.NUMBER },
                  },
                },
              },
            },
          },
        },
      },
    });

    const parsed = JSON.parse(response.text ?? '[]') as Array<{
      nameFr: string;
      nameEn: string;
      nameAr: string;
      family: string;
      severity: string;
      rationaleFr: string;
      rationaleEn: string;
      rationaleAr: string;
      shocks: Array<{ driver: string; changePercent: number }>;
    }>;

    const validDrivers = new Set([
      'revenue',
      'cogs',
      'operating_expenses',
      'receivables',
      'inventory',
      'payables',
      'total_debt',
      'cash',
      'interest_expense',
      'capex',
    ]);

    return parsed.slice(0, 2).map((item) => ({
      nameFr: item.nameFr || 'Hypothèse IA complémentaire',
      nameEn: item.nameEn || 'Additional AI Hypothesis',
      nameAr: item.nameAr || 'فرضية إضافية للذكاء الاصطناعي',
      family: 'combined_multi_variable' as ScenarioFamily,
      severity: (['OPTIMISTIC', 'MODERATE', 'ADVERSE', 'SEVERE_STRESS'].includes(item.severity)
        ? item.severity
        : 'MODERATE') as ScenarioSeverity,
      rationaleFr: item.rationaleFr || 'Hypothèse générée par le modèle.',
      rationaleEn: item.rationaleEn || 'Model-proposed scenario hypothesis.',
      rationaleAr: item.rationaleAr || 'فرضية مقترحة من النموذج.',
      shocks: (item.shocks || [])
        .filter((s) => validDrivers.has(s.driver) && Number.isFinite(s.changePercent))
        .map((s) => ({
          driver: s.driver,
          labelFr: s.driver,
          labelEn: s.driver,
          labelAr: s.driver,
          changePercent: Math.max(-50, Math.min(50, s.changePercent)),
          unit: '%',
          sourceType: 'ai_proposal' as const,
        })),
    }));
  } catch {
    return [];
  }
}
