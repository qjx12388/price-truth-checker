import { normalizeRegionBucket } from './canonicalizer.js';
import {
  computeDeltaBps,
  computeRatioBps,
  formatPctFromBps,
  parseMoneyToMinor,
} from './money.js';
import { maskSkuIdentifier } from './proof-card.js';
import {
  MERCHANT_IDS,
  type MerchantId,
  type ProofMerchantId,
  type TierFlag,
} from './types.js';

export type B2bBaselineSource =
  | 'direct_official'
  | 'public_guest'
  | 'contract_benchmark';

export interface B2bBookingInput {
  bookingRef?: string;
  merchant: ProofMerchantId;
  routeOrSku: string;
  date?: string;
  regionBucket?: string;
  currency: string;
  bookedTier: TierFlag;
  bookedBaseMinor: number;
  bookedFeesMinor: number;
  bookedTaxMinor: number;
  bookedTotalMinor: number;
  baselineSource: B2bBaselineSource;
  baselineTotalMinor?: number;
}

export interface B2bBaselineInput {
  merchant?: ProofMerchantId;
  routeOrSku: string;
  date?: string;
  currency: string;
  baselineSource: B2bBaselineSource;
  baselineTotalMinor: number;
}

export interface B2bAuditRow {
  booking_ref_masked: string;
  merchant: ProofMerchantId;
  route_or_sku: string;
  date: string;
  region_bucket: string;
  currency: string;
  booked_tier: TierFlag;
  booked_base_minor: number;
  booked_fees_minor: number;
  booked_tax_minor: number;
  booked_total_minor: number;
  baseline_source: B2bBaselineSource;
  baseline_total_minor: number;
  delta_minor: number;
  delta_bps: number;
  delta_pct: string;
  overpaid: boolean;
}

export interface B2bMerchantSummary {
  merchant: ProofMerchantId;
  currency: string;
  record_count: number;
  overpaid_count: number;
  total_booked_minor: number;
  total_baseline_minor: number;
  net_leakage_minor: number;
  median_markup_bps: number;
  median_markup_pct: string;
  overpaid_rate_pct: string;
}

export interface B2bAuditReport {
  schema_version: 1;
  generated_at: string;
  record_count: number;
  skipped_unmatched_count: number;
  pii_fields_stripped: true;
  source_format?: string;
  stripped_pii_columns?: string[];
  totals_by_currency: Array<{
    currency: string;
    record_count: number;
    overpaid_count: number;
    total_booked_minor: number;
    total_baseline_minor: number;
    net_leakage_minor: number;
    overpaid_rate_pct: string;
  }>;
  summaries: B2bMerchantSummary[];
  rows: B2bAuditRow[];
}

const VALID_MERCHANTS = new Set<string>([...MERCHANT_IDS, 'cainiao']);
const VALID_TIERS = new Set<string>([
  'guest',
  'member_paid',
  'new_user',
  'direct_official',
]);
const VALID_BASELINE_SOURCES = new Set<string>([
  'direct_official',
  'public_guest',
  'contract_benchmark',
]);

export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? '';
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

export function parseCsvObjects(csvText: string): Array<Record<string, string>> {
  const matrix = parseCsvRows(csvText);
  const header = matrix[0];
  if (!header || header.length === 0) return [];
  const normalizedHeaders = header.map((h) => h.trim().toLowerCase());
  const out: Array<Record<string, string>> = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const cells = matrix[r];
    if (!cells) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < normalizedHeaders.length; c += 1) {
      const key = normalizedHeaders[c];
      if (!key) continue;
      obj[key] = cells[c] ?? '';
    }
    out.push(obj);
  }
  return out;
}

function parseRawAmountMinor(
  obj: Record<string, unknown>,
  minorKey: string,
  decimalKey: string,
  currency: string,
): number | undefined {
  const rawMinor = obj[minorKey];
  if (rawMinor !== undefined && rawMinor !== null && String(rawMinor).trim() !== '') {
    const parsed = Number(rawMinor);
    if (Number.isSafeInteger(parsed) && parsed >= 0) return parsed;
  }
  const rawDec = obj[decimalKey];
  if (rawDec !== undefined && rawDec !== null && String(rawDec).trim() !== '') {
    const money = parseMoneyToMinor(String(rawDec), currency);
    if (money && money.amountMinor >= 0) return money.amountMinor;
  }
  return undefined;
}

