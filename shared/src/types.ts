export type MerchantId =
  | 'airbnb'
  | 'instacart'
  | 'doordash'
  | 'ticketmaster'
  | 'jd'
  | 'ctrip'
  | 'temu'
  | 'bestbuy';

export type ProofMerchantId = MerchantId | 'cainiao';

export type AdapterStatus = 'OK' | 'PARTIAL' | 'DEGRADED' | 'DISABLED';

export type TierFlag = 'guest' | 'member_paid' | 'new_user' | 'direct_official';

export type PromoFlag =
  | 'none'
  | 'flash_sale'
  | 'resale'
  | 'bundled_addon'
  | 'coupon_applied'
  | 'promo_conditional';

export type FeeCode =
  | 'cleaning'
  | 'service'
  | 'delivery'
  | 'regulatory'
  | 'facility'
  | 'order_processing'
  | 'addon_bundle'
  | 'tax'
  | 'tip'
  | 'discount'
  | 'other';

export interface MoneyMinor {
  currency: string; // ISO-4217 uppercase
  amountMinor: number; // exact integer cents / fen
}

export interface FeeLineItem {
  code: FeeCode;
  labelKey: string; // i18n message key
  amountMinor: number; // negative for discounts
  mandatory: boolean; // false for optional tip / unbundled add-ons
}

export interface PromoPromise {
  text: string;
  capturedAtIso: string;
  finePrint?: string;
}

export interface DirectLookupPrompt {
  carrierCode?: string;
  flightNo?: string;
  depDate?: string;
  route?: string;
  officialUrl?: string;
}

export interface CouponAuditItem {
  label: string;
  kind: 'full_reduction' | 'plus' | 'new_user' | 'locked' | 'other';
  eligible: boolean;
  reason?: string;
}

export interface PriceMatchChecklistItem {
  code: 'competitor_match' | 'member_gate' | 'order_reprice' | 'exclusions';
  eligible: boolean | null; // null = policy note requiring manual verification
  label: string;
  detail: string;
}

export interface ObservationMeta {
  itemCount?: number;
  dynamicPricing?: boolean;
  nativeTotalBeforeTaxes?: boolean;
  missingFeeDetails?: boolean;
  nonBundledSubtotalMinor?: number;
  specLabel?: string;
  tripType?: 'one_way' | 'round_trip';
  baggageFlag?: 'with_bag' | 'no_bag' | 'unknown';
  cabinClass?: string;
  couponAudit?: CouponAuditItem[];
  plusPriceMinor?: number;
  regularPriceMinor?: number;
  strikethroughPriceMinor?: number;
  itemMarkupFlag?: boolean;
  promoConditionalFlag?: boolean;
  promoConditionCode?: 'PROMO_CONDITIONAL';
  promoThresholdMinor?: number;
  promoGiftCount?: number;
  promoEligibilityFinePrint?: string;
  memberPlusPriceMinor?: number;
  memberTotalPriceMinor?: number;
  membershipTierLabel?: string;
  priceMatchChecklist?: PriceMatchChecklistItem[];
}

export interface PriceObservation {
  merchant: MerchantId;
  adapterVersion: string;
  status: AdapterStatus;
  pageKind: 'search_card' | 'listing' | 'cart' | 'checkout';
  displayLabel: string; // local-only editable label for Proof Card (never sent to backend)
  skuOrRouteRaw: string; // local-only input to SHA-256 canonicalizer (never sent to backend)
  regionHint?: string; // coarse metro/province bucket only
  tierFlag: TierFlag;
  promoFlag: PromoFlag;
  basePrice: MoneyMinor;
  allInPrice: MoneyMinor;
  fees: FeeLineItem[];
  promoPromises: PromoPromise[];
  directLookupPrompt?: DirectLookupPrompt;
  selectorErrors: string[]; // IDs of selectors that failed to match (for local degraded UI)
  meta?: ObservationMeta;
}

export interface SurfaceAdapter {
  readonly id: MerchantId;
  readonly version: string;
  readonly urlPatterns: readonly RegExp[];
  matches(url: URL): boolean;
  parse(
    root: Document | Element,
    url: URL,
    selectors: Record<string, string>,
  ): PriceObservation[];
  buildCleanCanonicalUrl(url: URL): string | null; // strips tracking/session query params
}

export interface ExtractedField<T> {
  value: T | null;
  confidence: 'HIGH' | 'PARTIAL' | 'MISSING';
  selectorId: string;
}

export const MERCHANT_IDS: readonly MerchantId[] = [
  'airbnb',
  'instacart',
  'doordash',
  'ticketmaster',
  'jd',
  'ctrip',
  'temu',
  'bestbuy',
] as const;

export const TIER_FLAGS: readonly TierFlag[] = [
  'guest',
  'member_paid',
  'new_user',
  'direct_official',
] as const;

export const PROMO_FLAGS: readonly PromoFlag[] = [
  'none',
  'flash_sale',
  'resale',
  'bundled_addon',
  'coupon_applied',
  'promo_conditional',
] as const;

export interface ObservationPayload {
  parity_key: string;
  merchant: MerchantId;
  region_bucket: string;
  currency: string;
  tier_flag: TierFlag;
  promo_flag: PromoFlag;
  base_price_minor: number;
  mandatory_fees_minor: number;
  tax_minor: number;
  discount_minor: number;
  all_in_price_minor: number;
  adapter_version: string;
}

