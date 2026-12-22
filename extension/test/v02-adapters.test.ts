import fs from 'node:fs';
import path from 'node:path';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import {
  buildObservationPayload,
  buildProofCardData,
  computeFeeBreakdown,
  createDefaultManifest,
  MERCHANT_IDS,
  renderProofCardMarkdown,
  type MerchantId,
} from '@price-truth-checker/shared';
import { AdapterRegistry } from '../src/adapters/registry.js';
import { renderProofCardPng } from '../src/proof-canvas.js';

const FIXTURES_DIR = path.resolve(__dirname, '../../fixtures');

function loadFixture(relPath: string, urlStr: string): {
  doc: Document;
  url: URL;
  cleanup: () => void;
} {
  const html = fs.readFileSync(path.join(FIXTURES_DIR, relPath), 'utf8');
  const win = new Window({ url: urlStr });
  win.document.write(html);
  return {
    doc: win.document as unknown as Document,
    url: new URL(urlStr),
    cleanup: () => {
      void win.happyDOM.close();
    },
  };
}

describe('extension/v0.2 adapters — Temu (FR-08) & Best Buy (FR-08)', () => {
  it('has >= 24 sanitized HTML fixtures (>= 3 per merchant across all 8 merchants)', () => {
    expect(MERCHANT_IDS).toHaveLength(8);
    expect(MERCHANT_IDS).toContain('temu');
    expect(MERCHANT_IDS).toContain('bestbuy');
    let total = 0;
    for (const m of MERCHANT_IDS) {
      const files = fs
        .readdirSync(path.join(FIXTURES_DIR, m))
        .filter((f) => f.endsWith('.html'));
      expect(files.length).toBeGreaterThanOrEqual(3);
      total += files.length;
    }
    expect(total).toBeGreaterThanOrEqual(24);
  });

  it('Temu detects gamified free-gift wheel & conditional threshold fine print (PROMO_CONDITIONAL)', async () => {
    const registry = new AdapterRegistry();
    const f1 = loadFixture(
      'temu/01-checkout-free-gift-wheel.html',
      'https://www.temu.com/checkout?goods_id=601099234567&utm_source=social&aff_id=bad',
    );
    const f2 = loadFixture(
      'temu/02-cart-conditional-threshold.html',
      'https://www.temu.com/cart?refer=campaign',
    );
    try {
      const before = f1.doc.body.innerHTML;
      const res1 = registry.run(f1.doc, f1.url);
      expect(f1.doc.body.innerHTML).toBe(before); // zero DOM mutation
      expect(res1.status).toBe('OK');
      expect(res1.cleanUrl).toBe('https://www.temu.com/checkout?goods_id=601099234567');

      const obs1 = res1.observations[0]!;
      expect(obs1.merchant).toBe('temu');
      expect(obs1.promoFlag).toBe('promo_conditional');
      expect(obs1.meta?.promoConditionalFlag).toBe(true);
      expect(obs1.meta?.promoConditionCode).toBe('PROMO_CONDITIONAL');
      expect(obs1.meta?.promoGiftCount).toBe(8);
      expect(obs1.meta?.promoThresholdMinor).toBe(6000);
      expect(obs1.meta?.promoEligibilityFinePrint).toContain('New app users only');
      expect(obs1.promoPromises).toHaveLength(1);

      const b1 = computeFeeBreakdown(
        obs1.basePrice.amountMinor,
        obs1.allInPrice.amountMinor,
        obs1.fees,
      );
      expect(b1.baseMinor).toBe(3490);
      expect(b1.mandatoryFeesMinor).toBe(399);
      expect(b1.taxMinor).toBe(280);
      expect(b1.allInMinor).toBe(4169);
      expect(b1.reconcilesWithinOneUnit).toBe(true);

      const built1 = await buildObservationPayload(obs1, 'US-CA-SFO');
      expect(built1?.payload.merchant).toBe('temu');
      expect(built1?.payload.promo_flag).toBe('promo_conditional');
      expect(Object.keys(built1!.payload)).toHaveLength(12);

      const res2 = registry.run(f2.doc, f2.url);
      const obs2 = res2.observations[0]!;
      expect(obs2.promoFlag).toBe('promo_conditional');
      expect(obs2.meta?.promoThresholdMinor).toBe(4000);
      expect(obs2.meta?.promoGiftCount).toBe(3);
      const b2 = computeFeeBreakdown(
        obs2.basePrice.amountMinor,
        obs2.allInPrice.amountMinor,
        obs2.fees,
      );
      expect(b2.discountMinor).toBe(500);
      expect(b2.allInMinor).toBe(2649);
      expect(b2.reconcilesWithinOneUnit).toBe(true);
    } finally {
      f1.cleanup();
      f2.cleanup();
    }
  });

  it('Best Buy extracts membership-gated pricing & price-match checklist into Proof Card', async () => {
    const registry = new AdapterRegistry();
    const f1 = loadFixture(
      'bestbuy/01-product-member-gated.html',
      'https://www.bestbuy.com/site/headphones/6543210.p?skuId=6543210&utm_source=email',
    );
    const f2 = loadFixture(
      'bestbuy/02-checkout-reprice-policy.html',
      'https://www.bestbuy.com/checkout?skuId=6599887',
    );
    try {
      const before = f1.doc.body.innerHTML;
      const res1 = registry.run(f1.doc, f1.url);
      expect(f1.doc.body.innerHTML).toBe(before);
      expect(res1.status).toBe('OK');
      expect(res1.cleanUrl).toBe('https://www.bestbuy.com/site/headphones/6543210.p?skuId=6543210');

      const obs1 = res1.observations[0]!;
      expect(obs1.merchant).toBe('bestbuy');
      expect(obs1.tierFlag).toBe('member_paid');
      expect(obs1.meta?.regularPriceMinor).toBe(34999);
      expect(obs1.meta?.memberPlusPriceMinor).toBe(29999);
      expect(obs1.meta?.memberTotalPriceMinor).toBe(28999);
      expect(obs1.allInPrice.amountMinor).toBe(32399);
      const b1 = computeFeeBreakdown(
        obs1.basePrice.amountMinor,
        obs1.allInPrice.amountMinor,
        obs1.fees,
      );
      expect(b1.reconcilesWithinOneUnit).toBe(true);

      const checklist1 = obs1.meta?.priceMatchChecklist ?? [];
      expect(checklist1.some((c) => c.code === 'competitor_match' && c.eligible === true)).toBe(true);
      expect(checklist1.some((c) => c.code === 'member_gate')).toBe(true);
      expect(checklist1.some((c) => c.code === 'exclusions' && c.eligible === false)).toBe(true);

      // Export Proof Card with Best Buy policy notes
      const card = await buildProofCardData({
        locale: 'en',
        merchant: 'bestbuy',
        itemLabel: obs1.displayLabel,
        skuOrRouteHint: obs1.skuOrRouteRaw,
        regionBucket: 'US-MN-MSP',
        currency: 'USD',
        parityKeyPrefix: 'deadbeef1234',
        extensionVersion: '0.2.0',
        capturedAtIso: '2026-12-22T06:00:00.000Z',
        sourceKind: 'local_guest_snapshot',
        baseline: {
          label: 'My Best Buy Plus',
          tierLabel: 'member_paid',
          baseMinor: 29999,
          mandatoryFeesMinor: 0,
          taxMinor: 2400,
          discountMinor: 0,
          optionalTipMinor: 0,
          optionalAddonMinor: 0,
          allInMinor: 32399,
        },
        current: {
          label: 'Standard Guest',
          tierLabel: 'guest',
          baseMinor: 34999,
          mandatoryFeesMinor: 0,
          taxMinor: 2400,
          discountMinor: 0,
          optionalTipMinor: 0,
          optionalAddonMinor: 0,
          allInMinor: 37399,
        },
        policyNotes: checklist1.map((i) => `${i.label}: ${i.detail}`),
        redactions: {
          maskSku: true,
          maskDateAndRoute: false,
          maskStoreName: false,
          maskRegion: false,
        },
      });
      const md = renderProofCardMarkdown(card);
      expect(md).toContain('Best Buy');
      expect(md).toContain('Policy & Eligibility Notes');
      expect(md).toContain('60-day price-match');
      const png = await renderProofCardPng(card, 'portrait');
      expect(png.plan.ops.some((o) => o.text.includes('Competitor Price-Match'))).toBe(true);

      const obs2 = registry.run(f2.doc, f2.url).observations[0]!;
      expect(obs2.tierFlag).toBe('guest');
      expect(obs2.meta?.priceMatchChecklist?.some((c) => c.code === 'order_reprice' && c.eligible === false)).toBe(true);
      const b2 = computeFeeBreakdown(
        obs2.basePrice.amountMinor,
        obs2.allInPrice.amountMinor,
        obs2.fees,
      );
      expect(b2.discountMinor).toBe(2000);
      expect(b2.allInMinor).toBe(51999);
      expect(b2.reconcilesWithinOneUnit).toBe(true);
    } finally {
      f1.cleanup();
      f2.cleanup();
    }
  });

  it('broken Temu & Best Buy fixtures degrade gracefully, trip circuit breaker, and respect kill-switch', () => {
    const cases: Array<[string, string, MerchantId]> = [
      ['temu/03-broken-selectors.html', 'https://www.temu.com/checkout', 'temu'],
      ['bestbuy/03-broken-selectors.html', 'https://www.bestbuy.com/site/item/6543210.p', 'bestbuy'],
    ];
    for (const [fixture, urlStr, merchant] of cases) {
      const registry = new AdapterRegistry();
      const { doc, url, cleanup } = loadFixture(fixture, urlStr);
      try {
        const res = registry.run(doc, url);
        expect(res.merchant).toBe(merchant);
        expect(res.status).toBe('DEGRADED');
        registry.run(doc, url);
        registry.run(doc, url);
        expect(registry.run(doc, url).errors).toContain('circuit_breaker_open');

        const manifest = createDefaultManifest();
        manifest.merchants[merchant]!.enabled = false;
        registry.setManifest(manifest);
        expect(registry.run(doc, url).status).toBe('DISABLED');
      } finally {
        cleanup();
      }
    }
  });
});
