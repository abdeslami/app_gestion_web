import { roundDecimal } from './financial';
import type { EvidenceAssessment, TaskStatus } from './types';

export interface MonitoringInput {
  taskId: string;
  status: TaskStatus;
  dueDate: string;
  referenceDate: string;
  targetIndicatorCode: string | null;
  baselineValue: number | null;
  targetValue: number | null;
  measuredNextPeriodValue: number | null;
  direction?: 'LOWER_IS_BETTER' | 'HIGHER_IS_BETTER';
  evidenceProvided: boolean;
}

export interface MonitoringEvaluation {
  taskId: string;
  recommendedStatus: TaskStatus;
  assessment: EvidenceAssessment;
  progressPct: number | null;
  explanationFr: string;
  explanationEn: string;
  explanationAr: string;
  requiresFollowUp: boolean;
}

export function evaluateActionTaskOutcome(input: MonitoringInput): MonitoringEvaluation {
  const isOverdue =
    input.status !== 'COMPLETED' &&
    input.status !== 'CANCELLED' &&
    new Date(input.dueDate).getTime() < new Date(input.referenceDate).getTime();

  // If no target indicator or no measured value yet, we MUST report NOT_EVIDENCED — never equate missing evidence with proven failure!
  if (
    !input.targetIndicatorCode ||
    input.measuredNextPeriodValue === null ||
    input.baselineValue === null ||
    input.targetValue === null
  ) {
    if (!input.evidenceProvided) {
      return {
        taskId: input.taskId,
        recommendedStatus: isOverdue ? 'OVERDUE' : input.status,
        assessment: 'NOT_EVIDENCED',
        progressPct: null,
        explanationFr: isOverdue
          ? 'Échéance dépassée et données mesurées indisponibles : vérification impossible (NON PROUVÉ).'
          : 'Preuve chiffrée non encore disponible dans la période approuvée suivante (NON PROUVÉ).',
        explanationEn: isOverdue
          ? 'Deadline passed and measured next-period data is unavailable: cannot verify (NOT EVIDENCED).'
          : 'Measured evidence is not yet available in the next approved period (NOT EVIDENCED).',
        explanationAr: isOverdue
          ? 'تم تجاوز الموعد النهائي والبيانات المقاسة غير متوفرة: يتعذر التحقق (غير موثق).'
          : 'الأدلة الرقمية غير متوفرة بعد في الفترة المعتمدة التالية (غير موثق).',
        requiresFollowUp: true,
      };
    }
  }

  if (
    input.baselineValue !== null &&
    input.targetValue !== null &&
    input.measuredNextPeriodValue !== null
  ) {
    const dir =
      input.direction ??
      (input.targetValue < input.baselineValue ? 'LOWER_IS_BETTER' : 'HIGHER_IS_BETTER');

    const plannedDelta = input.targetValue - input.baselineValue;
    const actualDelta = input.measuredNextPeriodValue - input.baselineValue;

    if (plannedDelta === 0) {
      const achieved = input.measuredNextPeriodValue === input.targetValue;
      return {
        taskId: input.taskId,
        recommendedStatus: achieved ? 'COMPLETED' : isOverdue ? 'OVERDUE' : input.status,
        assessment: achieved ? 'ACHIEVED' : 'NOT_ACHIEVED',
        progressPct: achieved ? 100 : 0,
        explanationFr: achieved ? 'Objectif atteint selon les données approuvées.' : 'Objectif non atteint selon les données mesurées.',
        explanationEn: achieved ? 'Target achieved based on approved figures.' : 'Target not achieved based on measured figures.',
        explanationAr: achieved ? 'تم تحقيق الهدف بناءً على الأرقام المعتمدة.' : 'لم يتحقق الهدف بناءً على الأرقام المقاسة.',
        requiresFollowUp: !achieved,
      };
    }

    const rawRatio = actualDelta / plannedDelta;
    const progressPct = roundDecimal(Math.max(0, Math.min(150, rawRatio * 100)), 1);

    const targetReached =
      dir === 'LOWER_IS_BETTER'
        ? input.measuredNextPeriodValue <= input.targetValue
        : input.measuredNextPeriodValue >= input.targetValue;

    if (targetReached) {
      return {
        taskId: input.taskId,
        recommendedStatus: 'COMPLETED',
        assessment: 'ACHIEVED',
        progressPct: Math.max(100, progressPct),
        explanationFr: `Objectif atteint : valeur mesurée ${input.measuredNextPeriodValue} vs cible ${input.targetValue} (base ${input.baselineValue}).`,
        explanationEn: `Target achieved: measured ${input.measuredNextPeriodValue} vs target ${input.targetValue} (baseline ${input.baselineValue}).`,
        explanationAr: `تحقق الهدف: القيمة المقاسة ${input.measuredNextPeriodValue} مقابل المستهدف ${input.targetValue}.`,
        requiresFollowUp: false,
      };
    }

    if (rawRatio > 0.2 && rawRatio < 1) {
      return {
        taskId: input.taskId,
        recommendedStatus: isOverdue ? 'OVERDUE' : 'PARTIALLY_COMPLETED',
        assessment: 'PARTIALLY_ACHIEVED',
        progressPct,
        explanationFr: `Objectif partiellement atteint (${progressPct}%) : amélioration observée (${input.measuredNextPeriodValue}) mais en deçà de la cible (${input.targetValue}).`,
        explanationEn: `Target partially achieved (${progressPct}%): improvement observed (${input.measuredNextPeriodValue}) but short of target (${input.targetValue}).`,
        explanationAr: `تحقق الهدف جزئياً (${progressPct}%): تحسن مسجل (${input.measuredNextPeriodValue}) لكنه دون المستهدف (${input.targetValue}).`,
        requiresFollowUp: true,
      };
    }

    return {
      taskId: input.taskId,
      recommendedStatus: isOverdue ? 'OVERDUE' : input.status,
      assessment: 'NOT_ACHIEVED',
      progressPct: 0,
      explanationFr: `Objectif non atteint d'après les derniers chiffres approuvés (${input.measuredNextPeriodValue} vs cible ${input.targetValue}). Révision recommandée.`,
      explanationEn: `Planned target not achieved based on latest approved figures (${input.measuredNextPeriodValue} vs target ${input.targetValue}). Revision recommended.`,
      explanationAr: `لم يتحقق الهدف المخطط وفق آخر الأرقام المعتمدة (${input.measuredNextPeriodValue} مقابل ${input.targetValue}). يوصى بالمراجعة.`,
      requiresFollowUp: true,
    };
  }

  return {
    taskId: input.taskId,
    recommendedStatus: isOverdue ? 'OVERDUE' : input.status,
    assessment: 'NOT_EVIDENCED',
    progressPct: null,
    explanationFr: 'Vérification en attente de nouvelles données chiffrées.',
    explanationEn: 'Awaiting measured period data for verification.',
    explanationAr: 'في انتظار بيانات الفترة المقاسة للتحقق.',
    requiresFollowUp: true,
  };
}