export interface BucketStats {
  sample_count: number;
  min_all_in_minor: number;
  p25_all_in_minor: number;
  median_all_in_minor: number;
  max_all_in_minor: number;
  median_fees_minor: number;
  oldest_observed_at: number;
  newest_observed_at: number;
}

export type ParityConfidence = 'NONE' | 'UNCONFIRMED' | 'LOW' | 'VERIFIED';

export interface ParityResponse {
  parity_key: string;
  currency: string;
  ttl_remaining_sec: number;
  tiers: Partial<Record<TierFlag, BucketStats>>;
  max_delta_pct: number;
  confidence: ParityConfidence;
}

export interface PublicIndexBrandSummary {
  merchant: MerchantId;
  currency: string;
  sample_count: number;
  guest_sample_count: number;
  member_sample_count: number;
  comparable_pairs_count: number;
  median_markup_pct: number;
  median_mandatory_fee_pct: number;
  member_vs_guest_gap_rate_pct: number | null;
  promo_conditional_rate_pct: number;
}

export interface PublicIndexResponse {
  schema_version: 2;
  min_k_anonymity: 30;
  generated_at: number;
  window_sec: number;
  brands: PublicIndexBrandSummary[];
}

export interface MerchantManifestEntry {
  enabled: boolean;
  version: string;
  selectors: Record<string, string>;
}

export interface SelectorManifest {
  schema_version: number;
  issued_at: string;
  merchants: Partial<Record<MerchantId, MerchantManifestEntry>>;
  signature_ed25519: string;
}

export type LocaleCode = 'en' | 'zh-CN';

export type ProofSourceKind =
  | 'local_guest_snapshot'
  | 'community_baseline'
  | 'saved_promo_promise'
  | 'drip_fee_xray';

export interface ProofCardRedactions {
  maskSku: boolean;
  maskDateAndRoute: boolean;
  maskStoreName: boolean;
  maskRegion: boolean;
}

export interface ProofCardColumn {
  label: string;
  tierLabel: string;
  baseMinor: number;
  mandatoryFeesMinor: number;
  taxMinor: number;
  discountMinor: number;
  optionalTipMinor: number;
  optionalAddonMinor: number;
  allInMinor: number;
  couponNote?: string;
}

export interface ProofCardInput {
  locale: LocaleCode;
  merchant: ProofMerchantId;
  itemLabel: string;
  skuOrRouteHint?: string;
  travelOrCheckDate?: string;
  regionBucket?: string;
  currency: string;
  parityKeyPrefix: string;
  extensionVersion: string;
  capturedAtIso: string;
  sourceKind: ProofSourceKind;
  sampleCount?: number;
  baseline: ProofCardColumn;
  current: ProofCardColumn;
  promoPromise?: PromoPromise;
  policyNotes?: string[];
  redactions: ProofCardRedactions;
  includeDisputeTemplate?: boolean;
}

export interface ProofCardData {
  locale: LocaleCode;
  merchant: ProofMerchantId;
  merchantDisplayName: string;
  itemLabel: string;
  skuOrRouteDisplay: string;
  dateDisplay: string;
  regionDisplay: string;
  currency: string;
  parityKeyPrefix: string;
  extensionVersion: string;
  capturedAtIso: string;
  capturedAtLocal: string;
  sourceKind: ProofSourceKind;
  sourceLabel: string;
  sampleCount?: number;
  baseline: ProofCardColumn;
  current: ProofCardColumn;
  deltaMinor: number;
  deltaBps: number;
  deltaFormatted: string;
  deltaPctFormatted: string;
  promoPromise?: PromoPromise;
  policyNotes?: string[];
  redactions: ProofCardRedactions;
  disclaimer: string;
  sha256Digest: string;
  disputeTemplate: string;
}

export interface SavedPromoPromiseRecord {
  id: string;
  merchant: MerchantId;
  storeLabel: string;
  promoText: string;
  finePrint?: string;
  currency: string;
  subtotalMinor: number;
  capturedAtIso: string;
  expiresAtMs: number;
}

export const HEALTH_EVENT_STATUSES = ['OK', 'PARTIAL', 'DEGRADED'] as const;
export type HealthEventStatus = (typeof HEALTH_EVENT_STATUSES)[number];

export const HEALTH_ERROR_CODES = [
  'none',
  'missing_base',
  'missing_total',
  'selector_timeout',
  'circuit_breaker_open',
  'adapter_exception',
  'partial_fees',
] as const;
export type HealthErrorCode = (typeof HEALTH_ERROR_CODES)[number];

export interface HealthEventPayload {
  merchant: MerchantId;
  adapter_version: string;
  status: HealthEventStatus;
  error_code: HealthErrorCode;
}

export interface MerchantDriftStatus {
  merchant: MerchantId;
  adapter_version: string;
  sample_count: number;
  degraded_count: number;
  ok_count: number;
  circuit_breaker_count: number;
  degraded_pct: number;
  top_error_code: HealthErrorCode;
  drift_alert: boolean;
}

export interface DailyCoverageSnapshot {
  day: string;
  total_active_keys: number;
  top500_keys_n_ge_2: number;
  coverage_pct: number;
  captured_at: number;
}
