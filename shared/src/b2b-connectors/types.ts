import type { B2bBookingInput } from '../b2b-audit.js';
import type { ProofMerchantId } from '../types.js';
import { MERCHANT_IDS } from '../types.js';

export type B2bSourceFormat =
  | 'concur_csv'
  | 'navan_csv'
  | 'generic_csv'
  | 'generic_json';

export type B2bProvider = 'concur' | 'navan' | 'generic' | 'auto';

export interface B2bNormalizedResult {
  bookings: B2bBookingInput[];
  strippedPiiColumns: string[];
  skippedRows: number;
  sourceFormat: B2bSourceFormat;
}

export interface B2bFeedNormalizer {
  readonly format: B2bSourceFormat;
  canParse(content: string): boolean;
  normalize(content: string): B2bNormalizedResult;
}

const VALID_PROOF_MERCHANTS = new Set<string>([...MERCHANT_IDS, 'cainiao']);

/**
 * Normalize headers for deterministic allow-list matching.
 */
export function canonicalHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s/()-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Strict column allow-list filter: ONLY keys in `allowedCanonicalHeaders` are copied.
 * Every other column is dropped immediately and recorded in `strippedOut` (column name only, never values!).
 */
export function projectAllowedColumns(
  row: Record<string, string>,
  allowedCanonicalHeaders: ReadonlySet<string>,
  strippedOut: Set<string>,
): Record<string, string> {
  const safe: Record<string, string> = {};
  for (const [key, value] of Object.entries(row)) {
    const canon = canonicalHeader(key);
    if (!canon) continue;
    if (allowedCanonicalHeaders.has(canon)) {
      safe[canon] = value;
    } else {
      strippedOut.add(canon);
    }
  }
  return safe;
}

export function mapVendorToMerchant(raw: string): ProofMerchantId {
  const lower = raw.trim().toLowerCase();
  if (VALID_PROOF_MERCHANTS.has(lower)) return lower as ProofMerchantId;
  if (lower.includes('airbnb') || lower.includes('爱彼迎')) return 'airbnb';
  if (lower.includes('instacart')) return 'instacart';
  if (lower.includes('doordash')) return 'doordash';
  if (lower.includes('ticketmaster')) return 'ticketmaster';
  if (lower.includes('jd') || lower.includes('京东')) return 'jd';
  if (lower.includes('temu')) return 'temu';
  if (lower.includes('bestbuy') || lower.includes('best buy')) return 'bestbuy';
  if (lower.includes('cainiao') || lower.includes('菜鸟')) return 'cainiao';
  // Corporate airfare providers (airlines/OTAs) map to ctrip direct-fare audit bucket
  return 'ctrip';
}

export function synthesizeRouteOrSku(parts: {
  origin?: string;
  destination?: string;
  route?: string;
  date?: string;
  cabin?: string;
  sku?: string;
}): string {
  if (parts.sku && parts.sku.trim()) return parts.sku.trim().toUpperCase();
  const baseRoute = parts.route?.trim()
    ? parts.route.trim().toUpperCase().replace(/\s*(?:→|->|to)\s*/gi, '-')
    : parts.origin?.trim() && parts.destination?.trim()
      ? `${parts.origin.trim().toUpperCase()}-${parts.destination.trim().toUpperCase()}`
      : '';
  if (!baseRoute) return '';
  const segs = [baseRoute];
  if (parts.date?.trim()) segs.push(parts.date.trim());
  if (parts.cabin?.trim()) {
    segs.push(parts.cabin.trim().toUpperCase().replace(/\s+/g, '_'));
  }
  return segs.join(':');
}
