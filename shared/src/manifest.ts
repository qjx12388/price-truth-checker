import {
  MERCHANT_IDS,
  type MerchantId,
  type MerchantManifestEntry,
  type SelectorManifest,
} from './types.js';

export const DEFAULT_SELECTORS: Record<MerchantId, Record<string, string>> = {
  airbnb: {
    roomRoot:
      '[data-testid="book-it-default"], [data-section-id="BOOK_IT_SIDEBAR"], [role="region"][aria-label*="price" i], aside[aria-label*="booking" i], main',
    roomTitle:
      '[data-testid="listing-title"], [data-section-id="TITLE_DEFAULT"] h1, [itemprop="name"], main h1, h1',
    nightlyRate:
      '[data-testid="nightly-rate"], [data-price-role="nightly"], [aria-label*="per night" i], [data-testid="price-availability-row"] span',
    nightsCount:
      '[data-testid="nights-count"], [data-price-role="nights"], [data-testid="price-item-nights"], [aria-label*="nights" i]',
    subtotal:
      '[data-testid="price-item-subtotal"], [data-fee-code="subtotal"], [data-testid="price-detail-subtotal"], [aria-label*="subtotal" i], [data-row="subtotal"] dd',
    cleaningFee:
      '[data-testid="price-item-cleaning"], [data-fee-code="cleaning"], [data-row="cleaning"] dd, [aria-label*="cleaning fee" i]',
    serviceFee:
      '[data-testid="price-item-service"], [data-fee-code="service"], [data-row="service"] dd, [aria-label*="service fee" i]',
    tax:
      '[data-testid="price-item-tax"], [data-fee-code="tax"], [data-row="tax"] dd, [aria-label*="taxes" i]',
    discount:
      '[data-testid="price-item-discount"], [data-fee-code="discount"], [data-row="discount"] dd, [aria-label*="discount" i]',
    allInTotal:
      '[data-testid="price-item-total"], [data-price-role="total"], [data-testid="price-item-total-before-taxes"], [data-row="total"] dd, [aria-label*="total before taxes" i]',
    totalBeforeTaxesToggle:
      '[data-testid="total-before-taxes-active"], [data-total-mode="before-taxes"], [role="switch"][aria-label*="total before taxes" i][aria-checked="true"], button[aria-pressed="true"][aria-label*="total before taxes" i]',
    card:
      '[data-testid="card-container"], [itemprop="itemListElement"], [role="group"][aria-labelledby*="title_"], article[data-listing-id]',
    cardTitle:
      '[data-testid="listing-card-title"], [data-testid="listing-card-subtitle"], [id^="title_"], h2, h3',
    cardNightly:
      '[data-testid="card-nightly-rate"], [data-price-role="nightly"], [aria-label*="per night" i]',
    cardTotal:
      '[data-testid="card-total-price"], [data-testid="price-availability-row"] button, [aria-label*="total before taxes" i], [aria-label*="total" i]',
    cardLink: 'a[href*="/rooms/"], a[data-testid="card-link"]',
  },
  instacart: {
    root:
      '[data-testid="checkout-summary"], [data-testid="cart-summary"], [role="region"][aria-label*="order summary" i], [aria-label*="checkout summary" i], main',
    storeName:
      '[data-testid="retailer-name"], [data-testid="store-header-title"], [aria-label*="retailer" i], main h1, h1',
    itemSubtotal:
      '[data-testid="line-subtotal"], [data-line-item="subtotal"] dd, [data-testid="item-subtotal"], [aria-label*="item subtotal" i]',
    deliveryFee:
      '[data-testid="line-delivery-fee"], [data-line-item="delivery"] dd, [aria-label*="delivery fee" i]',
    serviceFee:
      '[data-testid="line-service-fee"], [data-line-item="service"] dd, [aria-label*="service fee" i]',
    regulatoryFee:
      '[data-testid="line-regulatory-fee"], [data-line-item="regulatory"] dd, [aria-label*="regulatory" i], [aria-label*="bag fee" i]',
    smallOrderFee:
      '[data-testid="line-small-order-fee"], [data-line-item="small-order"] dd, [aria-label*="small order" i]',
    priorityFee:
      '[data-testid="line-priority-fee"], [data-line-item="priority"] dd, [aria-label*="priority" i]',
    tax:
      '[data-testid="line-tax"], [data-line-item="tax"] dd, [aria-label*="estimated tax" i], [aria-label*="sales tax" i]',
    tip:
      '[data-testid="line-tip"], [data-line-item="tip"] dd, [aria-label*="delivery tip" i], [aria-label*="shopper tip" i]',
    discount:
      '[data-testid="line-discount"], [data-line-item="discount"] dd, [aria-label*="promo discount" i], [aria-label*="savings" i]',
    allInTotal:
      '[data-testid="line-total"], [data-line-item="total"] dd, [aria-label*="order total" i], [aria-label*="estimated total" i]',
    promoBanner:
      '[data-testid="promo-banner"], [role="status"][aria-label*="promo" i], [data-component="promo-banner"]',
    promoFinePrint:
      '[data-testid="promo-fine-print"], [data-component="promo-terms"], [aria-label*="promo terms" i]',
    markupFlag:
      '[data-testid="item-markup-notice"], [data-component="pricing-policy-notice"], [aria-label*="in-store price" i]',
    itemCount:
      '[data-testid="item-count"], [data-component="cart-count"], [aria-label*="items in cart" i]',
  },
  doordash: {
    root:
      '[data-testid="checkout-summary"], [data-testid="cart-summary"], [role="region"][aria-label*="order summary" i], [data-anchor-id="OrderSummary"], main',
    storeName:
      '[data-testid="store-name"], [data-anchor-id="StoreHeaderTitle"], [aria-label*="store name" i], main h1, h1',
    itemSubtotal:
      '[data-testid="line-subtotal"], [data-anchor-id="OrderCartSubtotal"] dd, [data-line-item="subtotal"] dd, [aria-label*="subtotal" i]',
    deliveryFee:
      '[data-testid="line-delivery-fee"], [data-anchor-id="OrderCartDeliveryFee"] dd, [data-line-item="delivery"] dd, [aria-label*="delivery fee" i]',
    serviceFee:
      '[data-testid="line-service-fee"], [data-anchor-id="OrderCartServiceFee"] dd, [data-line-item="service"] dd, [aria-label*="service fee" i]',
    regulatoryFee:
      '[data-testid="line-regulatory-fee"], [data-line-item="regulatory"] dd, [aria-label*="regulatory" i], [aria-label*="driver benefits" i]',
    smallOrderFee:
      '[data-testid="line-small-order-fee"], [data-line-item="small-order"] dd, [aria-label*="small order" i]',
    priorityFee:
      '[data-testid="line-priority-fee"], [data-line-item="priority"] dd, [aria-label*="express fee" i], [aria-label*="priority" i]',
    tax:
      '[data-testid="line-tax"], [data-anchor-id="OrderCartTax"] dd, [data-line-item="tax"] dd, [aria-label*="estimated tax" i]',
    tip:
      '[data-testid="line-tip"], [data-anchor-id="OrderCartTip"] dd, [data-line-item="tip"] dd, [aria-label*="dasher tip" i], [aria-label*="tip" i]',
    discount:
      '[data-testid="line-discount"], [data-line-item="discount"] dd, [aria-label*="promo" i][data-amount], [aria-label*="discount" i]',
    allInTotal:
      '[data-testid="line-total"], [data-anchor-id="OrderCartTotal"] dd, [data-line-item="total"] dd, [aria-label*="order total" i]',
    promoBanner:
      '[data-testid="promo-banner"], [role="status"][aria-label*="promo" i], [data-anchor-id="PromoBanner"]',
    promoFinePrint:
      '[data-testid="promo-fine-print"], [data-anchor-id="PromoTerms"], [aria-label*="offer terms" i]',
    markupFlag:
      '[data-testid="item-markup-notice"], [data-component="pricing-policy-notice"], [aria-label*="higher than in-store" i]',
    itemCount:
      '[data-testid="item-count"], [data-anchor-id="CartItemCount"], [aria-label*="items" i]',
  },
  ticketmaster: {
    root:
      '[data-testid="tm-summary"], [data-testid="order-summary"], [role="region"][aria-label*="order summary" i], [data-component="ticket-summary"], main',
    eventTitle:
      '[data-testid="event-title"], [data-bdd="event-header-title"], [itemprop="name"], main h1, h1',
    section:
      '[data-testid="seat-section"], [data-bdd="quick-pick-item-desc"], [aria-label*="section" i], [data-component="seat-location"]',
    quantity:
      '[data-testid="ticket-quantity"], [data-bdd="ticket-count"], [aria-label*="ticket quantity" i], [data-component="ticket-qty"]',
    faceValue:
      '[data-testid="price-face-value"], [data-bdd="order-summary-tickets"] dd, [data-fee-code="face-value"], [aria-label*="ticket price" i]',
    facilityFee:
      '[data-testid="price-facility-fee"], [data-bdd="order-summary-facility-fee"] dd, [data-fee-code="facility"], [aria-label*="facility charge" i]',
    serviceFee:
      '[data-testid="price-service-fee"], [data-bdd="order-summary-service-fee"] dd, [data-fee-code="service"], [aria-label*="service fee" i]',
    orderProcessingFee:
      '[data-testid="price-order-processing-fee"], [data-bdd="order-summary-processing-fee"] dd, [data-fee-code="order-processing"], [aria-label*="order processing" i]',
    tax:
      '[data-testid="price-tax"], [data-bdd="order-summary-tax"] dd, [data-fee-code="tax"], [aria-label*="tax" i]',
    discount:
      '[data-testid="price-discount"], [data-fee-code="discount"], [aria-label*="promo discount" i]',
    allInTotal:
      '[data-testid="price-total"], [data-bdd="order-summary-total"] dd, [data-price-role="total"], [aria-label*="order total" i]',
    resaleBadge:
      '[data-testid="verified-resale-badge"], [data-bdd="resale-badge"], [data-ticket-type="resale"], [aria-label*="verified resale" i]',
    dynamicBadge:
      '[data-testid="dynamic-pricing-badge"], [data-bdd="platinum-badge"], [data-ticket-type="platinum"], [aria-label*="official platinum" i], [aria-label*="dynamic pricing" i]',
  },
  jd: {
    root:
      '[data-testid="jd-product"], #itemInfo, #cart-floatbar, #order-submit, [role="region"][aria-label*="商品" i], [role="region"][aria-label*="结算" i], main',
    skuTitle:
      '[data-testid="sku-title"], .sku-name, [itemprop="name"], [data-component="sku-title"], main h1, h1',
    specActive:
      '[data-testid="spec-active"], .item.selected, [role="radio"][aria-checked="true"], [role="option"][aria-selected="true"], [data-sku-selected="true"]',
    regularPrice:
      '[data-testid="price-regular"], .p-price .price, [data-price-role="regular"], [aria-label*="普通价" i], [aria-label*="京东价" i]',
    plusPrice:
      '[data-testid="price-plus"], .price-plus, [data-price-role="plus"], [aria-label*="PLUS" i][data-price], [data-member-tier="plus"]',
    strikethroughPrice:
      '[data-testid="price-strike"], .p-origin del, del[data-price-role="strike"], [aria-label*="划线价" i]',
    shippingFee:
      '[data-testid="price-shipping"], [data-fee-code="shipping"], [aria-label*="运费" i]',
    discount:
      '[data-testid="price-discount"], [data-fee-code="discount"], [aria-label*="优惠" i], [aria-label*="立减" i]',
    settlementTotal:
      '[data-testid="price-total"], [data-price-role="total"], .sumPrice em, [aria-label*="应付总额" i], [aria-label*="结算" i][data-price]',
    couponChip:
      '[data-testid="coupon-chip"], .coupon-item, [role="listitem"][data-coupon-kind], [data-component="coupon-chip"]',
    flashSaleBadge:
      '[data-testid="flash-sale-badge"], [data-promo-kind="flash_sale"], [aria-label*="秒杀" i], .activity-type-seckill',
    memberBadge:
      '[data-testid="plus-member-session"], [data-member-session="plus"], [aria-label*="PLUS 会员" i], [aria-label*="PLUS会员" i]',
  },
  ctrip: {
    root:
      '[data-testid="ctrip-flight-summary"], [data-testid="flight-booking"], [role="region"][aria-label*="航班" i], [role="region"][aria-label*="flight" i], main',
    flightNo:
      '[data-testid="flight-no"], [data-flight-field="number"], [aria-label*="航班号" i], [aria-label*="flight number" i]',
    origin:
      '[data-testid="origin-iata"], [data-flight-field="origin"], [aria-label*="出发" i][data-iata]',
    dest:
      '[data-testid="dest-iata"], [data-flight-field="dest"], [aria-label*="到达" i][data-iata]',
    depDate:
      '[data-testid="dep-date"], [data-flight-field="date"], time[datetime], [aria-label*="出发日期" i]',
    cabinClass:
      '[data-testid="cabin-class"], [data-flight-field="cabin"], [aria-label*="舱位" i]',
    tripType:
      '[data-testid="trip-type"], [data-flight-field="trip-type"], [aria-label*="行程类型" i]',
    baggageTier:
      '[data-testid="baggage-tier"], [data-flight-field="baggage"], [aria-label*="托运" i], [aria-label*="baggage" i]',
    codeshare:
      '[data-testid="codeshare-carrier"], [data-flight-field="codeshare"], [aria-label*="共享" i]',
    baseFare:
      '[data-testid="price-base-fare"], [data-fee-code="base-fare"], [aria-label*="票价" i], [aria-label*="base fare" i]',
    airportFuelTax:
      '[data-testid="price-airport-fuel-tax"], [data-fee-code="airport-fuel-tax"], [aria-label*="机建燃油" i], [aria-label*="taxes and fees" i]',
    discount:
      '[data-testid="price-discount"], [data-fee-code="discount"], [aria-label*="优惠" i]',
    addonItem:
      '[data-testid="addon-item"], [data-component="flight-addon"], li[data-addon-kind], [role="group"][data-addon-item]',
    addonCheckbox: 'input[type="checkbox"], [role="checkbox"]',
    addonName:
      '[data-testid="addon-name"], [data-addon-field="name"], label, .addon-title',
    addonPrice:
      '[data-testid="addon-price"], [data-addon-field="price"], [aria-label*="附加费" i]',
    allInTotal:
      '[data-testid="price-total"], [data-price-role="total"], [aria-label*="实付" i], [aria-label*="订单总额" i], [aria-label*="total" i]',
  },
  temu: {
    root:
      '[data-testid="temu-checkout"], [data-testid="temu-cart"], [role="region"][aria-label*="order summary" i], [data-component="checkout-summary"], main',
    itemTitle:
      '[data-testid="item-title"], [itemprop="name"], [data-component="goods-title"], main h1, h1',
    goodsId: '[data-goods-id], [data-testid="goods-id"], [data-item-id]',
    subtotal:
      '[data-testid="line-subtotal"], [data-fee-code="subtotal"], [aria-label*="item subtotal" i], [aria-label*="items total" i]',
    shippingFee:
      '[data-testid="line-shipping-fee"], [data-fee-code="shipping"], [aria-label*="shipping" i]',
    serviceFee:
      '[data-testid="line-service-fee"], [data-fee-code="service"], [aria-label*="service fee" i]',
    tax:
      '[data-testid="line-tax"], [data-fee-code="tax"], [aria-label*="sales tax" i], [aria-label*="estimated tax" i]',
    discount:
      '[data-testid="line-discount"], [data-fee-code="discount"], [aria-label*="coupon" i][data-amount], [aria-label*="discount" i]',
    allInTotal:
      '[data-testid="line-total"], [data-price-role="total"], [aria-label*="order total" i]',
    promoBanner:
      '[data-testid="promo-banner"], [data-testid="free-gift-wheel"], [data-testid="wheel-banner"], [role="region"][aria-label*="promo" i], [data-promo-kind="conditional"]',
    promoFinePrint:
      '[data-testid="promo-fine-print"], [data-testid="promo-eligibility"], [data-component="promo-terms"], [aria-label*="eligibility" i]',
    promoThreshold:
      '[data-testid="promo-threshold"], [data-min-spend], [aria-label*="minimum spend" i]',
    promoGiftCount:
      '[data-testid="promo-gift-count"], [data-gift-count], [aria-label*="free gift" i]',
  },
  bestbuy: {
    root:
      '[data-testid="bestbuy-product"], [data-testid="bestbuy-checkout"], [role="region"][aria-label*="pricing" i], [data-component="product-pricing"], main',
    skuTitle:
      '[data-testid="sku-title"], [itemprop="name"], [data-component="sku-title"], main h1, h1',
    skuId:
      '[data-testid="sku-id"], [data-sku-id], [itemprop="sku"], [aria-label*="SKU" i]',
    regularPrice:
      '[data-testid="price-regular"], [data-price-role="regular"], [aria-label*="regular price" i], [aria-label*="standard price" i]',
    memberPlusPrice:
      '[data-testid="price-member-plus"], [data-price-role="member-plus"], [aria-label*="Plus price" i], [data-member-tier="plus"]',
    memberTotalPrice:
      '[data-testid="price-member-total"], [data-price-role="member-total"], [aria-label*="Total price" i], [data-member-tier="total"]',
    memberSession:
      '[data-testid="member-session"], [data-member-session], [aria-label*="membership tier" i]',
    shippingFee:
      '[data-testid="price-shipping"], [data-fee-code="shipping"], [aria-label*="shipping" i]',
    tax:
      '[data-testid="price-tax"], [data-fee-code="tax"], [aria-label*="estimated tax" i], [aria-label*="sales tax" i]',
    discount:
      '[data-testid="price-discount"], [data-fee-code="discount"], [aria-label*="savings" i], [aria-label*="discount" i]',
    allInTotal:
      '[data-testid="price-total"], [data-price-role="total"], [aria-label*="order total" i], [aria-label*="total" i]',
    priceMatchPolicy:
      '[data-testid="price-match-policy"], [data-policy="price-match"], [aria-label*="price match guarantee" i]',
    memberGateNote:
      '[data-testid="member-gate-note"], [data-policy="member-gate"], [aria-label*="60-day" i]',
    repricePolicy:
      '[data-testid="reprice-policy"], [data-policy="order-reprice"], [aria-label*="re-pric" i]',
    competitorList:
      '[data-testid="competitor-match-list"], [data-policy="competitor-list"], [aria-label*="competitor" i]',
    exclusionsNote:
      '[data-testid="price-match-exclusions"], [data-policy="exclusions"], [aria-label*="exclusions" i]',
  },
};

