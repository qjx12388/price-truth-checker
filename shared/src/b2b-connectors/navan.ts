import { parseCsvObjects, parseCsvRows, type B2bBookingInput } from '../b2b-audit.js';
import { normalizeRegionBucket } from '../canonicalizer.js';
import { parseMoneyToMinor } from '../money.js';
import {
  canonicalHeader,
  mapVendorToMerchant,
  projectAllowedColumns,
  synthesizeRouteOrSku,
  type B2bFeedNormalizer,
  type B2bNormalizedResult,
} from './types.js';

/**
 * Strict column allow-list for Navan (TripActions) Booking Export CSV.
 * All non-allow-listed columns (employee_name, email, phone, card_last4,
 * passport, frequent_flyer_id, department, etc.) are dropped and logged by name only.
 */
const NAVAN_ALLOWED_HEADERS = new Set<string>([
  'booking_id',
  'provider',
  'vendor',
  'route',
  'origin',
  'destination',
  'departure',
  'departure_date',
  'net_fare',
  'fees',
  'taxes',
  'total',
  'policy_benchmark',
  'currency',
  'cabin_class',
  'region_bucket',
  'region',
]);

function parseMinor(raw: string | undefined, currency: string): number {
  if (!raw || !raw.trim()) return 0;
  const parsed = parseMoneyToMinor(raw.trim(), currency);
  return parsed && parsed.amountMinor >= 0 ? parsed.amountMinor : 0;
}

export const navanCsvNormalizer: B2bFeedNormalizer = {
  format: 'navan_csv',

  canParse(content: string): boolean {
    const trimmed = content.trim();
    if (!trimmed || trimmed.startsWith('{') || trimmed.startsWith('[')) return false;
    const header = parseCsvRows(trimmed)[0]?.map(canonicalHeader) ?? [];
    return (
      header.includes('booking_id') &&
      header.includes('provider') &&
      (header.includes('net_fare') || header.includes('policy_benchmark'))
    );
  },

  normalize(content: string): B2bNormalizedResult {
    const rows = parseCsvObjects(content);
    const stripped = new Set<string>();
    const bookings: B2bBookingInput[] = [];
    let skippedRows = 0;

    for (const rawRow of rows) {
      const safe = projectAllowedColumns(rawRow, NAVAN_ALLOWED_HEADERS, stripped);
      const currency = (safe['currency'] || 'USD').trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) {
        skippedRows += 1;
        continue;
      }

      const totalMinor = parseMinor(safe['total'], currency);
      if (totalMinor <= 0) {
        skippedRows += 1;
        continue;
      }

      const date = (safe['departure'] || safe['departure_date'] || '').trim() || undefined;
      const routeOrSku = synthesizeRouteOrSku({
        route: safe['route'],
        origin: safe['origin'],
        destination: safe['destination'],
        date,
        cabin: safe['cabin_class'],
      });
      if (!routeOrSku) {
        skippedRows += 1;
        continue;
      }

      const feesMinor = parseMinor(safe['fees'], currency);
      const taxMinor = parseMinor(safe['taxes'], currency);
      const netFareMinor = parseMinor(safe['net_fare'], currency);
      const bookedBaseMinor =
        netFareMinor > 0
          ? netFareMinor
          : Math.max(0, totalMinor - feesMinor - taxMinor);

      const benchmarkRaw = safe['policy_benchmark'];
      const baselineTotalMinor = benchmarkRaw
        ? parseMinor(benchmarkRaw, currency)
        : undefined;
      const hasBenchmark = Boolean(baselineTotalMinor && baselineTotalMinor > 0);

      bookings.push({
        bookingRef: safe['booking_id']?.trim() || undefined,
        merchant: mapVendorToMerchant(safe['provider'] || safe['vendor'] || 'ctrip'),
        routeOrSku,
        date,
        regionBucket: normalizeRegionBucket(safe['region_bucket'] || safe['region']),
        currency,
        bookedTier: 'member_paid',
        bookedBaseMinor,
        bookedFeesMinor: feesMinor,
        bookedTaxMinor: taxMinor,
        bookedTotalMinor: totalMinor,
        baselineSource: hasBenchmark ? 'contract_benchmark' : 'direct_official',
        ...(hasBenchmark ? { baselineTotalMinor } : {}),
      });
    }

    return {
      bookings,
      strippedPiiColumns: [...stripped].sort(),
      skippedRows,
      sourceFormat: 'navan_csv',
    };
  },
};
