import {
  parseB2bBookings,
  parseCsvRows,
} from '../b2b-audit.js';
import {
  canonicalHeader,
  type B2bFeedNormalizer,
  type B2bNormalizedResult,
} from './types.js';

const GENERIC_ALLOWED_HEADERS = new Set<string>([
  'booking_ref',
  'bookingref',
  'order_ref',
  'merchant',
  'platform',
  'vendor',
  'route_or_sku',
  'routeorsku',
  'route',
  'sku',
  'travel_or_order_date',
  'date',
  'dep_date',
  'region_bucket',
  'region',
  'currency',
  'booked_tier',
  'tier_flag',
  'tier',
  'booked_base_minor',
  'booked_base',
  'booked_fees_minor',
  'booked_fees',
  'booked_tax_minor',
  'booked_tax',
  'booked_total_minor',
  'booked_total',
  'baseline_source',
  'source',
  'baseline_total_minor',
  'baseline_total',
]);

function detectStrippedColumns(content: string, isJson: boolean): string[] {
  const stripped = new Set<string>();
  if (isJson) {
    try {
      const parsed = JSON.parse(content) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : typeof parsed === 'object' &&
            parsed !== null &&
            Array.isArray((parsed as { records?: unknown }).records)
          ? (parsed as { records: unknown[] }).records
          : [];
      for (const item of list) {
        if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
          for (const key of Object.keys(item)) {
            const canon = canonicalHeader(key);
            if (canon && !GENERIC_ALLOWED_HEADERS.has(canon)) {
              stripped.add(canon);
            }
          }
        }
      }
    } catch {
      return [];
    }
  } else {
    const header = parseCsvRows(content)[0] ?? [];
    for (const rawKey of header) {
      const canon = canonicalHeader(rawKey);
      if (canon && !GENERIC_ALLOWED_HEADERS.has(canon)) {
        stripped.add(canon);
      }
    }
  }
  return [...stripped].sort();
}

export const genericCsvJsonNormalizer: B2bFeedNormalizer = {
  format: 'generic_csv',

  canParse(content: string): boolean {
    return content.trim().length > 0;
  },

  normalize(content: string): B2bNormalizedResult {
    const trimmed = content.trim();
    const isJson = trimmed.startsWith('{') || trimmed.startsWith('[');
    const totalRows = isJson
      ? (() => {
          try {
            const parsed = JSON.parse(trimmed) as unknown;
            if (Array.isArray(parsed)) return parsed.length;
            if (
              typeof parsed === 'object' &&
              parsed !== null &&
              Array.isArray((parsed as { records?: unknown }).records)
            ) {
              return (parsed as { records: unknown[] }).records.length;
            }
            return 0;
          } catch {
            return 0;
          }
        })()
      : Math.max(0, parseCsvRows(trimmed).length - 1);

    const bookings = parseB2bBookings(trimmed, isJson ? 'json' : 'csv');
    const strippedPiiColumns = detectStrippedColumns(trimmed, isJson);

    return {
      bookings,
      strippedPiiColumns,
      skippedRows: Math.max(0, totalRows - bookings.length),
      sourceFormat: isJson ? 'generic_json' : 'generic_csv',
    };
  },
};