/**
 * 2-key rotation public key ring (base64 SPKI DER Ed25519 public keys).
 * Slot 0 = active signing key; Slot 1 = next rotation key.
 * Populate with maintainer-generated public keys (NEVER commit private keys).
 * Override at build time via VITE_PTC_MANIFEST_PUBKEYS (comma-separated).
 */
export const MANIFEST_PUBLIC_KEY_SPKI_RING: readonly [string, string] = ['', ''];

export const MANIFEST_PUBLIC_KEY_SPKI_B64 = MANIFEST_PUBLIC_KEY_SPKI_RING[0];

export function createDefaultManifest(issuedAt = '2026-12-22T00:00:00Z'): SelectorManifest {
  const merchants: Partial<Record<MerchantId, MerchantManifestEntry>> = {};
  for (const id of MERCHANT_IDS) {
    merchants[id] = {
      enabled: true,
      version: '0.3.0',
      selectors: { ...DEFAULT_SELECTORS[id] },
    };
  }
  return {
    schema_version: 1,
    issued_at: issuedAt,
    merchants,
    signature_ed25519: '',
  };
}

const UNSAFE_SELECTOR_RE = /(?:javascript:|<script|\beval\s*\(|new\s+Function\b)/i;

export function isSafeSelectorRecord(obj: unknown): obj is Record<string, string> {
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return false;
  for (const [key, val] of Object.entries(obj)) {
    if (!/^[a-zA-Z0-9_]{1,48}$/.test(key)) return false;
    if (typeof val !== 'string' || val.length === 0 || val.length > 256) return false;
    if (UNSAFE_SELECTOR_RE.test(val)) return false;
  }
  return true;
}

export function isIsoUtcTimestamp(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)) {
    return false;
  }
  return Number.isFinite(Date.parse(value));
}

