import { describe, expect, it } from 'vitest';
import {
  buildObservationPayload,
  canonicalizeManifestPayload,
  classifyDeltaSeverity,
  computeDeltaBps,
  computeFeeBreakdown,
  computeParityKey,
  createDefaultManifest,
  formatMoneyMinor,
  formatPctFromBps,
  formatSignedMoneyMinor,
  normalizeRegionBucket,
  parseMoneyToMinor,
  stripTrackingParams,
  validateObservationPayload,
  verifySelectorManifest,
} from '../src/index.js';
import type { PriceObservation } from '../src/types.js';

describe('shared/money — exact integer minor-unit math', () => {
  it('parses localized currency formats without float drift', () => {
    expect(parseMoneyToMinor('$1,234.56', 'USD')).toEqual({
      currency: 'USD',
      amountMinor: 123456,
    });
    expect(parseMoneyToMinor('¥1,299.00', 'CNY')).toEqual({
      currency: 'CNY',
      amountMinor: 129900,
    });
    expect(parseMoneyToMinor('1.234,56 €', 'EUR')).toEqual({
      currency: 'EUR',
      amountMinor: 123456,
    });
    expect(parseMoneyToMinor('1 234,56 €', 'EUR')).toEqual({
      currency: 'EUR',
      amountMinor: 123456,
    });
    expect(parseMoneyToMinor('¥1,200', 'JPY')).toEqual({
      currency: 'JPY',
      amountMinor: 1200,
    });
    expect(parseMoneyToMinor('-$10.00', 'USD')).toEqual({
      currency: 'USD',
      amountMinor: -1000,
    });
    expect(parseMoneyToMinor('−¥50.25', 'CNY')).toEqual({
      currency: 'CNY',
      amountMinor: -5025,
    });
    // Zero IEEE-754 drift: 10 + 20 === 30 exactly
    const a = parseMoneyToMinor('$0.10', 'USD')!.amountMinor;
    const b = parseMoneyToMinor('$0.20', 'USD')!.amountMinor;
    expect(a + b).toBe(30);
    expect(formatMoneyMinor(a + b, 'USD')).toBe('$0.30');
    expect(formatSignedMoneyMinor(26700, 'USD')).toBe('+$267.00');
  });

  it('computes fee breakdowns, bps percentages, and alert severity', () => {
    const breakdown = computeFeeBreakdown(24800, 51500, [
      { code: 'cleaning', labelKey: 'feeCleaning', amountMinor: 16500, mandatory: true },
      { code: 'service', labelKey: 'feeService', amountMinor: 6200, mandatory: true },
      { code: 'tax', labelKey: 'feeTax', amountMinor: 4000, mandatory: true },
      { code: 'tip', labelKey: 'feeTip', amountMinor: 1500, mandatory: false },
    ]);
    expect(breakdown.mandatoryFeesMinor).toBe(22700);
    expect(breakdown.taxMinor).toBe(4000);
    expect(breakdown.optionalTipMinor).toBe(1500);
    expect(breakdown.feeDeltaMinor).toBe(26700);
    expect(breakdown.reconcilesWithinOneUnit).toBe(true);
    expect(formatPctFromBps(breakdown.feeRatioBps, true)).toBe('+107.7%');

    expect(classifyDeltaSeverity(26700, breakdown.feeRatioBps, 'airbnb', 'USD')).toBe('red');
    expect(classifyDeltaSeverity(2000, 300, 'ctrip', 'CNY')).toBe('red');
    expect(classifyDeltaSeverity(1000, 300, 'airbnb', 'USD')).toBe('red');
    expect(classifyDeltaSeverity(600, 600, 'jd', 'CNY')).toBe('amber');
    expect(classifyDeltaSeverity(100, 100, 'jd', 'CNY')).toBe('none');
    expect(computeDeltaBps(29900, 35200)).toBe(1773);
  });
});

