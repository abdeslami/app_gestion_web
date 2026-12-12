import { roundDecimal } from './financial';

export interface BondTrancheInput {
  id: string;
  label: string;
  trancheType: 'FIXED_BULLET' | 'AMORTIZING' | 'FLOATING' | 'GREEN_BOND';
  currency: string;
  amount: number;
  tenorYears: number;
  gracePeriodYears: number;
  couponRatePct: number | null; // Never invented; null if market input missing
  spreadBps: number | null;
  upfrontFeePct: number | null;
  repaymentProfile: 'BULLET' | 'LINEAR_AMORTIZING' | 'ANNUITY';
}

export interface BondScheduleRow {
  year: number;
  openingPrincipal: number;
  principalRepayment: number;
  interestPayment: number;
  totalDebtService: number;
  closingPrincipal: number;
}

export interface BondSimulationResult {
  targetFinancingAmount: number;
  totalAllocatedAmount: number;
  allocationGap: number;
  isReconciled: boolean;
  missingMarketInputs: string[];
  weightedAverageTenorYears: number | null;
  weightedAverageCouponPct: number | null;
  totalUpfrontFees: number | null;
  totalInterestOverLife: number | null;
  peakAnnualDebtService: number | null;
  postIssuanceNetDebt: number | null;
  postIssuanceLeverage: number | null;
  postIssuanceInterestCoverage: number | null;
  annualSchedule: BondScheduleRow[];
  isPreliminary: true;
}

export function suggestBondTranches(params: {
  targetAmount: number;
  currency: string;
  referenceCouponPct?: number | null;
  referenceFeePct?: number | null;
}): BondTrancheInput[] {
  const { targetAmount, currency } = params;
  const t1 = roundDecimal(targetAmount * 0.4, 2);
  const t2 = roundDecimal(targetAmount * 0.35, 2);
  const t3 = roundDecimal(targetAmount - t1 - t2, 2);

  return [
    {
      id: 'tranche-a-short',
      label: 'Tranche A — Maturité courte amortissable',
      trancheType: 'AMORTIZING',
      currency,
      amount: t1,
      tenorYears: 5,
      gracePeriodYears: 1,
      couponRatePct: params.referenceCouponPct ?? null,
      spreadBps: null,
      upfrontFeePct: params.referenceFeePct ?? null,
      repaymentProfile: 'LINEAR_AMORTIZING',
    },
    {
      id: 'tranche-b-medium',
      label: 'Tranche B — Maturité intermédiaire in fine',
      trancheType: 'FIXED_BULLET',
      currency,
      amount: t2,
      tenorYears: 7,
      gracePeriodYears: 0,
      couponRatePct: params.referenceCouponPct !== null && params.referenceCouponPct !== undefined
        ? roundDecimal(params.referenceCouponPct + 0.35, 2)
        : null,
      spreadBps: null,
      upfrontFeePct: params.referenceFeePct ?? null,
      repaymentProfile: 'BULLET',
    },
    {
      id: 'tranche-c-long',
      label: 'Tranche C — Maturité longue',
      trancheType: 'FIXED_BULLET',
      currency,
      amount: t3,
      tenorYears: 10,
      gracePeriodYears: 0,
      couponRatePct: params.referenceCouponPct !== null && params.referenceCouponPct !== undefined
        ? roundDecimal(params.referenceCouponPct + 0.65, 2)
        : null,
      spreadBps: null,
      upfrontFeePct: params.referenceFeePct ?? null,
      repaymentProfile: 'BULLET',
    },
  ];
}

