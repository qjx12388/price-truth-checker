import { describe, expect, it, vi } from 'vitest';
import {
  buildProofCardData,
  PROOF_CARD_PRESETS,
  renderProofCardMarkdown,
  sha256Hex,
} from '@price-truth-checker/shared';
import {
  DEFAULT_PARITY_SETTINGS,
  HEALTH_DEDUPE_WINDOW_MS,
  mapSelectorErrorsToHealthCode,
  openCleanCompareWindow,
  ParityClient,
} from '../src/parity-client.js';
import { renderProofCardPng } from '../src/proof-canvas.js';

const SAMPLE_PAYLOAD = {
  parity_key: 'b'.repeat(32),
  merchant: 'jd' as const,
  region_bucket: 'CN-SH',
  currency: 'CNY',
  tier_flag: 'member_paid' as const,
  promo_flag: 'none' as const,
  base_price_minor: 35200,
  mandatory_fees_minor: 0,
  tax_minor: 0,
  discount_minor: 0,
  all_in_price_minor: 35200,
  adapter_version: '0.1.0',
};

describe('extension/parity-client — zero-byte opt-out & incognito fallback', () => {
  it('emits 0 outbound HTTP bytes in opt-out mode and 0 POST bytes in lookup-only mode', async () => {
    const mockFetch = vi.fn<typeof fetch>();
    const client = new ParityClient(mockFetch);

    // Opt-out (default): 0 network calls
    expect(await client.lookup('b'.repeat(32), 'CNY', DEFAULT_PARITY_SETTINGS)).toBeNull();
    expect(await client.submit(SAMPLE_PAYLOAD, DEFAULT_PARITY_SETTINGS)).toEqual({
      sent: false,
      reason: 'opted_out',
    });
    expect(mockFetch).not.toHaveBeenCalled();

    // Lookup-only: POST blocked
    const lookupOnly = {
      ...DEFAULT_PARITY_SETTINGS,
      communityOptIn: true,
      shareObservations: false,
    };
    expect(await client.submit(SAMPLE_PAYLOAD, lookupOnly)).toEqual({
      sent: false,
      reason: 'lookup_only',
    });
    expect(mockFetch).not.toHaveBeenCalled();

    // Opt-in + share: exact 12-field allow-list, omit credentials & referrer
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ accepted: true, bucket_sample_count: 1 }), {
        status: 202,
      }),
    );
    const res = await client.submit(SAMPLE_PAYLOAD, {
      ...lookupOnly,
      shareObservations: true,
    });
    expect(res).toEqual({
      sent: true,
      accepted: true,
      status: 202,
      bucketSampleCount: 1,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const init = mockFetch.mock.calls[0]?.[1];
    expect(init?.credentials).toBe('omit');
    expect(init?.referrerPolicy).toBe('no-referrer');
    expect(Object.keys(JSON.parse(String(init?.body)))).toHaveLength(12);
  });

  it('falls back cleanly to copy_clean_url when incognito permission is absent', async () => {
    const outcome = await openCleanCompareWindow('https://item.jd.com/10008899.html');
    expect(outcome).toEqual({
      opened: false,
      fallback: 'copy_clean_url',
      cleanUrl: 'https://item.jd.com/10008899.html',
    });
  });

  it('keeps shareAdapterHealth OFF by default (0 bytes) and deduplicates 6h per (merchant, status)', async () => {
    const mockFetch = vi.fn<typeof fetch>();
    const client = new ParityClient(mockFetch);

    expect(DEFAULT_PARITY_SETTINGS.shareAdapterHealth).toBe(false);
    const evt = {
      merchant: 'jd' as const,
      adapter_version: '0.3.0',
      status: 'DEGRADED' as const,
      error_code: mapSelectorErrorsToHealthCode('DEGRADED', ['missing_total']),
    };

    // Default OFF: strictly 0 bytes
    expect(await client.submitHealthEvent(evt, DEFAULT_PARITY_SETTINGS, 1_000)).toEqual({
      sent: false,
      reason: 'opted_out',
    });
    expect(mockFetch).not.toHaveBeenCalled();

    const optedInHealth = {
      ...DEFAULT_PARITY_SETTINGS,
      shareAdapterHealth: true,
    };
    mockFetch.mockImplementation(
      async () => new Response(JSON.stringify({ accepted: true }), { status: 202 }),
    );
    expect(await client.submitHealthEvent(evt, optedInHealth, 1_000)).toEqual({
      sent: true,
      accepted: true,
      status: 202,
    });
    // Deduped within 6h window
    expect(
      await client.submitHealthEvent(evt, optedInHealth, 1_000 + 60_000),
    ).toEqual({
      sent: false,
      reason: 'deduped',
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const init = mockFetch.mock.calls[0]?.[1];
    expect(init?.credentials).toBe('omit');
    expect(init?.referrerPolicy).toBe('no-referrer');
    expect(Object.keys(JSON.parse(String(init?.body))).sort()).toEqual([
      'adapter_version',
      'error_code',
      'merchant',
      'status',
    ]);

    // After 6h window elapses, sends again
    expect(
      await client.submitHealthEvent(evt, optedInHealth, 1_000 + HEALTH_DEDUPE_WINDOW_MS),
    ).toEqual({
      sent: true,
      accepted: true,
      status: 202,
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(PROOF_CARD_PRESETS.landscape.width).toBe(1200);
    expect(PROOF_CARD_PRESETS.landscape.height).toBe(675);
    expect(PROOF_CARD_PRESETS.portrait.width).toBe(1080);
    expect(PROOF_CARD_PRESETS.portrait.height).toBe(1350);
  });
});

describe('extension/proof-card — EN + zh-CN, redactions, PNG & SHA-256 integrity', () => {
  it('masks sensitive substrings across Markdown and Canvas ops and verifies PNG bytes & digest', async () => {
    const baseInput = {
      locale: 'zh-CN' as const,
      merchant: 'ctrip' as const,
      itemLabel: '国航 CA1234 SHA→PEK 经济舱全价含托运超长标题测试用于检验文本溢出保护机制',
      skuOrRouteHint: 'SHA-PEK-9876543210',
      travelOrCheckDate: '2026-12-24',
      regionBucket: 'CN-SH',
      currency: 'CNY',
      parityKeyPrefix: 'abcdef123456',
      extensionVersion: '0.1.0',
      capturedAtIso: '2026-12-22T05:00:00.000Z',
      sourceKind: 'community_baseline' as const,
      sampleCount: 7,
      baseline: {
        label: '官方直连基线',
        tierLabel: 'direct_official',
        baseMinor: 50000,
        mandatoryFeesMinor: 0,
        taxMinor: 10000,
        discountMinor: 0,
        optionalTipMinor: 0,
        optionalAddonMinor: 0,
        allInMinor: 60000,
      },
      current: {
        label: '携程当前报价',
        tierLabel: 'member_paid',
        baseMinor: 72000,
        mandatoryFeesMinor: 0,
        taxMinor: 10000,
        discountMinor: 0,
        optionalTipMinor: 0,
        optionalAddonMinor: 0,
        allInMinor: 82000,
      },
      redactions: {
        maskSku: true,
        maskDateAndRoute: true,
        maskStoreName: true,
        maskRegion: true,
      },
    };

    const card = await buildProofCardData(baseInput);
    const md = renderProofCardMarkdown(card);

    // Every redacted substring must be absent from Markdown
    expect(md).not.toContain('9876543210');
    expect(md).not.toContain('2026-12-24');
    expect(md).not.toContain('CN-SH');
    expect(md).not.toContain('经济舱全价含托运');
    expect(md).toContain('12315');
    expect(md).toContain('+¥220.00');

    // Render landscape PNG & verify draw ops contain zero redacted substrings
    const start = performance.now();
    const { bytes, plan } = await renderProofCardPng(card, 'landscape');
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(400);

    const renderedText = plan.ops.map((o) => o.text).join('\n');
    expect(renderedText).not.toContain('9876543210');
    expect(renderedText).not.toContain('2026-12-24');
    expect(renderedText).not.toContain('CN-SH');
    expect(renderedText).not.toContain('经济舱全价含托运');

    // Verify valid PNG magic header & dimensions (1200x675) & zero eXIf chunk
    expect(Array.from(bytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(16, false)).toBe(1200);
    expect(view.getUint32(20, false)).toBe(675);
    expect(Buffer.from(bytes).includes(Buffer.from('eXIf'))).toBe(false);

    // Verify deterministic SHA-256 integrity digest
    const expectedDigest = await sha256Hex(
      JSON.stringify({
        v: 1,
        locale: card.locale,
        merchant: card.merchant,
        itemLabel: card.itemLabel,
        skuOrRouteDisplay: card.skuOrRouteDisplay,
        dateDisplay: card.dateDisplay,
        regionDisplay: card.regionDisplay,
        currency: card.currency,
        parityKeyPrefix: card.parityKeyPrefix,
        extensionVersion: card.extensionVersion,
        capturedAtIso: card.capturedAtIso,
        sourceKind: card.sourceKind,
        sampleCount: card.sampleCount ?? 0,
        baseline: card.baseline,
        current: card.current,
        deltaMinor: card.deltaMinor,
        deltaBps: card.deltaBps,
        promoPromise: null,
        redactions: card.redactions,
      }),
    );
    expect(card.sha256Digest).toBe(expectedDigest);

    // Verify English portrait layout (1080x1350)
    const enCard = await buildProofCardData({
      ...baseInput,
      locale: 'en',
      itemLabel: 'Long Stay Loft — Verified Example Listing',
      redactions: {
        maskSku: false,
        maskDateAndRoute: false,
        maskStoreName: false,
        maskRegion: false,
      },
    });
    const enMd = renderProofCardMarkdown(enCard);
    expect(enMd).toContain('Price Truth Proof Card');
    expect(enMd).toContain('Long Stay Loft');
    const portrait = await renderProofCardPng(enCard, 'portrait');
    const pView = new DataView(
      portrait.bytes.buffer,
      portrait.bytes.byteOffset,
      portrait.bytes.byteLength,
    );
    expect(pView.getUint32(16, false)).toBe(1080);
    expect(pView.getUint32(20, false)).toBe(1350);
  });
});