describe('shared/canonicalizer — FR-04 deterministic parity key', () => {
  it('produces identical parity_key across tracking parameter variants', async () => {
    const clean = stripTrackingParams(
      new URL('https://item.jd.com/1000123456.html?utm_source=abc&cu=123&refer=xyz&union_id=999'),
      [],
    );
    expect(clean).toBe('https://item.jd.com/1000123456.html');

    const k1 = await computeParityKey({
      merchant: 'jd',
      skuOrRouteRaw: '1000123456:black',
      regionBucket: 'CN-SH',
      currency: 'CNY',
      variantFlags: { flash_sale: false, resale: false },
    });
    const k2 = await computeParityKey({
      merchant: 'jd',
      skuOrRouteRaw: '  1000123456:black ',
      regionBucket: 'cn-sh',
      currency: 'cny',
      variantFlags: { resale: false, flash_sale: false },
    });
    expect(k1?.parityKey).toHaveLength(32);
    expect(k1?.parityKey).toBe(k2?.parityKey);
  });

  it('produces distinct parity_key when compatibility dimensions differ', async () => {
    const base = await computeParityKey({
      merchant: 'ctrip',
      skuOrRouteRaw: 'SHA-PEK:20261224:CA1234:economy:one_way:with_bag',
      regionBucket: 'CN-SH',
      currency: 'CNY',
      variantFlags: { bundled: false },
    });
    const noBag = await computeParityKey({
      merchant: 'ctrip',
      skuOrRouteRaw: 'SHA-PEK:20261224:CA1234:economy:one_way:no_bag',
      regionBucket: 'CN-SH',
      currency: 'CNY',
      variantFlags: { bundled: false },
    });
    const diffCabin = await computeParityKey({
      merchant: 'ctrip',
      skuOrRouteRaw: 'SHA-PEK:20261224:CA1234:business:one_way:with_bag',
      regionBucket: 'CN-SH',
      currency: 'CNY',
      variantFlags: { bundled: false },
    });
    const diffRegion = await computeParityKey({
      merchant: 'ctrip',
      skuOrRouteRaw: 'SHA-PEK:20261224:CA1234:economy:one_way:with_bag',
      regionBucket: 'CN-BJ',
      currency: 'CNY',
      variantFlags: { bundled: false },
    });
    const diffCurrency = await computeParityKey({
      merchant: 'ctrip',
      skuOrRouteRaw: 'SHA-PEK:20261224:CA1234:economy:one_way:with_bag',
      regionBucket: 'CN-SH',
      currency: 'USD',
      variantFlags: { bundled: false },
    });
    expect(new Set([
      base?.parityKey,
      noBag?.parityKey,
      diffCabin?.parityKey,
      diffRegion?.parityKey,
      diffCurrency?.parityKey,
    ]).size).toBe(5);
  });

  it('rejects ZIP+4 / numeric street identifiers in region buckets and suppresses empty SKU', async () => {
    expect(normalizeRegionBucket('94107-1234')).toBe('GLOBAL');
    expect(normalizeRegionBucket('US-CA-SFO')).toBe('US-CA-SFO');

    const emptyObs: PriceObservation = {
      merchant: 'airbnb',
      adapterVersion: '0.1.0',
      status: 'PARTIAL',
      pageKind: 'search_card',
      displayLabel: 'Cabin',
      skuOrRouteRaw: '',
      tierFlag: 'guest',
      promoFlag: 'none',
      basePrice: { currency: 'USD', amountMinor: 18000 },
      allInPrice: { currency: 'USD', amountMinor: 18000 },
      fees: [],
      promoPromises: [],
      selectorErrors: [],
    };
    expect(await buildObservationPayload(emptyObs, 'US-CA-SFO')).toBeNull();
  });
});

describe('shared/validator — strict allow-list & math check', () => {
  const validPayload = {
    parity_key: 'a'.repeat(32),
    merchant: 'airbnb',
    region_bucket: 'US-CA-SFO',
    currency: 'USD',
    tier_flag: 'guest',
    promo_flag: 'none',
    base_price_minor: 24800,
    mandatory_fees_minor: 22700,
    tax_minor: 4000,
    discount_minor: 0,
    all_in_price_minor: 51500,
    adapter_version: '0.1.0',
  };

  it('accepts valid payload and ±1 rounding tolerance', () => {
    expect(validateObservationPayload(validPayload).ok).toBe(true);
    expect(
      validateObservationPayload({ ...validPayload, all_in_price_minor: 51501 }).ok,
    ).toBe(true);
  });

  it('rejects unknown fields with 400 and math mismatch >1 with 422', () => {
    for (const extra of ['cookie', 'email', 'user_id', 'raw_url']) {
      const res = validateObservationPayload({ ...validPayload, [extra]: 'leaked' });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(400);
        expect(res.code).toBe('UNKNOWN_FIELD');
      }
    }

    const badMath = validateObservationPayload({
      ...validPayload,
      all_in_price_minor: 51510,
    });
    expect(badMath.ok).toBe(false);
    if (!badMath.ok) {
      expect(badMath.status).toBe(422);
      expect(badMath.code).toBe('MATH_MISMATCH');
    }
  });
});

describe('shared/manifest — Ed25519 selector manifest verifier', () => {
  it('verifies authentic Ed25519 signature and rejects tampered or unsafe manifests', async () => {
    const keypair = (await crypto.subtle.generateKey(
      { name: 'Ed25519' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;

    const spki = await crypto.subtle.exportKey('spki', keypair.publicKey);
    const spkiB64 = Buffer.from(spki).toString('base64');

    const manifest = createDefaultManifest();
    const canonical = canonicalizeManifestPayload(manifest);
    const sig = await crypto.subtle.sign(
      { name: 'Ed25519' },
      keypair.privateKey,
      new TextEncoder().encode(canonical),
    );
    manifest.signature_ed25519 = Buffer.from(sig).toString('base64');

    expect(await verifySelectorManifest(manifest, spkiB64)).toBe(true);

    // Tamper selector
    const tampered = structuredClone(manifest);
    tampered.merchants.jd!.selectors['regularPrice'] = '.evil';
    expect(await verifySelectorManifest(tampered, spkiB64)).toBe(false);

    // Inject unsafe JS selector string
    const unsafe = structuredClone(manifest);
    unsafe.merchants.jd!.selectors['regularPrice'] = 'javascript:alert(1)';
    expect(await verifySelectorManifest(unsafe, spkiB64)).toBe(false);
  });
});