function pickString(obj: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  }
  return '';
}

function toProofMerchant(raw: string): ProofMerchantId {
  const lower = raw.trim().toLowerCase();
  if (VALID_MERCHANTS.has(lower)) return lower as ProofMerchantId;
  if (lower.includes('trip') || lower.includes('ctrip')) return 'ctrip';
  if (lower.includes('jd')) return 'jd';
  if (lower.includes('airbnb')) return 'airbnb';
  if (lower.includes('instacart')) return 'instacart';
  if (lower.includes('doordash')) return 'doordash';
  if (lower.includes('ticketmaster')) return 'ticketmaster';
  if (lower.includes('temu')) return 'temu';
  if (lower.includes('bestbuy') || lower.includes('best buy')) return 'bestbuy';
  if (lower.includes('cainiao') || lower.includes('菜鸟')) return 'cainiao';
  return 'ctrip' as MerchantId;
}

function normalizeBookingRecord(raw: Record<string, unknown>): B2bBookingInput | null {
  const currency = (pickString(raw, ['currency']) || 'USD').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return null;

  const merchantRaw = pickString(raw, ['merchant', 'platform', 'vendor']);
  const routeOrSku = pickString(raw, ['route_or_sku', 'routeorsku', 'route', 'sku']);
  if (!merchantRaw || !routeOrSku) return null;

  const bookedTotalMinor = parseRawAmountMinor(
    raw,
    'booked_total_minor',
    'booked_total',
    currency,
  );
  if (bookedTotalMinor === undefined || bookedTotalMinor <= 0) return null;

  const bookedFeesMinor =
    parseRawAmountMinor(raw, 'booked_fees_minor', 'booked_fees', currency) ?? 0;
  const bookedTaxMinor =
    parseRawAmountMinor(raw, 'booked_tax_minor', 'booked_tax', currency) ?? 0;
  const bookedBaseMinor =
    parseRawAmountMinor(raw, 'booked_base_minor', 'booked_base', currency) ??
    Math.max(0, bookedTotalMinor - bookedFeesMinor - bookedTaxMinor);

  const baselineTotalMinor = parseRawAmountMinor(
    raw,
    'baseline_total_minor',
    'baseline_total',
    currency,
  );

  const rawTier = pickString(raw, ['booked_tier', 'tier_flag', 'tier']).toLowerCase();
  const bookedTier: TierFlag = VALID_TIERS.has(rawTier)
    ? (rawTier as TierFlag)
    : 'member_paid';

  const rawSource = pickString(raw, ['baseline_source', 'source']).toLowerCase();
  const baselineSource: B2bBaselineSource = VALID_BASELINE_SOURCES.has(rawSource)
    ? (rawSource as B2bBaselineSource)
    : 'direct_official';

  // Intentionally ignores PII fields (email, employee_name, passenger_name, phone, card_last4, cookie)
  const bookingRef = pickString(raw, ['booking_ref', 'bookingref', 'order_ref']);
  const date = pickString(raw, ['travel_or_order_date', 'date', 'dep_date']);
  const regionBucket = normalizeRegionBucket(
    pickString(raw, ['region_bucket', 'region']),
  );

  return {
    bookingRef: bookingRef || undefined,
    merchant: toProofMerchant(merchantRaw),
    routeOrSku,
    date: date || undefined,
    regionBucket,
    currency,
    bookedTier,
    bookedBaseMinor,
    bookedFeesMinor,
    bookedTaxMinor,
    bookedTotalMinor,
    baselineSource,
    baselineTotalMinor,
  };
}