/**
 * Enforce monotonic `issued_at` ordering to reject replay / downgrade manifests.
 */
export function isManifestNewerOrEqual(
  candidateIssuedAt: string,
  minIssuedAt?: string,
): boolean {
  const candidateMs = Date.parse(candidateIssuedAt);
  if (!Number.isFinite(candidateMs)) return false;
  if (!minIssuedAt) return true;
  const minMs = Date.parse(minIssuedAt);
  if (!Number.isFinite(minMs)) return true;
  return candidateMs >= minMs;
}

/**
 * Deterministic canonical JSON payload covered by the Ed25519 manifest signature.
 */
export function canonicalizeManifestPayload(manifest: SelectorManifest): string {
  const merchantIds = Object.keys(manifest.merchants).sort() as MerchantId[];
  const sortedMerchants: Record<string, MerchantManifestEntry> = {};
  for (const id of merchantIds) {
    const entry = manifest.merchants[id];
    if (!entry) continue;
    const selectorKeys = Object.keys(entry.selectors).sort();
    const sortedSelectors: Record<string, string> = {};
    for (const key of selectorKeys) {
      const value = entry.selectors[key];
      if (value !== undefined) sortedSelectors[key] = value;
    }
    sortedMerchants[id] = {
      enabled: entry.enabled,
      version: entry.version,
      selectors: sortedSelectors,
    };
  }
  return JSON.stringify({
    schema_version: manifest.schema_version,
    issued_at: manifest.issued_at,
    merchants: sortedMerchants,
  });
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const clean = b64.trim();
    if (!clean) return null;
    const binary = globalThis.atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function validateManifestShape(raw: unknown): raw is SelectorManifest {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate['schema_version'] !== 'number' || candidate['schema_version'] !== 1) {
    return false;
  }
  if (typeof candidate['issued_at'] !== 'string' || !isIsoUtcTimestamp(candidate['issued_at'])) {
    return false;
  }
  if (typeof candidate['signature_ed25519'] !== 'string') {
    return false;
  }
  const merchants = candidate['merchants'];
  if (typeof merchants !== 'object' || merchants === null || Array.isArray(merchants)) {
    return false;
  }
  const allowedMerchants = new Set<string>(MERCHANT_IDS);
  for (const [id, entry] of Object.entries(merchants)) {
    if (!allowedMerchants.has(id)) return false;
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return false;
    const e = entry as Record<string, unknown>;
    if (typeof e['enabled'] !== 'boolean') return false;
    if (typeof e['version'] !== 'string' || !/^\d+\.\d+\.\d+$/.test(e['version'])) {
      return false;
    }
    if (!isSafeSelectorRecord(e['selectors'])) return false;
  }
  return true;
}

