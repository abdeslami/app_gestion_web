import { calculateIndicators, DEFAULT_FORMULA_CATALOG, roundDecimal } from './financial';
import type {
  FactMap,
  FormulaDefinition,
  GeneratedScenario,
  IndicatorOutput,
  ScenarioAssumptionInput,
  ScenarioFamily,
  ScenarioSeverity,
} from './types';

interface ScenarioBlueprint {
  key: string;
  family: ScenarioFamily;
  severity: ScenarioSeverity;
  horizon: string;
  nameFr: string;
  nameEn: string;
  nameAr: string;
  rationaleFr: string;
  rationaleEn: string;
  rationaleAr: string;
  mitigationFr: string;
  mitigationEn: string;
  mitigationAr: string;
  shocks: Array<{
    driver: string;
    labelFr: string;
    labelEn: string;
    labelAr: string;
    changePercent: number | null;
    changeAbsolute?: number | null;
    unit: string;
    sourceType: ScenarioAssumptionInput['sourceType'];
  }>;
}

const SCENARIO_TAXONOMY_BLUEPRINTS: ScenarioBlueprint[] = [
  // 0. Baseline Reference
  {
    key: 'baseline_reference',
    family: 'strategic',
    severity: 'BASELINE',
    horizon: 'N+1',
    nameFr: 'Scénario de référence (Base approuvée)',
    nameEn: 'Approved Baseline Reference',
    nameAr: 'السيناريو المرجعي الأساسي المعتمد',
    rationaleFr: 'Reconduction des derniers états financiers approuvés sans choc exogène.',
    rationaleEn: 'Continuation of latest approved actuals without exogenous shocks.',
    rationaleAr: 'استمرار آخر البيانات المالية المعتمدة دون صدمات خارجية.',
    mitigationFr: 'Maintenir le suivi périodique des indicateurs clés.',
    mitigationEn: 'Maintain periodic monitoring of core KPIs.',
    mitigationAr: 'الحفاظ على المتابعة الدورية للمؤشرات الرئيسية.',
    shocks: [],
  },
  // Commercial & Activity
  {
    key: 'rev_expansion_10',
    family: 'commercial_activity',
    severity: 'OPTIMISTIC',
    horizon: 'N+1',
    nameFr: 'Croissance commerciale soutenue (+10% CA)',
    nameEn: 'Commercial Expansion (+10% Revenue)',
    nameAr: 'نمو تجاري مستدام (+10% في رقم المعاملات)',
    rationaleFr: 'Hausse des volumes de vente ou gain de parts de marché avec élasticité partielle des coûts variables.',
    rationaleEn: 'Higher sales volume or market share gain with partial variable cost scaling.',
    rationaleAr: 'زيادة حجم المبيعات مع مرونة جزئية في التكاليف المتغيرة.',
    mitigationFr: 'Sécuriser la capacité logistique et le besoin en fonds de roulement associé.',
    mitigationEn: 'Secure logistics capacity and incremental working capital.',
    mitigationAr: 'تأمين القدرة اللوجستية ورأس المال العامل الإضافي.',
    shocks: [
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: 10, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cogs', labelFr: 'Coût des ventes', labelEn: 'COGS', labelAr: 'تكلفة المبيعات', changePercent: 6.5, unit: '%', sourceType: 'approved_policy' },
      { driver: 'receivables', labelFr: 'Créances clients', labelEn: 'Receivables', labelAr: 'الذمم المدينة', changePercent: 8, unit: '%', sourceType: 'approved_policy' },
    ],
  },
  {
    key: 'rev_drop_12',
    family: 'commercial_activity',
    severity: 'ADVERSE',
    horizon: 'N+1',
    nameFr: 'Contraction de la demande (-12% CA)',
    nameEn: 'Demand Contraction (-12% Revenue)',
    nameAr: 'تقلص الطلب (-12% في رقم المعاملات)',
    rationaleFr: 'Baisse des commandes ou ralentissement sectoriel impactant l’absorption des charges fixes.',
    rationaleEn: 'Order slowdown compressing fixed-cost absorption.',
    rationaleAr: 'تباطؤ الطلبات مما يؤثر على استيعاب التكاليف الثابتة.',
    mitigationFr: 'Activer un plan de flexibilité des charges variables et différer le CAPEX non critique.',
    mitigationEn: 'Activate variable cost flex plan and defer non-critical CAPEX.',
    mitigationAr: 'تفعيل خطة مرونة التكاليف وتأجيل النفقات الرأسمالية غير العاجلة.',
    shocks: [
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: -12, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cogs', labelFr: 'Coût des ventes', labelEn: 'COGS', labelAr: 'تكلفة المبيعات', changePercent: -7, unit: '%', sourceType: 'approved_policy' },
    ],
  },
  {
    key: 'major_client_loss_18',
    family: 'commercial_activity',
    severity: 'SEVERE_STRESS',
    horizon: 'N+1',
    nameFr: 'Perte d’un client majeur (-18% CA)',
    nameEn: 'Major Customer Loss (-18% Revenue)',
    nameAr: 'فقدان عميل رئيسي (-18% في رقم المعاملات)',
    rationaleFr: 'Risque de concentration commerciale entraînant une rupture brutale de volume.',
    rationaleEn: 'Customer concentration event causing abrupt volume contraction.',
    rationaleAr: 'تأثير التركز التجاري المؤدي إلى انخفاض حاد في الحجم.',
    mitigationFr: 'Diversifier le portefeuille commercial et renégocier les seuils d’engagement fixes.',
    mitigationEn: 'Diversify commercial pipeline and renegotiate fixed supply commitments.',
    mitigationAr: 'تنويع محفظة العملاء وإعادة التفاوض على الالتزامات الثابتة.',
    shocks: [
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: -18, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cogs', labelFr: 'Coût des ventes', labelEn: 'COGS', labelAr: 'تكلفة المبيعات', changePercent: -11, unit: '%', sourceType: 'approved_policy' },
    ],
  },
  {
    key: 'pricing_mix_shift_plus5',
    family: 'commercial_activity',
    severity: 'OPTIMISTIC',
    horizon: 'N+1',
    nameFr: 'Amélioration du mix-produit et prix (+5% CA à coûts stables)',
    nameEn: 'Favorable Price & Mix Shift (+5% Revenue)',
    nameAr: 'تحسن مزيج المنتجات والأسعار (+5%)',
    rationaleFr: 'Revalorisation tarifaire sélective sur les segments à plus forte valeur ajoutée.',
    rationaleEn: 'Selective price realization across higher-margin segments.',
    rationaleAr: 'تحسين انتقائي للأسعار في القطاعات ذات القيمة المضافة الأعلى.',
    mitigationFr: 'Surveiller le taux de rétention commerciale suite aux ajustements tarifaires.',
    mitigationEn: 'Monitor customer retention following pricing adjustments.',
    mitigationAr: 'مراقبة احتفاظ العملاء بعد تعديل الأسعار.',
    shocks: [
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: 5, unit: '%', sourceType: 'ai_proposal' },
    ],
  },
  {
    key: 'production_downtime_8',
    family: 'commercial_activity',
    severity: 'ADVERSE',
    horizon: 'N+1',
    nameFr: 'Arrêt technique temporaire / contrainte de capacité (-8% CA, +4% OPEX)',
    nameEn: 'Temporary Plant Downtime (-8% Revenue, +4% OPEX)',
    nameAr: 'توقف تقني مؤقت / قيد في القدرة (-8% إيرادات، +4% مصاريف)',
    rationaleFr: 'Interruption non planifiée d’une ligne de production nécessitant une maintenance corrective.',
    rationaleEn: 'Unplanned production line interruption requiring corrective maintenance.',
    rationaleAr: 'توقف غير مخطط لخط الإنتاج يتطلب صيانة تصحيحية.',
    mitigationFr: 'Renforcer la maintenance préventive et les stocks tampons critiques.',
    mitigationEn: 'Strengthen preventive maintenance and critical safety stocks.',
    mitigationAr: 'تعزيز الصيانة الوقائية والمخزون الاحتياطي.',
    shocks: [
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: -8, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'operating_expenses', labelFr: 'Charges opérationnelles', labelEn: 'Operating Expenses', labelAr: 'المصاريف التشغيلية', changePercent: 4, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  // Cost & Operations
  {
    key: 'raw_material_shock_12',
    family: 'cost_operations',
    severity: 'ADVERSE',
    horizon: 'N+1',
    nameFr: 'Inflation des matières premières (+12% Coût des ventes)',
    nameEn: 'Raw Material Cost Shock (+12% COGS)',
    nameAr: 'صدمة تكلفة المواد الأولية (+12% تكلفة المبيعات)',
    rationaleFr: 'Tension sur les marchés d’approvisionnement sans répercussion immédiate sur les prix de vente.',
    rationaleEn: 'Supply-market cost inflation without immediate pass-through to selling prices.',
    rationaleAr: 'ارتفاع تكاليف التوريد دون إمكانية تمريرها فوراً لأسعار البيع.',
    mitigationFr: 'Mettre en place des contrats cadres indexés et sécuriser les achats stratégiques.',
    mitigationEn: 'Implement indexed supply contracts and hedge strategic inputs.',
    mitigationAr: 'إبرام عقود إطارية مفهرسة وتأمين المشتريات الاستراتيجية.',
    shocks: [
      { driver: 'cogs', labelFr: 'Coût des ventes', labelEn: 'COGS', labelAr: 'تكلفة المبيعات', changePercent: 12, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  {
    key: 'energy_shock_18',
    family: 'cost_operations',
    severity: 'ADVERSE',
    horizon: 'N+1',
    nameFr: 'Choc énergétique et utilités (+18% charges énergie / +9% OPEX)',
    nameEn: 'Energy & Utilities Shock (+9% OPEX)',
    nameAr: 'صدمة أسعار الطاقة (+9% مصاريف تشغيلية)',
    rationaleFr: 'Hausse marquée du coût de l’énergie et de la logistique industrielle.',
    rationaleEn: 'Sharp increase in energy tariffs and industrial logistics expenses.',
    rationaleAr: 'ارتفاع حاد في تعريفات الطاقة وتكاليف اللوجستيك.',
    mitigationFr: 'Accélérer les projets d’efficacité énergétique et d’autoproduction.',
    mitigationEn: 'Accelerate energy efficiency and self-generation initiatives.',
    mitigationAr: 'تسريع مشاريع كفاءة الطاقة والإنتاج الذاتي.',
    shocks: [
      { driver: 'operating_expenses', labelFr: 'Charges opérationnelles', labelEn: 'Operating Expenses', labelAr: 'المصاريف التشغيلية', changePercent: 9, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cogs', labelFr: 'Coût des ventes', labelEn: 'COGS', labelAr: 'تكلفة المبيعات', changePercent: 4, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  {
    key: 'personnel_inflation_7',
    family: 'cost_operations',
    severity: 'MODERATE',
    horizon: 'N+1',
    nameFr: 'Revalorisation masse salariale et sous-traitance (+7% OPEX)',
    nameEn: 'Personnel & Subcontracting Inflation (+7% OPEX)',
    nameAr: 'ارتفاع تكاليف الموظفين والمناولة (+7% مصاريف)',
    rationaleFr: 'Ajustement salarial et tension sur les compétences techniques spécialisées.',
    rationaleEn: 'Wage adjustments and specialized technical labor tightness.',
    rationaleAr: 'تعديلات الأجور وشح الكفاءات التقنية المتخصصة.',
    mitigationFr: 'Lier les gains salariaux à des objectifs mesurables de productivité.',
    mitigationEn: 'Tie compensation growth to measurable productivity gains.',
    mitigationAr: 'ربط الزيادات بأهداف إنتاجية قابلة للقياس.',
    shocks: [
      { driver: 'operating_expenses', labelFr: 'Charges opérationnelles', labelEn: 'Operating Expenses', labelAr: 'المصاريف التشغيلية', changePercent: 7, unit: '%', sourceType: 'historical_observation' },
    ],
  },
  {
    key: 'cost_efficiency_program',
    family: 'cost_operations',
    severity: 'OPTIMISTIC',
    horizon: 'N+1',
    nameFr: 'Programme d’efficience opérationnelle (-6% OPEX, -3% COGS)',
    nameEn: 'Operating Efficiency Program (-6% OPEX, -3% COGS)',
    nameAr: 'برنامج الكفاءة التشغيلية (-6% مصاريف، -3% تكلفة)',
    rationaleFr: 'Plan de réduction des coûts généraux, optimisation des achats et digitalisation.',
    rationaleEn: 'Overhead rationalization, procurement optimization, and process automation.',
    rationaleAr: 'ترشيد المصاريف العامة وتحسين المشتريات.',
    mitigationFr: 'Suivre les économies réalisées trimestriellement via le moteur de monitoring.',
    mitigationEn: 'Track realized savings quarterly via the monitoring engine.',
    mitigationAr: 'متابعة الوفورات المحققة فصلياً عبر محرك المراقبة.',
    shocks: [
      { driver: 'operating_expenses', labelFr: 'Charges opérationnelles', labelEn: 'Operating Expenses', labelAr: 'المصاريف التشغيلية', changePercent: -6, unit: '%', sourceType: 'ai_proposal' },
      { driver: 'cogs', labelFr: 'Coût des ventes', labelEn: 'COGS', labelAr: 'تكلفة المبيعات', changePercent: -3, unit: '%', sourceType: 'ai_proposal' },
    ],
  },
  // Financial & Treasury
  {
    key: 'bfr_deterioration_20',
    family: 'financial_treasury',
    severity: 'ADVERSE',
    horizon: 'N+1',
    nameFr: 'Tensions sur le BFR (+25% créances, +15% stocks)',
    nameEn: 'WCR Pressure (+25% Receivables, +15% Inventory)',
    nameAr: 'ضغط على رأس المال العامل (+25% ذمم، +15% مخزون)',
    rationaleFr: 'Allongement des délais de paiement clients et gonflement des stocks immobilisés.',
    rationaleEn: 'Longer customer collection periods and higher inventory buildup.',
    rationaleAr: 'إطالة آجال تحصيل العملاء وارتفاع المخزون.',
    mitigationFr: 'Mettre en place l’affacturage sélectif et resserrer les limites de crédit client.',
    mitigationEn: 'Deploy selective receivables factoring and tighten credit limits.',
    mitigationAr: 'تفعيل التحصيل السريع وتشديد سقوف ائتمان العملاء.',
    shocks: [
      { driver: 'receivables', labelFr: 'Créances clients', labelEn: 'Receivables', labelAr: 'الذمم المدينة', changePercent: 25, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'inventory', labelFr: 'Stocks', labelEn: 'Inventory', labelAr: 'المخزون', changePercent: 15, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cash', labelFr: 'Trésorerie', labelEn: 'Cash', labelAr: 'السيولة النقدية', changePercent: -20, unit: '%', sourceType: 'approved_policy' },
    ],
  },
  {
    key: 'bfr_optimization_15',
    family: 'financial_treasury',
    severity: 'OPTIMISTIC',
    horizon: 'N+1',
    nameFr: 'Libération de trésorerie via BFR (-18% créances, +10% dettes fourn.)',
    nameEn: 'Cash Release via WCR Optimization',
    nameAr: 'تحرير السيولة عبر تحسين رأس المال العامل',
    rationaleFr: 'Réduction du DSO et alignement des conditions fournisseurs.',
    rationaleEn: 'DSO reduction and vendor payment term alignment.',
    rationaleAr: 'تقليص آجال التحصيل ومواءمة شروط الموردين.',
    mitigationFr: 'Formaliser un objectif mensuel de DSO par filiale.',
    mitigationEn: 'Formalize monthly DSO targets per subsidiary.',
    mitigationAr: 'تحديد هدف شهري لأيام التحصيل لكل شركة تابعة.',
    shocks: [
      { driver: 'receivables', labelFr: 'Créances clients', labelEn: 'Receivables', labelAr: 'الذمم المدينة', changePercent: -18, unit: '%', sourceType: 'ai_proposal' },
      { driver: 'payables', labelFr: 'Dettes fournisseurs', labelEn: 'Payables', labelAr: 'ذمم الموردين', changePercent: 10, unit: '%', sourceType: 'ai_proposal' },
      { driver: 'cash', labelFr: 'Trésorerie', labelEn: 'Cash', labelAr: 'السيولة النقدية', changePercent: 18, unit: '%', sourceType: 'approved_policy' },
    ],
  },
  {
    key: 'rate_hike_200bps',
    family: 'financial_treasury',
    severity: 'MODERATE',
    horizon: 'N+1',
    nameFr: 'Hausse des taux de financement (+25% charges d’intérêts)',
    nameEn: 'Interest Rate Hike (+25% Interest Expense)',
    nameAr: 'ارتفاع أسعار الفائدة (+25% تكلفة الفوائد)',
    rationaleFr: 'Renchérissement de la dette à taux variable et du coût de refinancement.',
    rationaleEn: 'Higher floating-rate debt cost and refinancing spread.',
    rationaleAr: 'ارتفاع تكلفة الديون ذات الفائدة المتغيرة وإعادة التمويل.',
    mitigationFr: 'Couvrir l’exposition variable via des instruments de taux ou émission à taux fixe.',
    mitigationEn: 'Hedge floating debt exposure or lock fixed-rate bond tranches.',
    mitigationAr: 'تغطية الديون المتغيرة أو إصدار شرائح بسعر فائدة ثابت.',
    shocks: [
      { driver: 'interest_expense', labelFr: 'Charges financières', labelEn: 'Interest Expense', labelAr: 'مصاريف الفوائد', changePercent: 25, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  {
    key: 'rate_easing_15',
    family: 'financial_treasury',
    severity: 'OPTIMISTIC',
    horizon: 'N+1',
    nameFr: 'Détente des taux et refinancement optimisé (-15% intérêts)',
    nameEn: 'Rate Easing & Refinancing (-15% Interest)',
    nameAr: 'انخفاض الفوائد وإعادة تمويل محسنة (-15%)',
    rationaleFr: 'Conditions de marché favorables permettant de refinancer la dette courte.',
    rationaleEn: 'Favorable credit conditions reducing short-term debt service.',
    rationaleAr: 'ظروف سوق مواتية تسمح بتخفيض كلفة الدين.',
    mitigationFr: 'Préparer le dossier d’émission obligataire pour capter la fenêtre de marché.',
    mitigationEn: 'Prepare bond issuance documentation to capture favorable window.',
    mitigationAr: 'إعداد ملف الإصدار السندي لاغتنام نافذة السوق.',
    shocks: [
      { driver: 'interest_expense', labelFr: 'Charges financières', labelEn: 'Interest Expense', labelAr: 'مصاريف الفوائد', changePercent: -15, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  {
    key: 'refinancing_delay_liquidity',
    family: 'financial_treasury',
    severity: 'SEVERE_STRESS',
    horizon: 'N+1',
    nameFr: 'Retard de refinancement et tension de liquidité (-35% cash, +18% intérêts)',
    nameEn: 'Refinancing Delay & Liquidity Squeeze',
    nameAr: 'تأخر إعادة التمويل وضغط السيولة',
    rationaleFr: 'Financement obligataire ou bancaire partiel/retardé imposant des lignes relais coûteuses.',
    rationaleEn: 'Partial or delayed refinancing forcing expensive bridge liquidity.',
    rationaleAr: 'تمويل جزئي أو متأخر يفرض تسهيلات جسرية مكلفة.',
    mitigationFr: 'Sécuriser des lignes confirmées non tirées avant les échéances majeures.',
    mitigationEn: 'Maintain undrawn committed credit lines ahead of major maturities.',
    mitigationAr: 'تأمين خطوط ائتمان مؤكدة قبل الاستحقاقات الكبرى.',
    shocks: [
      { driver: 'cash', labelFr: 'Trésorerie', labelEn: 'Cash', labelAr: 'السيولة النقدية', changePercent: -35, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'interest_expense', labelFr: 'Charges financières', labelEn: 'Interest Expense', labelAr: 'مصاريف الفوائد', changePercent: 18, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'total_debt', labelFr: 'Dette financière totale', labelEn: 'Total Debt', labelAr: 'إجمالي الدين', changePercent: 10, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  // Investment & Project
  {
    key: 'capex_expansion_30',
    family: 'investment_project',
    severity: 'MODERATE',
    horizon: 'N+1',
    nameFr: 'Nouveau cycle d’investissement industriel (+30% CAPEX, +15% dette)',
    nameEn: 'New Industrial CAPEX Cycle (+30% CAPEX, +15% Debt)',
    nameAr: 'دورة استثمار صناعي جديدة (+30% CAPEX)',
    rationaleFr: 'Lancement d’une extension de capacité financée majoritairement par endettement.',
    rationaleEn: 'Capacity expansion project funded largely through incremental debt.',
    rationaleAr: 'إطلاق توسعة إنتاجية ممولة جزئياً بالاقتراض.',
    mitigationFr: 'Caler le tirage de la dette sur l’avancement physique et les flux générés.',
    mitigationEn: 'Stage debt drawdowns to physical project milestones.',
    mitigationAr: 'ربط سحب الديون بتقدم الإنجاز المادي للمشروع.',
    shocks: [
      { driver: 'capex', labelFr: 'CAPEX', labelEn: 'CAPEX', labelAr: 'النفقات الرأسمالية', changePercent: 30, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'total_debt', labelFr: 'Dette financière totale', labelEn: 'Total Debt', labelAr: 'إجمالي الدين', changePercent: 15, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'interest_expense', labelFr: 'Charges financières', labelEn: 'Interest Expense', labelAr: 'مصاريف الفوائد', changePercent: 12, unit: '%', sourceType: 'approved_policy' },
    ],
  },
  {
    key: 'project_overspend_delay',
    family: 'investment_project',
    severity: 'ADVERSE',
    horizon: 'N+1',
    nameFr: 'Dépassement CAPEX (+22%) et retard de montée en charge (-5% CA)',
    nameEn: 'CAPEX Overspend (+22%) & Ramp-Up Delay (-5% Revenue)',
    nameAr: 'تجاوز تكلفة المشروع (+22%) وتأخر الإيرادات (-5%)',
    rationaleFr: 'Surcoût d’ingénierie combiné à un décalage de mise en service commerciale.',
    rationaleEn: 'Engineering cost overrun paired with delayed commercial commissioning.',
    rationaleAr: 'تجاوز التكاليف الهندسية مع تأخر التشغيل التجاري.',
    mitigationFr: 'Instaurer des jalons budgétaires stricts et des réserves pour aléas.',
    mitigationEn: 'Enforce strict stage-gate budget controls and contingency buffers.',
    mitigationAr: 'فرض ضوابط مرحلية صارمة للميزانية واحتياطيات للطوارئ.',
    shocks: [
      { driver: 'capex', labelFr: 'CAPEX', labelEn: 'CAPEX', labelAr: 'النفقات الرأسمالية', changePercent: 22, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: -5, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'total_debt', labelFr: 'Dette financière totale', labelEn: 'Total Debt', labelAr: 'إجمالي الدين', changePercent: 12, unit: '%', sourceType: 'approved_policy' },
    ],
  },
  {
    key: 'capex_deferral_preserve',
    family: 'investment_project',
    severity: 'OPTIMISTIC',
    horizon: 'N+1',
    nameFr: 'Priorisation CAPEX (-25% investissements non critiques)',
    nameEn: 'CAPEX Prioritization (-25% Non-Critical Spend)',
    nameAr: 'ترشيد النفقات الرأسمالية (-25%)',
    rationaleFr: 'Report des investissements discrétionnaires pour protéger la trésorerie et désendetter.',
    rationaleEn: 'Deferral of discretionary CAPEX to protect liquidity and deleverage.',
    rationaleAr: 'تأجيل الاستثمارات غير الملحة لحماية السيولة وتقليص الديون.',
    mitigationFr: 'Vérifier l’absence d’impact sur la maintenance réglementaire et sécurité.',
    mitigationEn: 'Confirm zero impact on regulatory and safety maintenance.',
    mitigationAr: 'التأكد من عدم تأثر الصيانة التنظيمية والسلامة.',
    shocks: [
      { driver: 'capex', labelFr: 'CAPEX', labelEn: 'CAPEX', labelAr: 'النفقات الرأسمالية', changePercent: -25, unit: '%', sourceType: 'ai_proposal' },
      { driver: 'cash', labelFr: 'Trésorerie', labelEn: 'Cash', labelAr: 'السيولة النقدية', changePercent: 12, unit: '%', sourceType: 'approved_policy' },
    ],
  },
  // Credit, Counterparty & Concentration
  {
    key: 'customer_default_shock',
    family: 'credit_counterparty',
    severity: 'ADVERSE',
    horizon: 'N+1',
    nameFr: 'Défaut de paiement client significatif (+30% créances, +5% OPEX dépréciation)',
    nameEn: 'Significant Customer Default & Provisioning',
    nameAr: 'تعثر عميل رئيسي ومخصصات مخاطر الائتمان',
    rationaleFr: 'Incident de contrepartie nécessitant une provision pour créances douteuses et gel de trésorerie.',
    rationaleEn: 'Counterparty default triggering doubtful-account provisioning and cash shortfall.',
    rationaleAr: 'تعثر طرف مقابل يستوجب تكوين مخصصات ويؤثر على السيولة.',
    mitigationFr: 'Souscrire une assurance-crédit sur les dix premiers comptes clients.',
    mitigationEn: 'Put credit insurance in place across top ten customer exposures.',
    mitigationAr: 'تأمين الائتمان التجاري لأكبر عشرة عملاء.',
    shocks: [
      { driver: 'receivables', labelFr: 'Créances clients', labelEn: 'Receivables', labelAr: 'الذمم المدينة', changePercent: 30, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'operating_expenses', labelFr: 'Charges opérationnelles', labelEn: 'Operating Expenses', labelAr: 'المصاريف التشغيلية', changePercent: 5, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cash', labelFr: 'Trésorerie', labelEn: 'Cash', labelAr: 'السيولة النقدية', changePercent: -15, unit: '%', sourceType: 'approved_policy' },
    ],
  },
  {
    key: 'supplier_disruption',
    family: 'credit_counterparty',
    severity: 'ADVERSE',
    horizon: 'N+1',
    nameFr: 'Rupture fournisseur critique (+9% COGS, -15% dettes fournisseurs)',
    nameEn: 'Critical Supplier Disruption (+9% COGS, -15% Payables)',
    nameAr: 'اضطراب مورد حرج (+9% تكلفة، -15% ذمم الموردين)',
    rationaleFr: 'Recours à des fournisseurs de substitution plus onéreux avec paiement comptant.',
    rationaleEn: 'Shift to higher-cost backup vendors requiring shorter payment terms.',
    rationaleAr: 'اللجوء لموردين بدلاء بتكلفة أعلى وشروط دفع فورية.',
    mitigationFr: 'Qualifier un second fournisseur par intrant critique.',
    mitigationEn: 'Dual-source every critical raw material input.',
    mitigationAr: 'تأهيل مورد بديل لكل مدخل حرج.',
    shocks: [
      { driver: 'cogs', labelFr: 'Coût des ventes', labelEn: 'COGS', labelAr: 'تكلفة المبيعات', changePercent: 9, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'payables', labelFr: 'Dettes fournisseurs', labelEn: 'Payables', labelAr: 'ذمم الموردين', changePercent: -15, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  // Combined Multi-Variable Scenarios
  {
    key: 'combined_stagflation_stress',
    family: 'combined_multi_variable',
    severity: 'SEVERE_STRESS',
    horizon: 'N+1',
    nameFr: 'Stress combiné : baisse CA (-10%), hausse coûts (+8%) et taux (+25%)',
    nameEn: 'Combined Stress: Revenue (-10%), Costs (+8%) & Rates (+25%)',
    nameAr: 'اختبار ضغط مركب: تراجع الإيرادات (-10%) وارتفاع التكاليف (+8%) والفوائد (+25%)',
    rationaleFr: 'Choc macro-sectoriel simultané sur les volumes, les intrants et le coût de la dette.',
    rationaleEn: 'Simultaneous demand slowdown, input inflation, and higher debt-service burden.',
    rationaleAr: 'صدمة مركبة متزامنة على الحجم وتكاليف الإنتاج وخدمة الدين.',
    mitigationFr: 'Déclencher le plan de continuité trésorerie, gel des recrutements et rééchelonnement CAPEX.',
    mitigationEn: 'Trigger treasury contingency plan, hiring freeze, and CAPEX deferral.',
    mitigationAr: 'تفعيل خطة طوارئ السيولة وتجميد التوظيف وإعادة جدولة الاستثمارات.',
    shocks: [
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: -10, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cogs', labelFr: 'Coût des ventes', labelEn: 'COGS', labelAr: 'تكلفة المبيعات', changePercent: 8, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'operating_expenses', labelFr: 'Charges opérationnelles', labelEn: 'Operating Expenses', labelAr: 'المصاريف التشغيلية', changePercent: 5, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'interest_expense', labelFr: 'Charges financières', labelEn: 'Interest Expense', labelAr: 'مصاريف الفوائد', changePercent: 25, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  {
    key: 'combined_capex_cash_refi',
    family: 'combined_multi_variable',
    severity: 'SEVERE_STRESS',
    horizon: 'N+1',
    nameFr: 'Retard projet (+20% CAPEX) + faible trésorerie (-25%) + pression refinancement',
    nameEn: 'Project Delay (+20% CAPEX) + Cash Squeeze + Refinancing Strain',
    nameAr: 'تأخر المشروع (+20% CAPEX) + ضغط السيولة + صعوبة إعادة التمويل',
    rationaleFr: 'Double contrainte d’investissement non productif à court terme et de resserrement du crédit.',
    rationaleEn: 'Twin squeeze from delayed project returns and tighter credit availability.',
    rationaleAr: 'ضغط مزدوج من تأخر عوائد المشروع وتشديد الائتمان.',
    mitigationFr: 'Structurer une émission obligataire multi-tranches à maturité étalée.',
    mitigationEn: 'Structure staggered multi-tranche bond financing.',
    mitigationAr: 'هيكلة إصدار سندات متعدد الشرائح بآجال متدرجة.',
    shocks: [
      { driver: 'capex', labelFr: 'CAPEX', labelEn: 'CAPEX', labelAr: 'النفقات الرأسمالية', changePercent: 20, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cash', labelFr: 'Trésorerie', labelEn: 'Cash', labelAr: 'السيولة النقدية', changePercent: -25, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'total_debt', labelFr: 'Dette financière totale', labelEn: 'Total Debt', labelAr: 'إجمالي الدين', changePercent: 18, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'interest_expense', labelFr: 'Charges financières', labelEn: 'Interest Expense', labelAr: 'مصاريف الفوائد', changePercent: 22, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  {
    key: 'combined_default_bfr',
    family: 'combined_multi_variable',
    severity: 'ADVERSE',
    horizon: 'N+1',
    nameFr: 'Défaut client + allongement délais (+28% créances) + baisse CA (-7%)',
    nameEn: 'Customer Default + Longer Collection (+28% Receivables) + -7% Revenue',
    nameAr: 'تعثر عميل + إطالة التحصيل (+28% ذمم) + تراجع الإيرادات (-7%)',
    rationaleFr: 'Contagion commerciale sur le BFR et le chiffre d’affaires récurrent.',
    rationaleEn: 'Commercial contagion compressing recurring revenue and bloating WCR.',
    rationaleAr: 'عدوى تجارية تضغط على الإيرادات وتضخم رأس المال العامل.',
    mitigationFr: 'Renforcer le scoring crédit client et le suivi hebdomadaire des encaissements.',
    mitigationEn: 'Upgrade credit scoring and weekly cash-collection tracking.',
    mitigationAr: 'تعزيز التقييم الائتماني للعملاء والمتابعة الأسبوعية للتحصيل.',
    shocks: [
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: -7, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'receivables', labelFr: 'Créances clients', labelEn: 'Receivables', labelAr: 'الذمم المدينة', changePercent: 28, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cash', labelFr: 'Trésorerie', labelEn: 'Cash', labelAr: 'السيولة النقدية', changePercent: -18, unit: '%', sourceType: 'approved_policy' },
    ],
  },
  {
    key: 'combined_energy_margin_squeeze',
    family: 'combined_multi_variable',
    severity: 'ADVERSE',
    horizon: 'N+1',
    nameFr: 'Choc énergétique (+14% COGS) + baisse production (-6% CA) + érosion marge',
    nameEn: 'Energy Shock (+14% COGS) + Production Drop (-6% Revenue)',
    nameAr: 'صدمة الطاقة (+14% تكلفة) + تراجع الإنتاج (-6% إيرادات)',
    rationaleFr: 'Pression combinée sur les marges brutes et opérationnelles d’unités énergivores.',
    rationaleEn: 'Compounded gross and operating margin erosion in energy-intensive units.',
    rationaleAr: 'تآكل مركب للهوامش في الوحدات كثيفة استهلاك الطاقة.',
    mitigationFr: 'Optimiser la programmation des pics énergétiques et négocier des PPA.',
    mitigationEn: 'Optimize peak load scheduling and evaluate power purchase agreements.',
    mitigationAr: 'تحسين جدولة أحمال الذروة وتقييم عقود شراء الطاقة.',
    shocks: [
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: -6, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cogs', labelFr: 'Coût des ventes', labelEn: 'COGS', labelAr: 'تكلفة المبيعات', changePercent: 14, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'operating_expenses', labelFr: 'Charges opérationnelles', labelEn: 'Operating Expenses', labelAr: 'المصاريف التشغيلية', changePercent: 4, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  // Strategic Scenarios
  {
    key: 'strategic_new_market_expansion',
    family: 'strategic',
    severity: 'OPTIMISTIC',
    horizon: 'N+2',
    nameFr: 'Expansion vers un nouveau segment export (+16% CA, +10% OPEX, +15% CAPEX)',
    nameEn: 'New Export Segment Expansion (+16% Revenue)',
    nameAr: 'التوسع نحو قطاع تصدير جديد (+16% إيرادات)',
    rationaleFr: 'Déploiement commercial sur un marché adjacent nécessitant un effort d’amorçage.',
    rationaleEn: 'Commercial entry into an adjacent export market with upfront investment.',
    rationaleAr: 'دخول تجاري لسوق تصدير مجاور مع استثمار تمهيدي.',
    mitigationFr: 'Valider la rentabilité marginale par palier de volume export.',
    mitigationEn: 'Validate incremental margin thresholds by export volume milestone.',
    mitigationAr: 'التحقق من الهامش الحدي عند كل مرحلة من حجم التصدير.',
    shocks: [
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: 16, unit: '%', sourceType: 'ai_proposal' },
      { driver: 'cogs', labelFr: 'Coût des ventes', labelEn: 'COGS', labelAr: 'تكلفة المبيعات', changePercent: 10, unit: '%', sourceType: 'approved_policy' },
      { driver: 'operating_expenses', labelFr: 'Charges opérationnelles', labelEn: 'Operating Expenses', labelAr: 'المصاريف التشغيلية', changePercent: 10, unit: '%', sourceType: 'ai_proposal' },
      { driver: 'capex', labelFr: 'CAPEX', labelEn: 'CAPEX', labelAr: 'النفقات الرأسمالية', changePercent: 15, unit: '%', sourceType: 'ai_proposal' },
    ],
  },
  {
    key: 'strategic_restructuring_deleveraging',
    family: 'strategic',
    severity: 'OPTIMISTIC',
    horizon: 'N+1',
    nameFr: 'Programme de restructuration & désendettement (-8% OPEX, -15% dette)',
    nameEn: 'Restructuring & Deleveraging Plan (-8% OPEX, -15% Debt)',
    nameAr: 'برنامج إعادة الهيكلة وتقليص الديون (-8% مصاريف، -15% دين)',
    rationaleFr: 'Cession d’actifs non stratégiques et optimisation de la structure financière.',
    rationaleEn: 'Non-core asset disposal paired with structural cost reduction.',
    rationaleAr: 'التنازل عن أصول غير استراتيجية مع خفض هيكلي للتكاليف.',
    mitigationFr: 'Encadrer les coûts de transition dès le trimestre T1.',
    mitigationEn: 'Ring-fence transition costs starting in Q1.',
    mitigationAr: 'ضبط تكاليف التحول بدءاً من الربع الأول.',
    shocks: [
      { driver: 'operating_expenses', labelFr: 'Charges opérationnelles', labelEn: 'Operating Expenses', labelAr: 'المصاريف التشغيلية', changePercent: -8, unit: '%', sourceType: 'ai_proposal' },
      { driver: 'total_debt', labelFr: 'Dette financière totale', labelEn: 'Total Debt', labelAr: 'إجمالي الدين', changePercent: -15, unit: '%', sourceType: 'ai_proposal' },
      { driver: 'interest_expense', labelFr: 'Charges financières', labelEn: 'Interest Expense', labelAr: 'مصاريف الفوائد', changePercent: -14, unit: '%', sourceType: 'approved_policy' },
    ],
  },
  {
    key: 'strategic_financing_mix_bond',
    family: 'strategic',
    severity: 'MODERATE',
    horizon: 'N+2',
    nameFr: 'Recomposition financière via émission obligataire (+20% dette, +35% cash, -5% coût moyen)',
    nameEn: 'Capital Mix Shift via Bond Issuance',
    nameAr: 'إعادة تشكيل هيكل التمويل عبر إصدار السندات',
    rationaleFr: 'Allongement de la maturité de la dette et constitution d’un coussin de liquidité stratégique.',
    rationaleEn: 'Extending debt maturity profile and building strategic liquidity reserve.',
    rationaleAr: 'تمديد آجال استحقاق الديون وتكوين احتياطي سيولة استراتيجي.',
    mitigationFr: 'Tester les tranches obligataires dans le module Financement Obligataire.',
    mitigationEn: 'Test tranche structures in the Bond Financing workspace.',
    mitigationAr: 'اختبار شرائح السندات في وحدة التمويل بالسندات.',
    shocks: [
      { driver: 'total_debt', labelFr: 'Dette financière totale', labelEn: 'Total Debt', labelAr: 'إجمالي الدين', changePercent: 20, unit: '%', sourceType: 'ai_proposal' },
      { driver: 'cash', labelFr: 'Trésorerie', labelEn: 'Cash', labelAr: 'السيولة النقدية', changePercent: 35, unit: '%', sourceType: 'ai_proposal' },
      { driver: 'interest_expense', labelFr: 'Charges financières', labelEn: 'Interest Expense', labelAr: 'مصاريف الفوائد', changePercent: 12, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
];

// Additional dynamic parametric variations to consistently generate 25+ diverse scenarios
const PARAMETRIC_COMBINATIONS: Array<{
  key: string;
  family: ScenarioFamily;
  severity: ScenarioSeverity;
  nameFr: string;
  nameEn: string;
  nameAr: string;
  shocks: ScenarioBlueprint['shocks'];
}> = [
  {
    key: 'combo_volume_down_5_opex_up_3',
    family: 'commercial_activity',
    severity: 'MODERATE',
    nameFr: 'Ralentissement modéré (-5% CA, +3% OPEX)',
    nameEn: 'Moderate Slowdown (-5% Revenue, +3% OPEX)',
    nameAr: 'تباطؤ معتدل (-5% إيرادات، +3% مصاريف)',
    shocks: [
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: -5, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'operating_expenses', labelFr: 'Charges opérationnelles', labelEn: 'Operating Expenses', labelAr: 'المصاريف التشغيلية', changePercent: 3, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  {
    key: 'combo_inventory_glut_22',
    family: 'financial_treasury',
    severity: 'MODERATE',
    nameFr: 'Surstockage temporaire (+22% stocks, -10% trésorerie)',
    nameEn: 'Temporary Inventory Buildup (+22% Inventory)',
    nameAr: 'تراكم مؤقت للمخزون (+22% مخزون)',
    shocks: [
      { driver: 'inventory', labelFr: 'Stocks', labelEn: 'Inventory', labelAr: 'المخزون', changePercent: 22, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cash', labelFr: 'Trésorerie', labelEn: 'Cash', labelAr: 'السيولة النقدية', changePercent: -10, unit: '%', sourceType: 'approved_policy' },
    ],
  },
  {
    key: 'combo_logistics_cost_spike',
    family: 'cost_operations',
    severity: 'ADVERSE',
    nameFr: 'Surtension logistique et fret (+11% OPEX, +5% COGS)',
    nameEn: 'Freight & Logistics Cost Spike (+11% OPEX)',
    nameAr: 'ارتفاع تكاليف الشحن واللوجستيك (+11% مصاريف)',
    shocks: [
      { driver: 'operating_expenses', labelFr: 'Charges opérationnelles', labelEn: 'Operating Expenses', labelAr: 'المصاريف التشغيلية', changePercent: 11, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cogs', labelFr: 'Coût des ventes', labelEn: 'COGS', labelAr: 'تكلفة المبيعات', changePercent: 5, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  {
    key: 'combo_capex_and_rates',
    family: 'combined_multi_variable',
    severity: 'ADVERSE',
    nameFr: 'CAPEX additionnel (+15%) sous taux élevés (+20% intérêts)',
    nameEn: 'Additional CAPEX (+15%) under Elevated Rates (+20% Interest)',
    nameAr: 'نفقات رأسمالية إضافية (+15%) مع فوائد مرتفعة (+20%)',
    shocks: [
      { driver: 'capex', labelFr: 'CAPEX', labelEn: 'CAPEX', labelAr: 'النفقات الرأسمالية', changePercent: 15, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'interest_expense', labelFr: 'Charges financières', labelEn: 'Interest Expense', labelAr: 'مصاريف الفوائد', changePercent: 20, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  {
    key: 'combo_strong_demand_price_power',
    family: 'strategic',
    severity: 'OPTIMISTIC',
    nameFr: 'Pouvoir de marché & hausse volume (+14% CA, +5% COGS, -2% OPEX)',
    nameEn: 'Volume & Operating Leverage Upside (+14% Revenue)',
    nameAr: 'زخم الطلب والرافعة التشغيلية (+14% إيرادات)',
    shocks: [
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: 14, unit: '%', sourceType: 'ai_proposal' },
      { driver: 'cogs', labelFr: 'Coût des ventes', labelEn: 'COGS', labelAr: 'تكلفة المبيعات', changePercent: 5, unit: '%', sourceType: 'approved_policy' },
      { driver: 'operating_expenses', labelFr: 'Charges opérationnelles', labelEn: 'Operating Expenses', labelAr: 'المصاريف التشغيلية', changePercent: -2, unit: '%', sourceType: 'ai_proposal' },
    ],
  },
  {
    key: 'combo_severe_credit_crunch',
    family: 'credit_counterparty',
    severity: 'SEVERE_STRESS',
    nameFr: 'Crise de contrepartie combinée (-14% CA, +35% créances, -30% trésorerie)',
    nameEn: 'Severe Counterparty & Liquidity Shock',
    nameAr: 'صدمة حادة في الائتمان والسيولة',
    shocks: [
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: -14, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'receivables', labelFr: 'Créances clients', labelEn: 'Receivables', labelAr: 'الذمم المدينة', changePercent: 35, unit: '%', sourceType: 'configurable_stress_range' },
      { driver: 'cash', labelFr: 'Trésorerie', labelEn: 'Cash', labelAr: 'السيولة النقدية', changePercent: -30, unit: '%', sourceType: 'configurable_stress_range' },
    ],
  },
  {
    key: 'combo_debt_paydown_discipline',
    family: 'financial_treasury',
    severity: 'OPTIMISTIC',
    nameFr: 'Désendettement accéléré (-20% dette, -18% intérêts, -15% CAPEX)',
    nameEn: 'Accelerated Deleveraging (-20% Debt, -18% Interest)',
    nameAr: 'تسريع تقليص الديون (-20% دين، -18% فوائد)',
    shocks: [
      { driver: 'total_debt', labelFr: 'Dette financière totale', labelEn: 'Total Debt', labelAr: 'إجمالي الدين', changePercent: -20, unit: '%', sourceType: 'ai_proposal' },
      { driver: 'interest_expense', labelFr: 'Charges financières', labelEn: 'Interest Expense', labelAr: 'مصاريف الفوائد', changePercent: -18, unit: '%', sourceType: 'approved_policy' },
      { driver: 'capex', labelFr: 'CAPEX', labelEn: 'CAPEX', labelAr: 'النفقات الرأسمالية', changePercent: -15, unit: '%', sourceType: 'ai_proposal' },
    ],
  },
  {
    key: 'combo_maintenance_cycle',
    family: 'investment_project',
    severity: 'MODERATE',
    nameFr: 'Grand arrêt de maintenance planifié (+18% CAPEX, -4% CA)',
    nameEn: 'Planned Major Turnaround Maintenance (+18% CAPEX, -4% Revenue)',
    nameAr: 'توقف صيانة رئيسي مخطط (+18% CAPEX، -4% إيرادات)',
    shocks: [
      { driver: 'capex', labelFr: 'CAPEX', labelEn: 'CAPEX', labelAr: 'النفقات الرأسمالية', changePercent: 18, unit: '%', sourceType: 'historical_observation' },
      { driver: 'revenue', labelFr: "Chiffre d'affaires", labelEn: 'Revenue', labelAr: 'رقم المعاملات', changePercent: -4, unit: '%', sourceType: 'historical_observation' },
    ],
  },
];

export function computeScenarioFingerprint(shocks: Array<{ driver: string; changePercent: number | null }>): string {
  if (shocks.length === 0) return 'baseline:0';
  return shocks
    .slice()
    .sort((a, b) => a.driver.localeCompare(b.driver))
    .map((s) => `${s.driver}:${Math.round((s.changePercent ?? 0) * 10) / 10}`)
    .join('|');
}

function applyShocksToFacts(baseline: FactMap, shocks: ScenarioBlueprint['shocks']): Record<string, number | null> {
  const projected: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(baseline)) {
    projected[k] = typeof v === 'number' && Number.isFinite(v) ? v : null;
  }

  for (const shock of shocks) {
    const baseVal = projected[shock.driver];
    if (typeof baseVal === 'number' && Number.isFinite(baseVal) && shock.changePercent !== null) {
      projected[shock.driver] = roundDecimal(baseVal * (1 + shock.changePercent / 100), 2);
    } else if (typeof baseVal === 'number' && Number.isFinite(baseVal) && shock.changeAbsolute) {
      projected[shock.driver] = roundDecimal(baseVal + shock.changeAbsolute, 2);
    }
  }

  // Recompute derived accounting aggregates consistently if components exist
  if (
    typeof projected.revenue === 'number' &&
    typeof projected.cogs === 'number' &&
    typeof projected.operating_expenses === 'number'
  ) {
    const baseRevenue = typeof baseline.revenue === 'number' ? baseline.revenue : null;
    const baseCogs = typeof baseline.cogs === 'number' ? baseline.cogs : null;
    const baseOpex = typeof baseline.operating_expenses === 'number' ? baseline.operating_expenses : null;
    const baseEbitda = typeof baseline.ebitda === 'number' ? baseline.ebitda : null;

    if (baseRevenue !== null && baseCogs !== null && baseOpex !== null && baseEbitda !== null) {
      const baseDerived = baseRevenue - baseCogs - baseOpex;
      const newDerived = projected.revenue - projected.cogs - projected.operating_expenses;
      const deltaDerived = newDerived - baseDerived;
      projected.ebitda = roundDecimal(baseEbitda + deltaDerived, 2);

      if (typeof projected.ebit === 'number') {
        projected.ebit = roundDecimal(projected.ebit + deltaDerived, 2);
      }
      if (typeof projected.net_income === 'number') {
        const baseInt = typeof baseline.interest_expense === 'number' ? baseline.interest_expense : 0;
        const projInt = typeof projected.interest_expense === 'number' ? projected.interest_expense : 0;
        const deltaInt = projInt - baseInt;
        // Effective tax shield proxy (30%) applied deterministically on delta pre-tax income
        const deltaPreTax = deltaDerived - deltaInt;
        projected.net_income = roundDecimal(projected.net_income + deltaPreTax * 0.7, 2);
      }
    }
  }

  return projected;
}

export function generateAutonomousScenarios(params: {
  baselineFacts: FactMap;
  triggerSignals?: string[];
  formulas?: FormulaDefinition[];
  targetCount?: number;
  extraHypotheses?: Array<{
    nameFr: string;
    nameEn: string;
    nameAr: string;
    family: ScenarioFamily;
    severity: ScenarioSeverity;
    rationaleFr: string;
    rationaleEn: string;
    rationaleAr: string;
    shocks: ScenarioBlueprint['shocks'];
  }>;
}): GeneratedScenario[] {
  const formulas = params.formulas ?? DEFAULT_FORMULA_CATALOG;
  const targetCount = Math.max(25, params.targetCount ?? 25);
  const triggerSignals = params.triggerSignals ?? [];

  const baselineIndicators = calculateIndicators(params.baselineFacts, formulas);
  const baseByCode = new Map<string, IndicatorOutput>(baselineIndicators.map((i) => [i.code, i]));

  const allBlueprints: ScenarioBlueprint[] = [
    ...SCENARIO_TAXONOMY_BLUEPRINTS,
    ...PARAMETRIC_COMBINATIONS.map((c) => ({
      ...c,
      horizon: 'N+1',
      rationaleFr: `Combinaison paramétrique générée à partir des règles de corrélation financière (${c.family}).`,
      rationaleEn: `Parametric combination generated via financial correlation rules (${c.family}).`,
      rationaleAr: `تركيبة معيارية مولدة وفق قواعد الارتباط المالي (${c.family}).`,
      mitigationFr: 'Réviser les hypothèses avec la direction financière avant publication.',
      mitigationEn: 'Review assumptions with finance leadership prior to publication.',
      mitigationAr: 'مراجعة الفرضيات مع الإدارة المالية قبل النشر.',
    })),
  ];

  if (params.extraHypotheses) {
    for (let idx = 0; idx < params.extraHypotheses.length; idx++) {
      const h = params.extraHypotheses[idx];
      allBlueprints.push({
        key: `ai_hypothesis_${idx}`,
        family: h.family,
        severity: h.severity,
        horizon: 'N+1',
        nameFr: h.nameFr,
        nameEn: h.nameEn,
        nameAr: h.nameAr,
        rationaleFr: h.rationaleFr,
        rationaleEn: h.rationaleEn,
        rationaleAr: h.rationaleAr,
        mitigationFr: 'Valider les hypothèses proposées par l’IA avec les pièces justificatives.',
        mitigationEn: 'Confirm AI-proposed assumptions with supporting evidence.',
        mitigationAr: 'التحقق من الفرضيات المقترحة من الذكاء الاصطناعي بالوثائق الداعمة.',
        shocks: h.shocks,
      });
    }
  }

  const seenFingerprints = new Set<string>();
  const results: GeneratedScenario[] = [];

  for (const bp of allBlueprints) {
    const fingerprint = computeScenarioFingerprint(bp.shocks);
    if (seenFingerprints.has(fingerprint)) continue;
    seenFingerprints.add(fingerprint);

    const projectedFacts = applyShocksToFacts(params.baselineFacts, bp.shocks);
    const indicators = calculateIndicators(projectedFacts, formulas, params.baselineFacts);

    const assumptions: ScenarioAssumptionInput[] = bp.shocks.map((s) => {
      const bVal = typeof params.baselineFacts[s.driver] === 'number' ? (params.baselineFacts[s.driver] as number) : null;
      return {
        driver: s.driver,
        labelFr: s.labelFr,
        labelEn: s.labelEn,
        labelAr: s.labelAr,
        baselineValue: bVal,
        changePercent: s.changePercent,
        changeAbsolute: s.changeAbsolute ?? null,
        unit: s.unit,
        sourceType: s.sourceType,
        approvalStatus: bVal === null ? 'missing' : 'pending_review',
        confidence: bVal === null ? 'LOW' : s.sourceType === 'historical_observation' ? 'HIGH' : 'MEDIUM',
      };
    });

    const baselineDeltas: GeneratedScenario['baselineDeltas'] = {};
    let maxAbsImpactPct = 0;
    for (const ind of indicators) {
      const baseVal = baseByCode.get(ind.code)?.value ?? null;
      const scenVal = ind.value;
      const dAbs = baseVal !== null && scenVal !== null ? roundDecimal(scenVal - baseVal, 2) : null;
      const dPct =
        baseVal !== null && scenVal !== null && baseVal !== 0
          ? roundDecimal(((scenVal - baseVal) / Math.abs(baseVal)) * 100, 2)
          : null;
      baselineDeltas[ind.code] = { baseline: baseVal, scenario: scenVal, deltaAbs: dAbs, deltaPct: dPct };
      if (dPct !== null && Math.abs(dPct) > maxAbsImpactPct) {
        maxAbsImpactPct = Math.min(100, Math.abs(dPct));
      }
    }

    const materialityScore = bp.severity === 'BASELINE' ? 50 : roundDecimal(Math.min(100, 25 + maxAbsImpactPct * 0.8), 1);
    const plausibilityScore =
      bp.severity === 'BASELINE' ? 100 : bp.severity === 'SEVERE_STRESS' ? 62 : bp.severity === 'ADVERSE' ? 78 : 85;
    const noveltyScore = bp.family === 'combined_multi_variable' ? 92 : bp.family === 'strategic' ? 84 : 72;
    const overallRankScore = roundDecimal(materialityScore * 0.45 + plausibilityScore * 0.35 + noveltyScore * 0.2, 1);

    const missingAssumptions = assumptions.filter((a) => a.baselineValue === null).map((a) => a.driver);

    results.push({
      fingerprint,
      nameFr: bp.nameFr,
      nameEn: bp.nameEn,
      nameAr: bp.nameAr,
      family: bp.family,
      severity: bp.severity,
      horizon: bp.horizon,
      rationaleFr: bp.rationaleFr,
      rationaleEn: bp.rationaleEn,
      rationaleAr: bp.rationaleAr,
      triggerSignals: triggerSignals.length > 0 ? triggerSignals : ['approved_baseline_analysis'],
      assumptions,
      projectedFacts,
      indicators,
      baselineDeltas,
      materialityScore,
      plausibilityScore,
      noveltyScore,
      overallRankScore,
      limitationsFr: [
        'Simulation conditionnelle — ne constitue pas une prévision officielle avant validation.',
        ...(missingAssumptions.length > 0 ? [`Variables manquantes dans la base : ${missingAssumptions.join(', ')}`] : []),
      ],
      limitationsEn: [
        'Conditional simulation — not an official forecast until reviewed and approved.',
        ...(missingAssumptions.length > 0 ? [`Missing baseline drivers: ${missingAssumptions.join(', ')}`] : []),
      ],
      limitationsAr: [
        'محاكاة شرطية — لا تمثل توقعاً رسمياً قبل المراجعة والاعتماد.',
        ...(missingAssumptions.length > 0 ? [`متغيرات مفقودة في الأساس: ${missingAssumptions.join(', ')}`] : []),
      ],
      mitigationFr: bp.mitigationFr,
      mitigationEn: bp.mitigationEn,
      mitigationAr: bp.mitigationAr,
    });
  }

  // Sort keeping baseline first, then by overallRankScore descending
  results.sort((a, b) => {
    if (a.severity === 'BASELINE') return -1;
    if (b.severity === 'BASELINE') return 1;
    return b.overallRankScore - a.overallRankScore;
  });

  return results.slice(0, Math.max(targetCount, results.length));
}
