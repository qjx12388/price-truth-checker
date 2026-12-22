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
 * Strict column allow-list for SAP Concur Expense / Travel CSV exports.
 * Explicit PII columns (employee_name, employee_id, email, phone, card_last4,
 * passport, frequent_flyer_id, cost_center, passenger_name, etc.) are never read.
 */
const CONCUR_ALLOWED_HEADERS = new Set<string>([
  'record_locator',
  'vendor_name',
  'vendor',
  'origin',
  'destination',
  'route',
  'departure_date',
  'travel_date',
  'base_fare',
  'taxes_fees',
  'taxes',
  'fees',
  'total_paid',
  'total',
  'currency',
  'cabin_class',
  'cabin',
  'region_bucket',
  'region',
  'policy_benchmark',
  'direct_baseline',
]);

function parseMinor(raw: string | undefined, currency: string): number {
  if (!raw || !raw.trim()) return 0;
  const parsed = parseMoneyToMinor(raw.trim(), currency);
  return parsed && parsed.amountMinor >= 0 ? parsed.amountMinor : 0;
}

export const concurCsvNormalizer: B2bFeedNormalizer = {
  format: 'concur_csv',

  canParse(content: string): boolean {
    const trimmed = content.trim();
    if (!trimmed || trimmed.startsWith('{') || trimmed.startsWith('[')) return false;
    const header = parseCsvRows(trimmed)[0]?.map(canonicalHeader) ?? [];
    return (
      header.includes('record_locator') &&
      (header.includes('total_paid') || header.includes('base_fare')) &&
      (header.includes('vendor_name') ||
        (header.includes('origin') && header.includes('destination')))
    );
  },

  normalize(content: string): B2bNormalizedResult {
    const rows = parseCsvObjects(content);
    const stripped = new Set<string>();
    const bookings: B2bBookingInput[] = [];
    let skippedRows = 0;

    for (const rawRow of rows) {
      const safe = projectAllowedColumns(rawRow, CONCUR_ALLOWED_HEADERS, stripped);
      const currency = (safe['currency'] || 'USD').trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) {
        skippedRows += 1;
        continue;
      }

      const totalMinor = parseMinor(safe['total_paid'] || safe['total'], currency);
      if (totalMinor <= 0) {
        skippedRows += 1;
        continue;
      }

      const date = (safe['departure_date'] || safe['travel_date'] || '').trim() || undefined;
      const routeOrSku = synthesizeRouteOrSku({
        origin: safe['origin'],
        destination: safe['destination'],
        route: safe['route'],
        date,
        cabin: safe['cabin_class'] || safe['cabin'],
      });
      if (!routeOrSku) {
        skippedRows += 1;
        continue;
      }

      const feesMinor = parseMinor(safe['fees'], currency);
      const taxAndFeesMinor = parseMinor(safe['taxes_fees'], currency);
      const taxMinor = safe['taxes']
        ? parseMinor(safe['taxes'], currency)
        : taxAndFeesMinor;
      const explicitBase = parseMinor(safe['base_fare'], currency);
      const bookedBaseMinor =
        explicitBase > 0
          ? explicitBase
          : Math.max(0, totalMinor - feesMinor - taxMinor);

      const benchmarkRaw = safe['policy_benchmark'] || safe['direct_baseline'];
      const baselineTotalMinor = benchmarkRaw
        ? parseMinor(benchmarkRaw, currency)
        : undefined;

      bookings.push({
        bookingRef: safe['record_locator']?.trim() || undefined,
        merchant: mapVendorToMerchant(safe['vendor_name'] || safe['vendor'] || 'ctrip'),
        routeOrSku,
        date,
        regionBucket: normalizeRegionBucket(safe['region_bucket'] || safe['region']),
        currency,
        bookedTier: 'member_paid',
        bookedBaseMinor,
        bookedFeesMinor: feesMinor,
        bookedTaxMinor: taxMinor,
        bookedTotalMinor: totalMinor,
        baselineSource: benchmarkRaw ? 'contract_benchmark' : 'direct_official',
        ...(baselineTotalMinor && baselineTotalMinor > 0
          ? { baselineTotalMinor }
          : {}),
      });
    }

    return {
      bookings,
      strippedPiiColumns: [...stripped].sort(),
      skippedRows,
      sourceFormat: 'concur_csv',
    };
  },
};