/**
 * Verify a remote selector manifest using Web Crypto Ed25519 (SPKI DER public key in base64).
 * Zero executable code is ever accepted — strictly CSS selector strings and kill-switch flags.
 */
export async function verifySelectorManifest(
  manifest: unknown,
  publicKeySpkiBase64: string,
): Promise<boolean> {
  if (!validateManifestShape(manifest)) return false;
  if (!manifest.signature_ed25519.trim()) return false;

  const keyBytes = base64ToBytes(publicKeySpkiBase64);
  const sigBytes = base64ToBytes(manifest.signature_ed25519);
  if (!keyBytes || !sigBytes || sigBytes.length !== 64) return false;

  try {
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'spki',
      keyBytes.buffer.slice(
        keyBytes.byteOffset,
        keyBytes.byteOffset + keyBytes.byteLength,
      ) as ArrayBuffer,
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    const data = new TextEncoder().encode(canonicalizeManifestPayload(manifest));
    return await globalThis.crypto.subtle.verify(
      { name: 'Ed25519' },
      cryptoKey,
      sigBytes.buffer.slice(
        sigBytes.byteOffset,
        sigBytes.byteOffset + sigBytes.byteLength,
      ) as ArrayBuffer,
      data,
    );
  } catch {
    return false;
  }
}

