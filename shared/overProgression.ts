import type { DeliveryRecord } from './types.js';

export interface OverBucket {
  over: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: number;
  fours: number;
  sixes: number;
  isPartial: boolean;
}

export interface PhaseSummary {
  label: string;
  runs: number;
  wickets: number;
}

export interface OverProgressionAnalytics {
  overs: OverBucket[];
  yMax: number;
  yTicks: number[];
  totalRuns: number;
  totalWickets: number;
  phases: PhaseSummary[];
}

export function computeDynamicYAxis(maxRunsInOver: number): { yMax: number; yTicks: number[] } {
  const rawMax = Math.max(6, maxRunsInOver);
  const step = rawMax <= 12 ? 2 : rawMax <= 24 ? 4 : rawMax <= 35 ? 5 : 6;
  const yMax = Math.ceil(rawMax / step) * step;
  const yTicks: number[] = [];
  for (let v = 0; v <= yMax; v += step) {
    yTicks.push(v);
  }
  return { yMax, yTicks };
}

export function computeOverProgression(
  deliveries: DeliveryRecord[],
  inningsNumber: 1 | 2
): OverProgressionAnalytics | null {
  const innDeliveries = deliveries.filter((d) => d.inningsNumber === inningsNumber);
  if (innDeliveries.length === 0) return null;

  const byOver = new Map<number, Omit<OverBucket, 'over' | 'isPartial'>>();
  let ppRuns = 0;
  let ppWkts = 0;
  let midRuns = 0;
  let midWkts = 0;
  let deathRuns = 0;
  let deathWkts = 0;
  let totalRuns = 0;
  let totalWickets = 0;

  for (const d of innDeliveries) {
    const ovNum = d.over + 1;
    const ballRuns = d.runsBatter + d.runsExtras;
    totalRuns += ballRuns;
    if (d.isWicket) totalWickets += 1;

    const prev = byOver.get(ovNum) || {
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      extras: 0,
      fours: 0,
      sixes: 0,
    };
    prev.runs += ballRuns;
    if (d.isWicket) prev.wickets += 1;
    if (d.isLegal) prev.legalBalls += 1;
    prev.extras += d.runsExtras;
    if (d.isFour) prev.fours += 1;
    if (d.isSix) prev.sixes += 1;
    byOver.set(ovNum, prev);

    if (ovNum <= 6) {
      ppRuns += ballRuns;
      if (d.isWicket) ppWkts += 1;
    } else if (ovNum <= 15) {
      midRuns += ballRuns;
      if (d.isWicket) midWkts += 1;
    } else {
      deathRuns += ballRuns;
      if (d.isWicket) deathWkts += 1;
    }
  }

  const overs: OverBucket[] = Array.from(byOver.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([over, stats]) => ({
      over,
      ...stats,
      isPartial: stats.legalBalls < 6,
    }));

  const highestOver = Math.max(0, ...overs.map((o) => o.runs));
  const { yMax, yTicks } = computeDynamicYAxis(highestOver);

  return {
    overs,
    yMax,
    yTicks,
    totalRuns,
    totalWickets,
    phases: [
      { label: 'Powerplay (1-6)', runs: ppRuns, wickets: ppWkts },
      { label: 'Middle (7-15)', runs: midRuns, wickets: midWkts },
      { label: 'Death (16-20)', runs: deathRuns, wickets: deathWkts },
    ],
  };
}
