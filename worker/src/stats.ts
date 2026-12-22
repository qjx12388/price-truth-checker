import type {
  BucketStats,
  MerchantId,
  ParityConfidence,
  PromoFlag,
  PublicIndexBrandSummary,
  TierFlag,
} from '@price-truth-checker/shared';

export const MIN_INDEX_SAMPLE_COUNT = 30;

export interface ActiveObservationRow {
  tier_flag: TierFlag;
  currency: string;
  all_in_price_minor: number;
  mandatory_fees_minor: number;
  observed_at: number;
  expires_at: number;
}

export interface IndexObservationRow {
  parity_key: string;
  merchant: MerchantId;
  currency: string;
  tier_flag: TierFlag;
  promo_flag: PromoFlag;
  base_price_minor: number;
  mandatory_fees_minor: number;
  all_in_price_minor: number;
}

function sortedMedian(sorted: readonly number[]): number {
  const len = sorted.length;
  if (len === 0) return 0;
  const mid = Math.floor(len / 2);
  if (len % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  return Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

/**
 * Nearest-rank p25 using integer arithmetic.
 */
function sortedPercentile(sorted: readonly number[], p: number): number {
  const len = sorted.length;
  if (len === 0) return 0;
  const rank = Math.max(0, Math.ceil((p / 100) * len) - 1);
  return sorted[Math.min(len - 1, rank)] ?? 0;
}

export function computeBucketStats(
  rows: readonly ActiveObservationRow[],
): BucketStats {
  const allIn = rows.map((r) => r.all_in_price_minor).sort((a, b) => a - b);
  const fees = rows.map((r) => r.mandatory_fees_minor).sort((a, b) => a - b);
  let oldest = Number.POSITIVE_INFINITY;
  let newest = 0;
  for (const r of rows) {
    if (r.observed_at < oldest) oldest = r.observed_at;
    if (r.observed_at > newest) newest = r.observed_at;
  }
  return {
    sample_count: rows.length,
    min_all_in_minor: allIn[0] ?? 0,
    p25_all_in_minor: sortedPercentile(allIn, 25),
    median_all_in_minor: sortedMedian(allIn),
    max_all_in_minor: allIn[allIn.length - 1] ?? 0,
    median_fees_minor: sortedMedian(fees),
    oldest_observed_at: Number.isFinite(oldest) ? oldest : 0,
    newest_observed_at: newest,
  };
}

export function isTenXOutlier(
  candidateAllInMinor: number,
  existingAllInValues: readonly number[],
): boolean {
  if (existingAllInValues.length < 5) return false;
  const sorted = [...existingAllInValues].sort((a, b) => a - b);
  const median = sortedMedian(sorted);
  if (median <= 0) return false;
  return candidateAllInMinor > median * 10 || candidateAllInMinor * 10 < median;
}

export function computeConfidence(totalSamples: number): ParityConfidence {
  if (totalSamples <= 0) return 'NONE';
  if (totalSamples === 1) return 'UNCONFIRMED';
  if (totalSamples < 5) return 'LOW';
  return 'VERIFIED';
}

export function computeMaxDeltaPct(
  tiers: Partial<Record<TierFlag, BucketStats>>,
): number {
  const medians = Object.values(tiers)
    .filter((t): t is BucketStats => t !== undefined && t.sample_count > 0)
    .map((t) => t.median_all_in_minor)
    .filter((v) => v > 0);
  if (medians.length < 2) return 0;
  const minMedian = Math.min(...medians);
  const maxMedian = Math.max(...medians);
  if (minMedian <= 0) return 0;
  return Math.round(((maxMedian - minMedian) * 1000) / minMedian) / 10;
}

export function bucketTimestampTo300s(unixSec: number): number {
  return Math.floor(unixSec / 300) * 300;
}

function roundPctFromRatio(numerator: number, denominator: number): number {
  if (denominator <= 0 || numerator === 0) return 0;
  const tenths = Math.round((numerator * 1000) / denominator);
  return tenths / 10;
}

/**
 * Aggregate brand-level anonymized index summaries strictly enforcing k-anonymity (n >= 30).
 * Buckets with fewer than MIN_INDEX_SAMPLE_COUNT observations are excluded completely.
 */
export function computePublicIndexSummaries(
  rows: readonly IndexObservationRow[],
  minK = MIN_INDEX_SAMPLE_COUNT,
): PublicIndexBrandSummary[] {
  const floor = Math.max(MIN_INDEX_SAMPLE_COUNT, minK);
  const grouped = new Map<string, IndexObservationRow[]>();
  for (const row of rows) {
    const key = `${row.merchant}|${row.currency}`;
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }

  const summaries: PublicIndexBrandSummary[] = [];
  for (const group of grouped.values()) {
    if (group.length < floor) continue;
    const first = group[0]!;

    const markupBps: number[] = [];
    const mandatoryFeeBps: number[] = [];
    let guestCount = 0;
    let memberCount = 0;
    let promoConditionalCount = 0;

    const byKey = new Map<
      string,
      { guest: number[]; member: number[] }
    >();

    for (const row of group) {
      if (row.base_price_minor > 0) {
        markupBps.push(
          Math.round(
            ((row.all_in_price_minor - row.base_price_minor) * 1000) /
              row.base_price_minor,
          ),
        );
        mandatoryFeeBps.push(
          Math.round((row.mandatory_fees_minor * 1000) / row.base_price_minor),
        );
      }
      if (row.promo_flag === 'promo_conditional') {
        promoConditionalCount += 1;
      }
      if (row.tier_flag === 'guest') {
        guestCount += 1;
        const entry = byKey.get(row.parity_key) ?? { guest: [], member: [] };
        entry.guest.push(row.all_in_price_minor);
        byKey.set(row.parity_key, entry);
      } else if (row.tier_flag === 'member_paid') {
        memberCount += 1;
        const entry = byKey.get(row.parity_key) ?? { guest: [], member: [] };
        entry.member.push(row.all_in_price_minor);
        byKey.set(row.parity_key, entry);
      }
    }

    let comparablePairs = 0;
    let memberHigherPairs = 0;
    for (const pair of byKey.values()) {
      if (pair.guest.length === 0 || pair.member.length === 0) continue;
      comparablePairs += 1;
      const guestMed = sortedMedian([...pair.guest].sort((a, b) => a - b));
      const memberMed = sortedMedian([...pair.member].sort((a, b) => a - b));
      if (memberMed > guestMed) {
        memberHigherPairs += 1;
      }
    }

    markupBps.sort((a, b) => a - b);
    mandatoryFeeBps.sort((a, b) => a - b);

    summaries.push({
      merchant: first.merchant,
      currency: first.currency,
      sample_count: group.length,
      guest_sample_count: guestCount,
      member_sample_count: memberCount,
      comparable_pairs_count: comparablePairs,
      median_markup_pct: sortedMedian(markupBps) / 10,
      median_mandatory_fee_pct: sortedMedian(mandatoryFeeBps) / 10,
      member_vs_guest_gap_rate_pct:
        comparablePairs > 0
          ? roundPctFromRatio(memberHigherPairs, comparablePairs)
          : null,
      promo_conditional_rate_pct: roundPctFromRatio(
        promoConditionalCount,
        group.length,
      ),
    });
  }

  return summaries.sort(
    (a, b) =>
      a.merchant.localeCompare(b.merchant) ||
      a.currency.localeCompare(b.currency),
  );
}

export const DAY_SECONDS = 86_400;
