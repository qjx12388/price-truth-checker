import {
  MERCHANT_IDS,
  type MerchantId,
  type MerchantManifestEntry,
  type SelectorManifest,
} from './types.js';

export const DEFAULT_SELECTORS: Record<MerchantId, Record<string, string>> = {
  airbnb: {
    roomRoot: '[data-testid="book-it-default"], [data-section-id="BOOK_IT_SIDEBAR"], main',
    roomTitle: 'h1, [data-testid="listing-title"]',
    nightlyRate: '[data-testid="nightly-rate"], [data-price-role="nightly"]',
    nightsCount: '[data-testid="nights-count"], [data-price-role="nights"]',
    subtotal: '[data-testid="price-item-subtotal"], [data-fee-code="subtotal"]',
    cleaningFee: '[data-testid="price-item-cleaning"], [data-fee-code="cleaning"]',
    serviceFee: '[data-testid="price-item-service"], [data-fee-code="service"]',
    tax: '[data-testid="price-item-tax"], [data-fee-code="tax"]',
    discount: '[data-testid="price-item-discount"], [data-fee-code="discount"]',
    allInTotal: '[data-testid="price-item-total"], [data-price-role="total"]',
    totalBeforeTaxesToggle: '[data-testid="total-before-taxes-active"], [data-total-mode="before-taxes"]',
    card: '[data-testid="card-container"]',
    cardTitle: '[data-testid="listing-card-title"]',
    cardNightly: '[data-testid="card-nightly-rate"]',
    cardTotal: '[data-testid="card-total-price"]',
    cardLink: 'a[href*="/rooms/"]',
  },
  instacart: {
    root: '[data-testid="checkout-summary"], [data-testid="cart-summary"], main',
    storeName: '[data-testid="retailer-name"], h1',
    itemSubtotal: '[data-testid="line-subtotal"]',
    deliveryFee: '[data-testid="line-delivery-fee"]',
    serviceFee: '[data-testid="line-service-fee"]',
    regulatoryFee: '[data-testid="line-regulatory-fee"]',
    smallOrderFee: '[data-testid="line-small-order-fee"]',
    priorityFee: '[data-testid="line-priority-fee"]',
    tax: '[data-testid="line-tax"]',
    tip: '[data-testid="line-tip"]',
    discount: '[data-testid="line-discount"]',
    allInTotal: '[data-testid="line-total"]',
    promoBanner: '[data-testid="promo-banner"]',
    promoFinePrint: '[data-testid="promo-fine-print"]',
    markupFlag: '[data-testid="item-markup-notice"]',
    itemCount: '[data-testid="item-count"]',
  },
  doordash: {
    root: '[data-testid="checkout-summary"], [data-testid="cart-summary"], main',
    storeName: '[data-testid="store-name"], h1',
    itemSubtotal: '[data-testid="line-subtotal"]',
    deliveryFee: '[data-testid="line-delivery-fee"]',
    serviceFee: '[data-testid="line-service-fee"]',
    regulatoryFee: '[data-testid="line-regulatory-fee"]',
    smallOrderFee: '[data-testid="line-small-order-fee"]',
    priorityFee: '[data-testid="line-priority-fee"]',
    tax: '[data-testid="line-tax"]',
    tip: '[data-testid="line-tip"]',
    discount: '[data-testid="line-discount"]',
    allInTotal: '[data-testid="line-total"]',
    promoBanner: '[data-testid="promo-banner"]',
    promoFinePrint: '[data-testid="promo-fine-print"]',
    markupFlag: '[data-testid="item-markup-notice"]',
    itemCount: '[data-testid="item-count"]',
  },
  ticketmaster: {
    root: '[data-testid="tm-summary"], [data-testid="order-summary"], main',
    eventTitle: '[data-testid="event-title"], h1',
    section: '[data-testid="seat-section"]',
    quantity: '[data-testid="ticket-quantity"]',
    faceValue: '[data-testid="price-face-value"]',
    facilityFee: '[data-testid="price-facility-fee"]',
    serviceFee: '[data-testid="price-service-fee"]',
    orderProcessingFee: '[data-testid="price-order-processing-fee"]',
    tax: '[data-testid="price-tax"]',
    discount: '[data-testid="price-discount"]',
    allInTotal: '[data-testid="price-total"]',
    resaleBadge: '[data-testid="verified-resale-badge"]',
    dynamicBadge: '[data-testid="dynamic-pricing-badge"]',
  },
  jd: {
    root: '[data-testid="jd-product"], #itemInfo, main',
    skuTitle: '[data-testid="sku-title"], .sku-name, h1',
    specActive: '[data-testid="spec-active"], .item.selected',
    regularPrice: '[data-testid="price-regular"], .p-price .price',
    plusPrice: '[data-testid="price-plus"], .price-plus',
    strikethroughPrice: '[data-testid="price-strike"], .p-origin del',
    shippingFee: '[data-testid="price-shipping"]',
    discount: '[data-testid="price-discount"]',
    settlementTotal: '[data-testid="price-total"]',
    couponChip: '[data-testid="coupon-chip"], .coupon-item',
    flashSaleBadge: '[data-testid="flash-sale-badge"]',
    memberBadge: '[data-testid="plus-member-session"]',
  },
  ctrip: {
    root: '[data-testid="ctrip-flight-summary"], [data-testid="flight-booking"], main',
    flightNo: '[data-testid="flight-no"]',
    origin: '[data-testid="origin-iata"]',
    dest: '[data-testid="dest-iata"]',
    depDate: '[data-testid="dep-date"]',
    cabinClass: '[data-testid="cabin-class"]',
    tripType: '[data-testid="trip-type"]',
    baggageTier: '[data-testid="baggage-tier"]',
    codeshare: '[data-testid="codeshare-carrier"]',
    baseFare: '[data-testid="price-base-fare"]',
    airportFuelTax: '[data-testid="price-airport-fuel-tax"]',
    discount: '[data-testid="price-discount"]',
    addonItem: '[data-testid="addon-item"]',
    addonCheckbox: 'input[type="checkbox"]',
    addonName: '[data-testid="addon-name"]',
    addonPrice: '[data-testid="addon-price"]',
    allInTotal: '[data-testid="price-total"]',
  },
  temu: {
    root: '[data-testid="temu-checkout"], [data-testid="temu-cart"], main',
    itemTitle: '[data-testid="item-title"], h1',
    goodsId: '[data-goods-id]',
    subtotal: '[data-testid="line-subtotal"]',
    shippingFee: '[data-testid="line-shipping-fee"]',
    serviceFee: '[data-testid="line-service-fee"]',
    tax: '[data-testid="line-tax"]',
    discount: '[data-testid="line-discount"]',
    allInTotal: '[data-testid="line-total"]',
    promoBanner: '[data-testid="promo-banner"], [data-testid="free-gift-wheel"], [data-testid="wheel-banner"]',
    promoFinePrint: '[data-testid="promo-fine-print"], [data-testid="promo-eligibility"]',
    promoThreshold: '[data-testid="promo-threshold"], [data-min-spend]',
    promoGiftCount: '[data-testid="promo-gift-count"]',
  },
  bestbuy: {
    root: '[data-testid="bestbuy-product"], [data-testid="bestbuy-checkout"], main',
    skuTitle: '[data-testid="sku-title"], h1',
    skuId: '[data-testid="sku-id"], [data-sku-id]',
    regularPrice: '[data-testid="price-regular"]',
    memberPlusPrice: '[data-testid="price-member-plus"]',
    memberTotalPrice: '[data-testid="price-member-total"]',
    memberSession: '[data-testid="member-session"]',
    shippingFee: '[data-testid="price-shipping"]',
    tax: '[data-testid="price-tax"]',
    discount: '[data-testid="price-discount"]',
    allInTotal: '[data-testid="price-total"]',
    priceMatchPolicy: '[data-testid="price-match-policy"]',
    memberGateNote: '[data-testid="member-gate-note"]',
    repricePolicy: '[data-testid="reprice-policy"]',
    competitorList: '[data-testid="competitor-match-list"]',
    exclusionsNote: '[data-testid="price-match-exclusions"]',
  },
};

export function createDefaultManifest(): SelectorManifest {
  const merchants: Partial<Record<MerchantId, MerchantManifestEntry>> = {};
  for (const id of MERCHANT_IDS) {
    merchants[id] = {
      enabled: true,
      version: '0.2.0',
      selectors: { ...DEFAULT_SELECTORS[id] },
    };
  }
  return {
    schema_version: 1,
    issued_at: '2026-12-22T00:00:00Z',
    merchants,
    signature_ed25519: '',
  };
}

const UNSAFE_SELECTOR_RE = /(?:javascript:|<script|\beval\s*\(|new\s+Function\b)/i;

function isSafeSelectorRecord(obj: unknown): obj is Record<string, string> {
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return false;
  for (const [key, val] of Object.entries(obj)) {
    if (!/^[a-zA-Z0-9_]{1,48}$/.test(key)) return false;
    if (typeof val !== 'string' || val.length === 0 || val.length > 256) return false;
    if (UNSAFE_SELECTOR_RE.test(val)) return false;
  }
  return true;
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
  if (typeof candidate['issued_at'] !== 'string' || !candidate['issued_at']) {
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
