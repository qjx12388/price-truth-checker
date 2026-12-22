import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildAntiDifferencingIndexSnapshot,
  buildProofCardData,
  buildProofCardRenderPlan,
  formatWeeklyIndexCsv,
  renderProofCardPng,
  toSampleTier,
  verifySupporterToken,
  WEEKLY_INDEX_CSV_HEADER,
  type PublicIndexBrandSummary,
} from '../src/index.js';
import { signSupporterToken } from '../../scripts/issue-supporter-token.js';

function makeSummary(
  overrides: Partial<PublicIndexBrandSummary> = {},
): PublicIndexBrandSummary {
  return {
    merchant: 'temu',
    currency: 'USD',
    sample_count: 37,
    guest_sample_count: 25,
    member_sample_count: 12,
    comparable_pairs_count: 12,
    median_markup_pct: 23.46,
    median_mandatory_fee_pct: 11.14,
    member_vs_guest_gap_rate_pct: 41.66,
    promo_conditional_rate_pct: 66.67,
    ...overrides,
  };
}

describe('v1.0 D10-A1 — anti-differencing index export & sample tiers', () => {
  it('buckets sample counts strictly enforcing k >= 30', () => {
    expect(toSampleTier(0)).toBeNull();
    expect(toSampleTier(12)).toBeNull();
    expect(toSampleTier(29)).toBeNull();
    expect(toSampleTier(Number.NaN)).toBeNull();
    expect(toSampleTier(30)).toBe('30-99');
    expect(toSampleTier(99)).toBe('30-99');
    expect(toSampleTier(100)).toBe('100-499');
    expect(toSampleTier(499)).toBe('100-499');
    expect(toSampleTier(500)).toBe('500+');
    expect(toSampleTier(2400)).toBe('500+');
  });

  it('drops n=29, includes n=30, rounds pct to 0.1%, and strips exact counts/parity_keys', () => {
    const snapshot = buildAntiDifferencingIndexSnapshot(
      [
        makeSummary({ merchant: 'bestbuy', sample_count: 29 }),
        makeSummary({ merchant: 'temu', sample_count: 30, member_vs_guest_gap_rate_pct: null }),
        makeSummary({ merchant: 'jd', currency: 'CNY', sample_count: 142 }),
        makeSummary({ merchant: 'airbnb', sample_count: 512 }),
      ],
      '2026-12-22T08:00:00.000Z',
    );

    expect(snapshot.schema_version).toBe(2);
    expect(snapshot.min_k_anonymity).toBe(30);
    expect(snapshot.week_label).toBe('2026-W52');
    expect(snapshot.rows.map((r) => `${r.merchant}:${r.sample_tier}`)).toEqual([
      'airbnb:500+',
      'jd:100-499',
      'temu:30-99',
    ]);
    for (const row of snapshot.rows) {
      expect(row).not.toHaveProperty('sample_count');
      expect(row).not.toHaveProperty('guest_sample_count');
      expect(row).not.toHaveProperty('member_sample_count');
      expect(row).not.toHaveProperty('comparable_pairs_count');
      expect(row).not.toHaveProperty('parity_key');
    }

    const csv = formatWeeklyIndexCsv(snapshot);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe(WEEKLY_INDEX_CSV_HEADER);
    expect(lines).toHaveLength(4);
    expect(csv).not.toContain('bestbuy');
    expect(csv).not.toContain(',142,');
    expect(csv).not.toContain(',512,');
    expect(csv).toContain('2026-W52,2026-12-22T08:00:00.000Z,temu,USD,30-99,23.5,11.1,,66.7');
    expect(csv).toContain('2026-W52,2026-12-22T08:00:00.000Z,jd,CNY,100-499,23.5,11.1,41.7,66.7');
  });
});

