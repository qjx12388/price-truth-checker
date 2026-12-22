import type { MerchantId, PublicIndexBrandSummary } from './types.js';

export type SampleTier = '30-99' | '100-499' | '500+';

export const MIN_ANTI_DIFF_SAMPLE_COUNT = 30;
export const INDEX_NEUTRAL_FRAMING =
  'Observed price difference — verify dates, coupons, and terms';

export interface AntiDifferencingIndexRow {
  merchant: MerchantId;
  currency: string;
  sample_tier: SampleTier;
  median_markup_pct: number;
  median_mandatory_fee_pct: number;
  member_vs_guest_gap_rate_pct: number | null;
  promo_conditional_rate_pct: number;
}

export interface AntiDifferencingIndexSnapshot {
  schema_version: 2;
  min_k_anonymity: 30;
  generated_at: string;
  week_label: string;
  framing: string;
  rows: AntiDifferencingIndexRow[];
}

export const WEEKLY_INDEX_CSV_HEADER = [
  'week_label',
  'generated_at',
  'merchant',
  'currency',
  'sample_tier',
  'median_markup_pct',
  'median_mandatory_fee_pct',
  'member_vs_guest_gap_rate_pct',
  'promo_conditional_rate_pct',
].join(',');

/**
 * Bucket an exact observation count into an anti-differencing sample tier.
 * Strictly drops/rejects any bucket with fewer than 30 observations.
 */
export function toSampleTier(sampleCount: number): SampleTier | null {
  if (!Number.isFinite(sampleCount) || sampleCount < MIN_ANTI_DIFF_SAMPLE_COUNT) {
    return null;
  }
  if (sampleCount < 100) return '30-99';
  if (sampleCount < 500) return '100-499';
  return '500+';
}

/**
 * Round percentages to 0.1% precision and normalize -0 to 0.
 */
export function roundIndexPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Derive ISO-8601 week label (YYYY-Www) in UTC for anti-differencing weekly snapshots.
 */
export function formatIsoWeekLabel(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  const date = Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
  const utc = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Build a public anti-differencing snapshot from k-anonymized brand summaries.
 * Strictly excludes n < 30, rounds percentages to 0.1%, replaces exact counts
 * with sample tiers, and omits all raw rows, exact counts, and parity_keys.
 */
export function buildAntiDifferencingIndexSnapshot(
  summaries: readonly PublicIndexBrandSummary[],
  generatedAtIso: string,
): AntiDifferencingIndexSnapshot {
  const rows: AntiDifferencingIndexRow[] = [];

  for (const summary of summaries) {
    const tier = toSampleTier(summary.sample_count);
    if (tier === null) continue;
    rows.push({
      merchant: summary.merchant,
      currency: summary.currency.toUpperCase(),
      sample_tier: tier,
      median_markup_pct: roundIndexPct(summary.median_markup_pct),
      median_mandatory_fee_pct: roundIndexPct(summary.median_mandatory_fee_pct),
      member_vs_guest_gap_rate_pct:
        summary.member_vs_guest_gap_rate_pct === null
          ? null
          : roundIndexPct(summary.member_vs_guest_gap_rate_pct),
      promo_conditional_rate_pct: roundIndexPct(summary.promo_conditional_rate_pct),
    });
  }

  rows.sort(
    (a, b) =>
      a.merchant.localeCompare(b.merchant) ||
      a.currency.localeCompare(b.currency),
  );

  return {
    schema_version: 2,
    min_k_anonymity: 30,
    generated_at: generatedAtIso,
    week_label: formatIsoWeekLabel(generatedAtIso),
    framing: INDEX_NEUTRAL_FRAMING,
    rows,
  };
}

function escapeCsvCell(value: string): string {
  // Neutralize spreadsheet formula triggers on untrusted-looking strings
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

/**
 * Format an anti-differencing weekly snapshot as RFC 4180 CSV.
 * Contains zero raw observation rows, zero exact counts, and zero parity_keys.
 */
export function formatWeeklyIndexCsv(
  snapshot: AntiDifferencingIndexSnapshot,
): string {
  const lines: string[] = [WEEKLY_INDEX_CSV_HEADER];

  for (const row of snapshot.rows) {
    const tier = row.sample_tier;
    if (tier !== '30-99' && tier !== '100-499' && tier !== '500+') continue;
    const gapCell =
      row.member_vs_guest_gap_rate_pct === null
        ? ''
        : roundIndexPct(row.member_vs_guest_gap_rate_pct).toFixed(1);
    lines.push(
      [
        escapeCsvCell(snapshot.week_label),
        escapeCsvCell(snapshot.generated_at),
        escapeCsvCell(row.merchant),
        escapeCsvCell(row.currency),
        escapeCsvCell(tier),
        roundIndexPct(row.median_markup_pct).toFixed(1),
        roundIndexPct(row.median_mandatory_fee_pct).toFixed(1),
        gapCell,
        roundIndexPct(row.promo_conditional_rate_pct).toFixed(1),
      ].join(','),
    );
  }

  return `${lines.join('\n')}\n`;
}