export interface ManifestVerifyOptions {
  /**
   * Monotonic replay protection: reject manifests with `issued_at` strictly
   * older than the last accepted manifest timestamp.
   */
  minIssuedAt?: string;
}

export type ManifestKeyRingResult =
  | {
      ok: true;
      manifest: SelectorManifest;
      matchedKeyIndex: number;
    }
  | {
      ok: false;
      reason:
        | 'invalid_shape'
        | 'downgrade_rejected'
        | 'empty_key_ring'
        | 'invalid_signature';
    };

/**
 * Verify a candidate selector manifest against a 2-key (or N-key) Ed25519
 * public key rotation ring and reject monotonic `issued_at` downgrades.
 */
export async function verifySelectorManifestWithKeyRing(
  manifest: unknown,
  publicKeyRing: readonly string[],
  options: ManifestVerifyOptions = {},
): Promise<ManifestKeyRingResult> {
  if (!validateManifestShape(manifest)) {
    return { ok: false, reason: 'invalid_shape' };
  }
  if (!isManifestNewerOrEqual(manifest.issued_at, options.minIssuedAt)) {
    return { ok: false, reason: 'downgrade_rejected' };
  }
  const activeKeys = publicKeyRing
    .map((k, index) => ({ key: k.trim(), index }))
    .filter((entry) => entry.key.length > 0);
  if (activeKeys.length === 0) {
    return { ok: false, reason: 'empty_key_ring' };
  }
  for (const { key, index } of activeKeys) {
    if (await verifySelectorManifest(manifest, key)) {
      return { ok: true, manifest, matchedKeyIndex: index };
    }
  }
  return { ok: false, reason: 'invalid_signature' };
}
