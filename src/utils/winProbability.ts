import type {
  BranchRecord,
  MomAchievedEntry,
  PipelineDeal,
} from '../types/sales';

export interface DealWinPrediction {
  winProbability: number; // 0..100 integer
  tier: 'High' | 'Moderate' | 'Low' | 'Won' | 'Lost';
  expectedValueLakhs: number;
  empiricalWinRatePct: number;
  sourceWinRatePct: number;
  typeWinRatePct: number;
  segmentWinRatePct: number;
  branchWinRatePct: number;
  hasRepeatClientSignal: boolean;
  driverSummary: string;
}

export interface PipelineConversionModel {
  closedCount: number;
  wonCount: number;
  lostCount: number;
  overallWinRatePct: number;
  topLeadSource: { name: string; winRatePct: number; closed: number } | null;
  scoreDeal: (deal: PipelineDeal) => DealWinPrediction;
}

interface WinLossBucket {
  won: number;
  lost: number;
}

function clamp(min: number, max: number, val: number): number {
  return Math.min(max, Math.max(min, val));
}

function bayesianRate(
  bucket: WinLossBucket | undefined,
  priorRate: number,
  priorWeight = 3
): number {
  const w = bucket?.won ?? 0;
  const l = bucket?.lost ?? 0;
  return (w + priorWeight * priorRate) / (w + l + priorWeight);
}

function stageMultiplier(stage: PipelineDeal['stage']): number {
  switch (stage) {
    case 'Negotiation':
      return 1.38;
    case 'Proposal Shared':
      return 0.96;
    case 'Lead':
      return 0.56;
    case 'Won':
      return 1;
    case 'Lost':
      return 0;
  }
}

function stageBaselineRate(stage: PipelineDeal['stage']): number {
  switch (stage) {
    case 'Won':
      return 1;
    case 'Negotiation':
      return 0.72;
    case 'Proposal Shared':
      return 0.45;
    case 'Lead':
      return 0.22;
    case 'Lost':
      return 0;
  }
}