export function simulateBondStudy(params: {
  targetFinancingAmount: number;
  tranches: BondTrancheInput[];
  existingNetDebt?: number | null;
  baselineEbitda?: number | null;
  existingInterestExpense?: number | null;
  rateShockBps?: number;
  fundingFulfillmentPct?: number;
}): BondSimulationResult {
  const fulfillment = (params.fundingFulfillmentPct ?? 100) / 100;
  const shockPct = (params.rateShockBps ?? 0) / 100;

  const missingMarketInputs: string[] = [];
  let totalAllocated = 0;
  let weightedTenorSum = 0;
  let weightedCouponSum = 0;
  let allCouponsPresent = true;
  let allFeesPresent = true;
  let totalFees = 0;

  const effectiveTranches = params.tranches.map((t) => ({
    ...t,
    effectiveAmount: roundDecimal(t.amount * fulfillment, 2),
  }));

  for (const t of effectiveTranches) {
    totalAllocated += t.effectiveAmount;
    weightedTenorSum += t.effectiveAmount * t.tenorYears;

    if (t.couponRatePct === null || !Number.isFinite(t.couponRatePct)) {
      allCouponsPresent = false;
      missingMarketInputs.push(`${t.label}: couponRatePct`);
    } else {
      weightedCouponSum += t.effectiveAmount * (t.couponRatePct + shockPct);
    }

    if (t.upfrontFeePct === null || !Number.isFinite(t.upfrontFeePct)) {
      allFeesPresent = false;
      missingMarketInputs.push(`${t.label}: upfrontFeePct`);
    } else {
      totalFees += t.effectiveAmount * (t.upfrontFeePct / 100);
    }
  }

  totalAllocated = roundDecimal(totalAllocated, 2);
  const allocationGap = roundDecimal(params.targetFinancingAmount - totalAllocated, 2);
  const isReconciled = Math.abs(allocationGap) <= 0.05;

  const maxTenor = effectiveTranches.reduce((m, t) => Math.max(m, t.tenorYears), 0);
  const annualSchedule: BondScheduleRow[] = [];

  if (allCouponsPresent && maxTenor > 0) {
    const remainingByTranche = effectiveTranches.map((t) => t.effectiveAmount);

    for (let yr = 1; yr <= maxTenor; yr++) {
      let openingTotal = 0;
      let principalTotal = 0;
      let interestTotal = 0;

      for (let idx = 0; idx < effectiveTranches.length; idx++) {
        const t = effectiveTranches[idx];
        const open = remainingByTranche[idx];
        if (open <= 0 || yr > t.tenorYears) continue;

        openingTotal += open;
        const effRate = Math.max(0, (t.couponRatePct as number) + shockPct) / 100;
        const interest = open * effRate;
        interestTotal += interest;

        let principal = 0;
        if (t.repaymentProfile === 'BULLET') {
          principal = yr === t.tenorYears ? open : 0;
        } else {
          // LINEAR_AMORTIZING or ANNUITY simplified linear post-grace
          const amortYears = Math.max(1, t.tenorYears - t.gracePeriodYears);
          if (yr > t.gracePeriodYears) {
            principal = yr === t.tenorYears ? open : roundDecimal(t.effectiveAmount / amortYears, 2);
            principal = Math.min(open, principal);
          }
        }

        principalTotal += principal;
        remainingByTranche[idx] = roundDecimal(open - principal, 2);
      }

      const closingTotal = roundDecimal(openingTotal - principalTotal, 2);
      annualSchedule.push({
        year: yr,
        openingPrincipal: roundDecimal(openingTotal, 2),
        principalRepayment: roundDecimal(principalTotal, 2),
        interestPayment: roundDecimal(interestTotal, 2),
        totalDebtService: roundDecimal(principalTotal + interestTotal, 2),
        closingPrincipal: Math.max(0, closingTotal),
      });
    }
  }

  const totalInterestOverLife =
    allCouponsPresent && annualSchedule.length > 0
      ? roundDecimal(annualSchedule.reduce((s, r) => s + r.interestPayment, 0), 2)
      : null;

  const peakAnnualDebtService =
    allCouponsPresent && annualSchedule.length > 0
      ? roundDecimal(annualSchedule.reduce((m, r) => Math.max(m, r.totalDebtService), 0), 2)
      : null;

  const year1Interest = annualSchedule[0]?.interestPayment ?? null;
  const postIssuanceNetDebt =
    params.existingNetDebt !== null && params.existingNetDebt !== undefined
      ? roundDecimal(params.existingNetDebt + totalAllocated, 2)
      : null;

  const postIssuanceLeverage =
    postIssuanceNetDebt !== null && params.baselineEbitda && params.baselineEbitda > 0
      ? roundDecimal(postIssuanceNetDebt / params.baselineEbitda, 2)
      : null;

  const totalNewInterest =
    year1Interest !== null && params.existingInterestExpense !== null && params.existingInterestExpense !== undefined
      ? params.existingInterestExpense + year1Interest
      : null;

  const postIssuanceInterestCoverage =
    totalNewInterest !== null && totalNewInterest > 0 && params.baselineEbitda
      ? roundDecimal(params.baselineEbitda / totalNewInterest, 2)
      : null;

  return {
    targetFinancingAmount: params.targetFinancingAmount,
    totalAllocatedAmount: totalAllocated,
    allocationGap,
    isReconciled,
    missingMarketInputs,
    weightedAverageTenorYears: totalAllocated > 0 ? roundDecimal(weightedTenorSum / totalAllocated, 2) : null,
    weightedAverageCouponPct:
      allCouponsPresent && totalAllocated > 0 ? roundDecimal(weightedCouponSum / totalAllocated, 2) : null,
    totalUpfrontFees: allFeesPresent ? roundDecimal(totalFees, 2) : null,
    totalInterestOverLife,
    peakAnnualDebtService,
    postIssuanceNetDebt,
    postIssuanceLeverage,
    postIssuanceInterestCoverage,
    annualSchedule,
    isPreliminary: true,
  };
}