function normalizeBaselineRecord(raw: Record<string, unknown>): B2bBaselineInput | null {
  const currency = (pickString(raw, ['currency']) || 'USD').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return null;
  const routeOrSku = pickString(raw, ['route_or_sku', 'routeorsku', 'route', 'sku']);
  if (!routeOrSku) return null;
  const baselineTotalMinor = parseRawAmountMinor(
    raw,
    'baseline_total_minor',
    'baseline_total',
    currency,
  );
  if (baselineTotalMinor === undefined || baselineTotalMinor <= 0) return null;
  const merchantRaw = pickString(raw, ['merchant', 'platform', 'vendor']);
  const date = pickString(raw, ['travel_or_order_date', 'date', 'dep_date']);
  const rawSource = pickString(raw, ['baseline_source', 'source']).toLowerCase();
  const baselineSource: B2bBaselineSource = VALID_BASELINE_SOURCES.has(rawSource)
    ? (rawSource as B2bBaselineSource)
    : 'direct_official';

  return {
    merchant: merchantRaw ? toProofMerchant(merchantRaw) : undefined,
    routeOrSku,
    date: date || undefined,
    currency,
    baselineSource,
    baselineTotalMinor,
  };
}

function parseInputObjects(
  content: string,
  format: 'auto' | 'csv' | 'json' = 'auto',
): Array<Record<string, unknown>> {
  const trimmed = content.trim();
  if (!trimmed) return [];
  const resolved =
    format === 'auto'
      ? trimmed.startsWith('{') || trimmed.startsWith('[')
        ? 'json'
        : 'csv'
      : format;
  if (resolved === 'json') {
    const parsed = JSON.parse(trimmed) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' &&
          parsed !== null &&
          Array.isArray((parsed as { records?: unknown }).records)
        ? (parsed as { records: unknown[] }).records
        : [];
    return list.filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null && !Array.isArray(item),
    );
  }
  return parseCsvObjects(trimmed);
}

export function parseB2bBookings(
  content: string,
  format: 'auto' | 'csv' | 'json' = 'auto',
): B2bBookingInput[] {
  return parseInputObjects(content, format)
    .map(normalizeBookingRecord)
    .filter((item): item is B2bBookingInput => item !== null);
}

export function parseB2bBaselines(
  content: string,
  format: 'auto' | 'csv' | 'json' = 'auto',
): B2bBaselineInput[] {
  return parseInputObjects(content, format)
    .map(normalizeBaselineRecord)
    .filter((item): item is B2bBaselineInput => item !== null);
}