describe('v1.0 D10-A2 — offline Ed25519 Supporter Token & Proof Card themes', () => {
  it('verifies key A, rotates to key B, rejects expiry/tamper/extra PII fields', async () => {
    const keyA = crypto.generateKeyPairSync('ed25519');
    const keyB = crypto.generateKeyPairSync('ed25519');
    const pubA = keyA.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    const pubB = keyB.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    const ring: [string, string] = [pubA, pubB];
    const now = new Date('2026-12-22T00:00:00Z');

    const tokA = await signSupporterToken({ tier: 'supporter', exp_yyyymm: 202612 }, keyA.privateKey, now);
    expect(await verifySupporterToken(tokA.token, ring, now)).toEqual({
      ok: true,
      payload: { tier: 'supporter', exp_yyyymm: 202612 },
      matchedKeyIndex: 0,
    });

    const tokB = await signSupporterToken({ tier: 'supporter', exp_yyyymm: 202706 }, keyB.privateKey, now);
    expect(await verifySupporterToken(tokB.token, ring, now)).toEqual({
      ok: true,
      payload: { tier: 'supporter', exp_yyyymm: 202706 },
      matchedKeyIndex: 1,
    });

    const expired = await signSupporterToken({ tier: 'supporter', exp_yyyymm: 202611 }, keyA.privateKey);
    expect(await verifySupporterToken(expired.token, ring, now)).toEqual({
      ok: false,
      reason: 'expired',
    });

    // Empty ring
    expect(await verifySupporterToken(tokB.token, ['', ''], now)).toEqual({
      ok: false,
      reason: 'empty_key_ring',
    });

    // Tampered signature (flip first char to mutate an actual signature byte)
    const parts = tokB.token.split('.');
    const flippedFirst = parts[2]![0] === 'A' ? 'B' : 'A';
    const badSig = `${parts[0]}.${parts[1]}.${flippedFirst}${parts[2]!.slice(1)}`;
    expect(await verifySupporterToken(badSig, ring, now)).toEqual({
      ok: false,
      reason: 'invalid_signature',
    });

    // Reject extra PII fields even when validly signed manually
    const piiJson = JSON.stringify({
      tier: 'supporter',
      exp_yyyymm: 202712,
      email: 'user@example.com',
      customer_id: 'cus_123',
    });
    const piiB64 = Buffer.from(piiJson, 'utf8').toString('base64url');
    const piiSig = crypto
      .sign(null, Buffer.from(`PTS1.${piiB64}`, 'utf8'), keyA.privateKey)
      .toString('base64url');
    const piiRes = await verifySupporterToken(`PTS1.${piiB64}.${piiSig}`, ring, now);
    expect(piiRes.ok).toBe(false);
    if (!piiRes.ok) {
      expect(piiRes.reason).toBe('pii_field_rejected');
      expect(piiRes.extraFields).toEqual(['email', 'customer_id']);
    }

    // Invalid format and invalid month
    expect((await verifySupporterToken('BAD.TOKEN', ring, now)).ok).toBe(false);
    const badMonthB64 = Buffer.from(
      JSON.stringify({ tier: 'supporter', exp_yyyymm: 202713 }),
      'utf8',
    ).toString('base64url');
    expect(
      await verifySupporterToken(`PTS1.${badMonthB64}.${parts[2]}`, ring, now),
    ).toEqual({
      ok: false,
      reason: 'invalid_payload',
    });
  });

  it('renders distinct standard, dark, and compact Proof Card PNGs with valid dimensions', async () => {
    const card = await buildProofCardData({
      locale: 'en',
      merchant: 'airbnb',
      itemLabel: 'Downtown Loft',
      skuOrRouteHint: 'room-123456',
      currency: 'USD',
      parityKeyPrefix: 'abcdef123456',
      extensionVersion: '1.0.0',
      capturedAtIso: '2026-12-22T05:00:00.000Z',
      sourceKind: 'drip_fee_xray',
      baseline: {
        label: 'Base',
        tierLabel: 'guest',
        baseMinor: 20000,
        mandatoryFeesMinor: 0,
        taxMinor: 0,
        discountMinor: 0,
        optionalTipMinor: 0,
        optionalAddonMinor: 0,
        allInMinor: 20000,
      },
      current: {
        label: 'All-In',
        tierLabel: 'guest',
        baseMinor: 20000,
        mandatoryFeesMinor: 5000,
        taxMinor: 2500,
        discountMinor: 0,
        optionalTipMinor: 0,
        optionalAddonMinor: 0,
        allInMinor: 27500,
      },
      redactions: {
        maskSku: true,
        maskDateAndRoute: false,
        maskStoreName: false,
        maskRegion: false,
      },
    });

    const std = buildProofCardRenderPlan(card, 'landscape', 'standard');
    const dark = buildProofCardRenderPlan(card, 'landscape', 'dark');
    const compact = buildProofCardRenderPlan(card, 'landscape', 'compact');

    expect(std.theme).toBe('standard');
    expect(dark.theme).toBe('dark');
    expect(compact.theme).toBe('compact');
    expect(new Set([std.background, dark.background, compact.background]).size).toBe(3);

    const stdPng = await renderProofCardPng(card, 'landscape', 'standard');
    const darkPng = await renderProofCardPng(card, 'landscape', 'dark');
    const compactPng = await renderProofCardPng(card, 'portrait', 'compact');

    expect(Buffer.from(stdPng.bytes).equals(Buffer.from(darkPng.bytes))).toBe(false);
    const dv = new DataView(compactPng.bytes.buffer, compactPng.bytes.byteOffset, compactPng.bytes.byteLength);
    expect(dv.getUint32(16, false)).toBe(1080);
    expect(dv.getUint32(20, false)).toBe(1350);
    expect(compactPng.plan.ops.some((o) => o.text.includes('COMPACT'))).toBe(true);
    const allText = compactPng.plan.ops.map((o) => o.text).join(' ');
    expect(allText).not.toContain('room-123456');
    expect(allText).toContain('ID: ****3456');
  });
});
