import type { DailySalesEntry } from '../types/sales';
import { fmtInrToLakhs } from './formatters';

export type VelocityWindow = '7d' | '14d' | '30d' | 'all';

export interface SalesVelocityPoint {
  date: string;
  shortDate: string;
  fullDate: string;
  dailyNetNewInr: number | null;
  dailyNetNewLakhs: number | null;
  trailingAvg7dInr: number | null;
  trailingAvg7dLakhs: number | null;
  entryCount: number;
  branchCount: number;
  hasSubmissions: boolean;
}

export interface SalesVelocitySummary {
  points: SalesVelocityPoint[];
  latestDate: string | null;
  firstDate: string | null;
  latestDailyInr: number;
  latestDailyLakhs: number;
  latestTrailing7dInr: number;
  latestTrailing7dLakhs: number;
  prevTrailing7dLakhs: number | null;
  velocityDeltaPct: number | null;
  windowTotalInr: number;
  windowTotalLakhs: number;
  totalSubmissions: number;
  activeDaysCount: number;
  peakDay: { date: string; shortDate: string; lakhs: number } | null;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseIsoUtc(dateStr: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return d;
}

function toIsoUtc(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addUtcDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86400000);
}

function formatShortDate(d: Date): string {
  return `${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}`;
}

function formatFullDate(d: Date): string {
  return `${WEEKDAY_SHORT[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function computeWeeklySalesVelocity(
  entries: DailySalesEntry[],
  options?: {
    window?: VelocityWindow;
    approvedOnly?: boolean;
  }
): SalesVelocitySummary {
  const windowMode = options?.window ?? '7d';
  const approvedOnly = options?.approvedOnly ?? false;

  const filtered = entries.filter((e) => {
    if (approvedOnly && e.status !== 'Approved') return false;
    return parseIsoUtc(e.date) !== null;
  });

  if (filtered.length === 0) {
    return {
      points: [],
      latestDate: null,
      firstDate: null,
      latestDailyInr: 0,
      latestDailyLakhs: 0,
      latestTrailing7dInr: 0,
      latestTrailing7dLakhs: 0,
      prevTrailing7dLakhs: null,
      velocityDeltaPct: null,
      windowTotalInr: 0,
      windowTotalLakhs: 0,
      totalSubmissions: 0,
      activeDaysCount: 0,
      peakDay: null,
    };
  }

  const byDate = new Map<
    string,
    { netNewInr: number; entryCount: number; branchIds: Set<string> }
  >();

  let minIso = '';
  let maxIso = '';

  for (const e of filtered) {
    const iso = e.date.trim();
    if (!minIso || iso < minIso) minIso = iso;
    if (!maxIso || iso > maxIso) maxIso = iso;

    const bucket = byDate.get(iso) ?? {
      netNewInr: 0,
      entryCount: 0,
      branchIds: new Set<string>(),
    };
    bucket.netNewInr += Math.max(0, e.newClientRevenue || 0);
    bucket.entryCount += 1;
    bucket.branchIds.add(e.branchId);
    byDate.set(iso, bucket);
  }

  const firstDateObj = parseIsoUtc(minIso)!;
  const lastDateObj = parseIsoUtc(maxIso)!;

  const windowSpanDays =
    windowMode === '7d' ? 7 : windowMode === '14d' ? 14 : windowMode === '30d' ? 30 : null;

  const windowStartObj =
    windowSpanDays !== null
      ? addUtcDays(lastDateObj, -(windowSpanDays - 1))
      : firstDateObj;

  // Build continuous calendar sequence from the earlier of firstDateObj and windowStartObj
  const calcStartObj =
    firstDateObj.getTime() < windowStartObj.getTime() ? firstDateObj : windowStartObj;

  const allPoints: SalesVelocityPoint[] = [];
  const dailyValuesSinceFirst: number[] = [];

  for (
    let cursor = new Date(calcStartObj.getTime());
    cursor.getTime() <= lastDateObj.getTime();
    cursor = addUtcDays(cursor, 1)
  ) {
    const iso = toIsoUtc(cursor);
    const isBeforeTracking = cursor.getTime() < firstDateObj.getTime();
    const bucket = byDate.get(iso);

    if (isBeforeTracking) {
      allPoints.push({
        date: iso,
        shortDate: formatShortDate(cursor),
        fullDate: formatFullDate(cursor),
        dailyNetNewInr: null,
        dailyNetNewLakhs: null,
        trailingAvg7dInr: null,
        trailingAvg7dLakhs: null,
        entryCount: 0,
        branchCount: 0,
        hasSubmissions: false,
      });
      continue;
    }

    const netNewInr = bucket?.netNewInr ?? 0;
    const netNewLakhs = fmtInrToLakhs(netNewInr);
    dailyValuesSinceFirst.push(netNewInr);

    const trailingSlice = dailyValuesSinceFirst.slice(-7);
    const trailingAvgInr =
      trailingSlice.reduce((s, v) => s + v, 0) / trailingSlice.length;
    const trailingAvgLakhs = fmtInrToLakhs(trailingAvgInr);

    allPoints.push({
      date: iso,
      shortDate: formatShortDate(cursor),
      fullDate: formatFullDate(cursor),
      dailyNetNewInr: Math.round(netNewInr),
      dailyNetNewLakhs: Number(netNewLakhs.toFixed(2)),
      trailingAvg7dInr: Math.round(trailingAvgInr),
      trailingAvg7dLakhs: Number(trailingAvgLakhs.toFixed(2)),
      entryCount: bucket?.entryCount ?? 0,
      branchCount: bucket?.branchIds.size ?? 0,
      hasSubmissions: Boolean(bucket && bucket.entryCount > 0),
    });
  }

  const windowStartIso = toIsoUtc(windowStartObj);
  const visiblePoints = allPoints.filter((p) => p.date >= windowStartIso);

  const trackedVisible = visiblePoints.filter((p) => p.dailyNetNewInr !== null);
  const latestPoint = trackedVisible[trackedVisible.length - 1];
  const prevTrailingPoint =
    trackedVisible.length > 7
      ? trackedVisible[trackedVisible.length - 8]
      : trackedVisible.length > 1
      ? trackedVisible[0]
      : null;

  const latestDailyInr = latestPoint?.dailyNetNewInr ?? 0;
  const latestDailyLakhs = latestPoint?.dailyNetNewLakhs ?? 0;
  const latestTrailing7dInr = latestPoint?.trailingAvg7dInr ?? 0;
  const latestTrailing7dLakhs = latestPoint?.trailingAvg7dLakhs ?? 0;
  const prevTrailing7dLakhs = prevTrailingPoint?.trailingAvg7dLakhs ?? null;

  const velocityDeltaPct =
    latestTrailing7dLakhs > 0
      ? ((latestDailyLakhs - latestTrailing7dLakhs) / latestTrailing7dLakhs) * 100
      : null;

  const windowTotalInr = trackedVisible.reduce((s, p) => s + (p.dailyNetNewInr ?? 0), 0);
  const windowTotalLakhs = fmtInrToLakhs(windowTotalInr);
  const totalSubmissions = trackedVisible.reduce((s, p) => s + p.entryCount, 0);
  const activeDaysCount = trackedVisible.filter((p) => p.hasSubmissions).length;

  let peakDay: SalesVelocitySummary['peakDay'] = null;
  for (const p of trackedVisible) {
    if (
      p.dailyNetNewLakhs !== null &&
      p.hasSubmissions &&
      (!peakDay || p.dailyNetNewLakhs > peakDay.lakhs)
    ) {
      peakDay = {
        date: p.date,
        shortDate: p.shortDate,
        lakhs: p.dailyNetNewLakhs,
      };
    }
  }

  return {
    points: visiblePoints,
    latestDate: latestPoint?.date ?? null,
    firstDate: minIso || null,
    latestDailyInr,
    latestDailyLakhs,
    latestTrailing7dInr,
    latestTrailing7dLakhs,
    prevTrailing7dLakhs,
    velocityDeltaPct,
    windowTotalInr,
    windowTotalLakhs,
    totalSubmissions,
    activeDaysCount,
    peakDay,
  };
}