function sortedMedian(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

function makeBaselineKey(
  routeOrSku: string,
  currency: string,
  date?: string,
): string {
  const normRoute = routeOrSku.trim().toUpperCase();
  const normCur = currency.trim().toUpperCase();
  const normDate = date ? date.trim() : '*';
  return `${normRoute}|${normCur}|${normDate}`;
}

export function runB2bAudit(
  bookings: readonly B2bBookingInput[],
  baselines: readonly B2bBaselineInput[] = [],
  generatedAt = new Date().toISOString(),
): B2bAuditReport {
  const baselineIndex = new Map<string, B2bBaselineInput>();
  for (const base of baselines) {
    baselineIndex.set(makeBaselineKey(base.routeOrSku, base.currency, base.date), base);
    if (!baselineIndex.has(makeBaselineKey(base.routeOrSku, base.currency))) {
      baselineIndex.set(makeBaselineKey(base.routeOrSku, base.currency), base);
    }
  }

  const rows: B2bAuditRow[] = [];
  let skippedUnmatched = 0;

  for (const booking of bookings) {
    let baselineMinor = booking.baselineTotalMinor;
    let baselineSource = booking.baselineSource;
    if (baselineMinor === undefined) {
      const exact = baselineIndex.get(
        makeBaselineKey(booking.routeOrSku, booking.currency, booking.date),
      );
      const fallback = baselineIndex.get(
        makeBaselineKey(booking.routeOrSku, booking.currency),
      );
      const matched = exact ?? fallback;
      if (!matched) {
        skippedUnmatched += 1;
        continue;
      }
      baselineMinor = matched.baselineTotalMinor;
      baselineSource = matched.baselineSource;
    }

    const deltaMinor = booking.bookedTotalMinor - baselineMinor;
    const deltaBps = computeDeltaBps(baselineMinor, booking.bookedTotalMinor);
    rows.push({
      booking_ref_masked: booking.bookingRef
        ? maskSkuIdentifier(booking.bookingRef)
        : '****',
      merchant: booking.merchant,
      route_or_sku: booking.routeOrSku,
      date: booking.date ?? '—',
      region_bucket: normalizeRegionBucket(booking.regionBucket),
      currency: booking.currency,
      booked_tier: booking.bookedTier,
      booked_base_minor: booking.bookedBaseMinor,
      booked_fees_minor: booking.bookedFeesMinor,
      booked_tax_minor: booking.bookedTaxMinor,
      booked_total_minor: booking.bookedTotalMinor,
      baseline_source: baselineSource,
      baseline_total_minor: baselineMinor,
      delta_minor: deltaMinor,
      delta_bps: deltaBps,
      delta_pct: formatPctFromBps(deltaBps, true),
      overpaid: deltaMinor > 0,
    });
  }

  const byMerchant = new Map<string, B2bAuditRow[]>();
  const byCurrency = new Map<string, B2bAuditRow[]>();
  for (const row of rows) {
    const mKey = `${row.merchant}|${row.currency}`;
    const mList = byMerchant.get(mKey) ?? [];
    mList.push(row);
    byMerchant.set(mKey, mList);

    const cList = byCurrency.get(row.currency) ?? [];
    cList.push(row);
    byCurrency.set(row.currency, cList);
  }

  const summaries: B2bMerchantSummary[] = [...byMerchant.values()]
    .map((group) => {
      const first = group[0]!;
      const totalBooked = group.reduce((s, r) => s + r.booked_total_minor, 0);
      const totalBaseline = group.reduce((s, r) => s + r.baseline_total_minor, 0);
      const overpaidCount = group.filter((r) => r.overpaid).length;
      const medianBps = sortedMedian(group.map((r) => r.delta_bps));
      return {
        merchant: first.merchant,
        currency: first.currency,
        record_count: group.length,
        overpaid_count: overpaidCount,
        total_booked_minor: totalBooked,
        total_baseline_minor: totalBaseline,
        net_leakage_minor: totalBooked - totalBaseline,
        median_markup_bps: medianBps,
        median_markup_pct: formatPctFromBps(medianBps, true),
        overpaid_rate_pct: formatPctFromBps(
          computeRatioBps(overpaidCount, group.length),
        ),
      };
    })
    .sort(
      (a, b) =>
        a.merchant.localeCompare(b.merchant) ||
        a.currency.localeCompare(b.currency),
    );

  const totalsByCurrency = [...byCurrency.entries()]
    .map(([currency, group]) => {
      const totalBooked = group.reduce((s, r) => s + r.booked_total_minor, 0);
      const totalBaseline = group.reduce((s, r) => s + r.baseline_total_minor, 0);
      const overpaidCount = group.filter((r) => r.overpaid).length;
      return {
        currency,
        record_count: group.length,
        overpaid_count: overpaidCount,
        total_booked_minor: totalBooked,
        total_baseline_minor: totalBaseline,
        net_leakage_minor: totalBooked - totalBaseline,
        overpaid_rate_pct: formatPctFromBps(
          computeRatioBps(overpaidCount, group.length),
        ),
      };
    })
    .sort((a, b) => a.currency.localeCompare(b.currency));

  return {
    schema_version: 1,
    generated_at: generatedAt,
    record_count: rows.length,
    skipped_unmatched_count: skippedUnmatched,
    pii_fields_stripped: true,
    totals_by_currency: totalsByCurrency,
    summaries,
    rows,
  };
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function exportB2bAuditCsv(report: B2bAuditReport): string {
  const headers = [
    'booking_ref_masked',
    'merchant',
    'route_or_sku',
    'date',
    'region_bucket',
    'currency',
    'booked_tier',
    'booked_base_minor',
    'booked_fees_minor',
    'booked_tax_minor',
    'booked_total_minor',
    'baseline_source',
    'baseline_total_minor',
    'delta_minor',
    'delta_bps',
    'delta_pct',
    'overpaid',
  ];
  const lines = [headers.join(',')];
  for (const row of report.rows) {
    lines.push(
      [
        row.booking_ref_masked,
        row.merchant,
        row.route_or_sku,
        row.date,
        row.region_bucket,
        row.currency,
        row.booked_tier,
        row.booked_base_minor,
        row.booked_fees_minor,
        row.booked_tax_minor,
        row.booked_total_minor,
        row.baseline_source,
        row.baseline_total_minor,
        row.delta_minor,
        row.delta_bps,
        row.delta_pct,
        row.overpaid,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n') + '\n';
}