export function buildPipelineConversionModel(
  allDeals: PipelineDeal[],
  momAchieved: MomAchievedEntry[],
  scopedBranchIds: string[],
  branches: BranchRecord[]
): PipelineConversionModel {
  const branchSet = new Set(scopedBranchIds);
  const scopedDeals = allDeals.filter((d) => branchSet.has(d.branchId));

  // Prefer scoped closed deals; fall back to company-wide closed deals if scoped history is sparse (< 4 closed)
  const scopedClosed = scopedDeals.filter((d) => d.stage === 'Won' || d.stage === 'Lost');
  const companyClosed = allDeals.filter((d) => d.stage === 'Won' || d.stage === 'Lost');
  const trainingDeals = scopedClosed.length >= 4 ? scopedClosed : companyClosed;

  let wonCount = 0;
  let lostCount = 0;
  const bySource = new Map<string, WinLossBucket>();
  const byType = new Map<string, WinLossBucket>();
  const bySegment = new Map<string, WinLossBucket>();
  const byBranch = new Map<string, WinLossBucket>();

  const bump = (map: Map<string, WinLossBucket>, key: string, isWon: boolean) => {
    const curr = map.get(key) || { won: 0, lost: 0 };
    if (isWon) curr.won += 1;
    else curr.lost += 1;
    map.set(key, curr);
  };

  trainingDeals.forEach((d) => {
    const isWon = d.stage === 'Won';
    if (isWon) wonCount += 1;
    else lostCount += 1;

    bump(bySource, d.leadSource || 'Other', isWon);
    bump(byType, d.type, isWon);
    bump(bySegment, d.segment, isWon);
    bump(byBranch, d.branchId, isWon);
  });

  const closedCount = wonCount + lostCount;
  // Default prior win rate of 42% when no closed history exists yet
  const overallWinRate = closedCount > 0 ? (wonCount + 1.26) / (closedCount + 3) : 0.42;

  // Identify top-converting lead source with at least 1 closed deal
  let topLeadSource: { name: string; winRatePct: number; closed: number } | null = null;
  bySource.forEach((bucket, name) => {
    const total = bucket.won + bucket.lost;
    if (total === 0) return;
    const rate = bayesianRate(bucket, overallWinRate, 2) * 100;
    if (!topLeadSource || rate > topLeadSource.winRatePct) {
      topLeadSource = { name, winRatePct: rate, closed: total };
    }
  });

  const realizedClients = new Set(
    momAchieved.map((m) => m.clientName.trim().toLowerCase()).filter(Boolean)
  );
  const branchNameMap = new Map(branches.map((b) => [b.id, b.name]));

  const scoreDeal = (deal: PipelineDeal): DealWinPrediction => {
    if (deal.stage === 'Won') {
      return {
        winProbability: 100,
        tier: 'Won',
        expectedValueLakhs: deal.amount,
        empiricalWinRatePct: 100,
        sourceWinRatePct: bayesianRate(bySource.get(deal.leadSource || 'Other'), overallWinRate) * 100,
        typeWinRatePct: bayesianRate(byType.get(deal.type), overallWinRate) * 100,
        segmentWinRatePct: bayesianRate(bySegment.get(deal.segment), overallWinRate) * 100,
        branchWinRatePct: bayesianRate(byBranch.get(deal.branchId), overallWinRate) * 100,
        hasRepeatClientSignal: true,
        driverSummary: 'Closed Won · 100% realized conversion',
      };
    }

    if (deal.stage === 'Lost') {
      return {
        winProbability: 0,
        tier: 'Lost',
        expectedValueLakhs: 0,
        empiricalWinRatePct: 0,
        sourceWinRatePct: bayesianRate(bySource.get(deal.leadSource || 'Other'), overallWinRate) * 100,
        typeWinRatePct: bayesianRate(byType.get(deal.type), overallWinRate) * 100,
        segmentWinRatePct: bayesianRate(bySegment.get(deal.segment), overallWinRate) * 100,
        branchWinRatePct: bayesianRate(byBranch.get(deal.branchId), overallWinRate) * 100,
        hasRepeatClientSignal: false,
        driverSummary: 'Closed Lost · Excluded from active ranking',
      };
    }

    const srcRate = bayesianRate(bySource.get(deal.leadSource || 'Other'), overallWinRate);
    const typeRate = bayesianRate(byType.get(deal.type), overallWinRate);
    const segRate = bayesianRate(bySegment.get(deal.segment), overallWinRate);
    const branchRate = bayesianRate(byBranch.get(deal.branchId), overallWinRate);

    // Weighted empirical win probability based on historical conversions across dimensions
    const empiricalRaw =
      srcRate * 0.35 + typeRate * 0.25 + segRate * 0.2 + branchRate * 0.2;

    const recurrenceAdj = deal.recurring === 'Recurring' ? 0.03 : -0.02;
    const hasRepeatClientSignal = realizedClients.has(deal.clientName.trim().toLowerCase());
    const repeatBoost = hasRepeatClientSignal ? 0.06 : 0;

    // Calibrate historical win probability by current funnel stage progression
    const stageCalibrated = clamp(
      0.06,
      0.95,
      empiricalRaw * stageMultiplier(deal.stage) + recurrenceAdj + repeatBoost
    );

    // Blend calibrated historical conversion (60%) with deal stage / rep probability input (40%)
    const repOrStagePrior = clamp(
      0.05,
      0.95,
      (deal.probabilityPct > 0 ? deal.probabilityPct / 100 : stageBaselineRate(deal.stage))
    );

    const blendedProb =
      closedCount > 0
        ? stageCalibrated * 0.6 + repOrStagePrior * 0.4
        : stageBaselineRate(deal.stage) * 0.5 + repOrStagePrior * 0.5;

    const winProbability = Math.round(clamp(5, 96, blendedProb * 100));
    const tier: DealWinPrediction['tier'] =
      winProbability >= 65 ? 'High' : winProbability >= 40 ? 'Moderate' : 'Low';

    const drivers: string[] = [];
    const srcPct = Math.round(srcRate * 100);
    const typePct = Math.round(typeRate * 100);
    if (closedCount > 0) {
      drivers.push(`${deal.leadSource.split(' ')[0]} ${srcPct}% hist.`);
      drivers.push(`${deal.type} ${typePct}%`);
    } else {
      drivers.push(`${deal.stage} baseline`);
    }
    if (hasRepeatClientSignal) {
      drivers.push('Prior MoM billing');
    } else {
      const bName = branchNameMap.get(deal.branchId);
      if (bName) drivers.push(`${bName} ${Math.round(branchRate * 100)}%`);
    }

    return {
      winProbability,
      tier,
      expectedValueLakhs: Number((deal.amount * (winProbability / 100)).toFixed(2)),
      empiricalWinRatePct: Math.round(empiricalRaw * 100),
      sourceWinRatePct: Math.round(srcRate * 100),
      typeWinRatePct: Math.round(typeRate * 100),
      segmentWinRatePct: Math.round(segRate * 100),
      branchWinRatePct: Math.round(branchRate * 100),
      hasRepeatClientSignal,
      driverSummary: drivers.join(' · '),
    };
  };

  return {
    closedCount,
    wonCount,
    lostCount,
    overallWinRatePct: Math.round(overallWinRate * 100),
    topLeadSource,
    scoreDeal,
  };
}
