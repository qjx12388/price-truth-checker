import { computeFeeBreakdown } from './money.js';
import type {
  MerchantId,
  ObservationPayload,
  PriceObservation,
} from './types.js';

const TRACKING_PARAM_PREFIXES = ['utm_', 'mc_', 'ga_', '_ga', 'hsa_'];

const TRACKING_PARAM_EXACT = new Set([
  'ref',
  'refer',
  'referrer',
  'referer',
  'cu',
  'aff_id',
  'affid',
  'affiliate',
  'affiliate_id',
  'union_id',
  'unionid',
  'tag',
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'clickid',
  'irclickid',
  'spm',
  'from',
  'source',
  'scid',
  'partner',
  '_encoding',
  'psc',
  'ad_id',
  'campaign_id',
  'cps',
  'sid',
  'cid',
  'c_id',
  'subid',
  'share_id',
  'shareid',
  'wt.mc_id',
  'icid',
  'mkt_tok',
]);

export function isTrackingParam(name: string): boolean {
  const lower = name.toLowerCase();
  if (TRACKING_PARAM_EXACT.has(lower)) return true;
  return TRACKING_PARAM_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/**
 * Return a clean canonical URL string with tracking/affiliate query params stripped.
 */
export function stripTrackingParams(
  url: URL,
  allowedParams?: readonly string[],
): string {
  const clean = new URL(url.toString());
  clean.hash = '';
  const allowSet = allowedParams
    ? new Set(allowedParams.map((p) => p.toLowerCase()))
    : null;

  const kept: Array<[string, string]> = [];
  for (const [k, v] of clean.searchParams.entries()) {
    const lower = k.toLowerCase();
    if (isTrackingParam(lower)) continue;
    if (allowSet && !allowSet.has(lower)) continue;
    kept.push([k, v]);
  }
  kept.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  clean.search = '';
  for (const [k, v] of kept) {
    clean.searchParams.append(k, v);
  }
  return clean.toString();
}

function bytesToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += (bytes[i] ?? 0).toString(16).padStart(2, '0');
  }
  return out;
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(digest);
}

export function normalizeSkuOrRouteRaw(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizeRegionBucket(raw?: string | null): string {
  if (!raw) return 'GLOBAL';
  const upper = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  // Reject potential street numbers or ZIP+4 patterns
  if (/^\d{5}-\d{4}$/.test(upper) || /^\d{5,}$/.test(upper)) {
    return 'GLOBAL';
  }
  if (/^[A-Z0-9]{2}(?:-[A-Z0-9]{1,6}){0,2}$/.test(upper)) {
    return upper;
  }
  return 'GLOBAL';
}

export function normalizeVariantFlags(
  flags: Record<string, string | number | boolean>,
): string {
  return Object.keys(flags)
    .sort()
    .map((key) => {
      const value = flags[key];
      const normalized =
        typeof value === 'boolean' ? (value ? '1' : '0') : String(value).toLowerCase();
      return `${key.toLowerCase()}=${normalized}`;
    })
    .join(';');
}

export interface ParityKeyInput {
  merchant: MerchantId;
  skuOrRouteRaw: string;
  regionBucket?: string | null;
  currency: string;
  variantFlags: Record<string, string | number | boolean> | string;
}

export interface ParityKeyResult {
  parityKey: string;
  skuOrRouteHash: string;
  regionBucket: string;
  currency: string;
  variantFlags: string;
}

export async function computeParityKey(
  input: ParityKeyInput,
): Promise<ParityKeyResult | null> {
  const normalizedRaw = normalizeSkuOrRouteRaw(input.skuOrRouteRaw);
  if (!normalizedRaw) return null;

  const skuOrRouteHash = (await sha256Hex(normalizedRaw)).slice(0, 16);
  const regionBucket = normalizeRegionBucket(input.regionBucket);
  const currency = input.currency.trim().toUpperCase();
  const variantFlags =
    typeof input.variantFlags === 'string'
      ? input.variantFlags
      : normalizeVariantFlags(input.variantFlags);

  const canonical = `v1|${input.merchant}|${skuOrRouteHash}|${regionBucket}|${currency}|${variantFlags}`;
  const parityKey = (await sha256Hex(canonical)).slice(0, 32);

  return {
    parityKey,
    skuOrRouteHash,
    regionBucket,
    currency,
    variantFlags,
  };
}

export function deriveVariantFlags(obs: PriceObservation): string {
  return normalizeVariantFlags({
    flash_sale: obs.promoFlag === 'flash_sale',
    resale: obs.promoFlag === 'resale',
    tax_incl: obs.meta?.nativeTotalBeforeTaxes ? 0 : 1,
    bundled: obs.promoFlag === 'bundled_addon',
    promo_cond: obs.promoFlag === 'promo_conditional',
  });
}

/**
 * Build strictly the 12-field allow-listed ObservationPayload for POST /v1/observations.
 * Returns null if the observation lacks a canonical identifier or valid positive totals.
 */
export async function buildObservationPayload(
  obs: PriceObservation,
  regionOverride?: string | null,
): Promise<{ payload: ObservationPayload; parityKey: string } | null> {
  if (!obs.skuOrRouteRaw.trim()) return null;
  if (obs.basePrice.amountMinor <= 0 || obs.allInPrice.amountMinor <= 0) {
    return null;
  }
  if (obs.meta?.missingFeeDetails) return null;

  const keyResult = await computeParityKey({
    merchant: obs.merchant,
    skuOrRouteRaw: obs.skuOrRouteRaw,
    regionBucket: regionOverride ?? obs.regionHint ?? 'GLOBAL',
    currency: obs.allInPrice.currency,
    variantFlags: deriveVariantFlags(obs),
  });
  if (!keyResult) return null;

  const breakdown = computeFeeBreakdown(
    obs.basePrice.amountMinor,
    obs.allInPrice.amountMinor,
    obs.fees,
  );

  // Exclude optional tips and optional unbundled add-ons from mandatory all-in reconciliation
  const reconciledAllIn =
    obs.basePrice.amountMinor +
    breakdown.mandatoryFeesMinor +
    breakdown.taxMinor -
    breakdown.discountMinor;
  if (reconciledAllIn <= 0) return null;

  const payload: ObservationPayload = {
    parity_key: keyResult.parityKey,
    merchant: obs.merchant,
    region_bucket: keyResult.regionBucket,
    currency: keyResult.currency,
    tier_flag: obs.tierFlag,
    promo_flag: obs.promoFlag,
    base_price_minor: obs.basePrice.amountMinor,
    mandatory_fees_minor: breakdown.mandatoryFeesMinor,
    tax_minor: breakdown.taxMinor,
    discount_minor: breakdown.discountMinor,
    all_in_price_minor: reconciledAllIn,
    adapter_version: obs.adapterVersion,
  };

  return { payload, parityKey: keyResult.parityKey };
}
