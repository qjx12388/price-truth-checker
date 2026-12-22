import fs from 'node:fs';
import path from 'node:path';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import {
  buildObservationPayload,
  computeFeeBreakdown,
  computeParityKey,
  createDefaultManifest,
  deriveVariantFlags,
  type MerchantId,
} from '@price-truth-checker/shared';
import { AdapterRegistry } from '../src/adapters/registry.js';
import { PromoPromiseStore } from '../src/promo-store.js';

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

describe('extension/adapters — 18 sanitized HTML fixtures across 6 merchants', () => {
  it('has >= 15 fixtures (>= 3 per merchant)', () => {
    const merchants: MerchantId[] = [
      'airbnb',
      'instacart',
      'doordash',
      'ticketmaster',
      'jd',
      'ctrip',
    ];
    let total = 0;
    for (const m of merchants) {
      const files = fs
        .readdirSync(path.join(FIXTURES_DIR, m))
        .filter((f) => f.endsWith('.html'));
      expect(files.length).toBeGreaterThanOrEqual(3);
      total += files.length;
    }
    expect(total).toBeGreaterThanOrEqual(15);
  });

  it('Airbnb listing parses exact drip-fee delta with zero DOM mutation', () => {
    const registry = new AdapterRegistry();
    const { doc, url, cleanup } = loadFixture(
      'airbnb/01-room-standard.html',
      'https://www.airbnb.com/rooms/123456?check_in=2026-12-24&check_out=2026-12-27&adults=2&utm_source=leak',
    );
    try {
      const before = doc.body.innerHTML;
      const result = registry.run(doc, url);
      expect(doc.body.innerHTML).toBe(before); // zero DOM mutation
      expect(result.status).toBe('OK');
      expect(result.cleanUrl).not.toContain('utm_source');
      const obs = result.observations[0]!;
      const b = computeFeeBreakdown(
        obs.basePrice.amountMinor,
        obs.allInPrice.amountMinor,
        obs.fees,
      );
      expect(b.baseMinor).toBe(24800);
      expect(b.mandatoryFeesMinor).toBe(22700);
      expect(b.taxMinor).toBe(4000);
      expect(b.allInMinor).toBe(51500);
      expect(b.feeDeltaMinor).toBe(26700);
      expect(b.reconcilesWithinOneUnit).toBe(true);
    } finally {
      cleanup();
    }
  });

  it('Airbnb search cards respect native total mode & never fabricate missing fees', () => {
    const registry = new AdapterRegistry();
    const { doc, url, cleanup } = loadFixture(
      'airbnb/02-search-cards-mixed.html',
      'https://www.airbnb.com/s/San-Francisco/homes?check_in=2026-12-24&check_out=2026-12-27&adults=2',
    );
    try {
      const result = registry.run(doc, url);
      expect(result.observations).toHaveLength(2);
      const withTotal = result.observations[0]!;
      expect(withTotal.status).toBe('OK');
      expect(withTotal.allInPrice.amountMinor).toBe(51500);
      expect(withTotal.meta?.nativeTotalBeforeTaxes).toBe(true);

      const withoutTotal = result.observations[1]!;
      expect(withoutTotal.status).toBe('PARTIAL');
      expect(withoutTotal.meta?.missingFeeDetails).toBe(true);
      expect(withoutTotal.allInPrice.amountMinor).toBe(18000);
      expect(withoutTotal.skuOrRouteRaw).toBe('');
    } finally {
      cleanup();
    }
  });

  it('Instacart isolates tips from mandatory platform fees & reconciles promo cart', () => {
    const registry = new AdapterRegistry();
    const std = loadFixture(
      'instacart/01-checkout-standard.html',
      'https://www.instacart.com/store/checkout_v3?utm_source=test',
    );
    try {
      const result = registry.run(std.doc, std.url);
      expect(result.status).toBe('OK');
      const obs = result.observations[0]!;
      const b = computeFeeBreakdown(
        obs.basePrice.amountMinor,
        obs.allInPrice.amountMinor,
        obs.fees,
      );
      expect(b.baseMinor).toBe(6000);
      expect(b.mandatoryFeesMinor).toBe(1349); // 399 + 550 + 400
      expect(b.taxMinor).toBe(251);
      expect(b.optionalTipMinor).toBe(900);
      expect(b.allInMinor).toBe(7600); // $85 total - $9 optional tip
      expect(b.reconcilesWithinOneUnit).toBe(true);
      expect(obs.meta?.itemMarkupFlag).toBe(true);
    } finally {
      std.cleanup();
    }

    const promo = loadFixture(
      'instacart/02-cart-promo-discount.html',
      'https://www.instacart.com/store/cart',
    );
    try {
      const obs = registry.run(promo.doc, promo.url).observations[0]!;
      const b = computeFeeBreakdown(
        obs.basePrice.amountMinor,
        obs.allInPrice.amountMinor,
        obs.fees,
      );
      expect(b.discountMinor).toBe(500);
      expect(b.mandatoryFeesMinor).toBe(1224); // 399 + 425 + 200 + 200
      expect(b.allInMinor).toBe(3900);
      expect(b.reconcilesWithinOneUnit).toBe(true);
    } finally {
      promo.cleanup();
    }
  });

  it('DoorDash extracts promo promise banners and persists locally for 30 days', async () => {
    const registry = new AdapterRegistry();
    const f1 = loadFixture(
      'doordash/01-checkout-standard.html',
      'https://www.doordash.com/consumer/checkout/',
    );
    try {
      const obs = registry.run(f1.doc, f1.url).observations[0]!;
      expect(obs.promoPromises).toHaveLength(1);
      expect(obs.promoPromises[0]!.text).toContain('$10 credit back');
      expect(obs.promoPromises[0]!.finePrint).toContain('14 days');

      const map = new Map<string, unknown>();
      let now = 1_700_000_000_000;
      const store = new PromoPromiseStore(
        {
          async get(k) {
            return map.get(k);
          },
          async set(k, v) {
            map.set(k, v);
          },
        },
        () => now,
      );
      await store.save({
        merchant: 'doordash',
        storeLabel: obs.displayLabel,
        promo: obs.promoPromises[0]!,
        currency: 'USD',
        subtotalMinor: obs.basePrice.amountMinor,
      });
      expect(await store.list()).toHaveLength(1);
      // Advance 31 days -> expired
      now += 31 * 24 * 60 * 60 * 1000;
      expect(await store.list()).toHaveLength(0);
    } finally {
      f1.cleanup();
    }

    const f2 = loadFixture(
      'doordash/02-cart-promo-credit.html',
      'https://www.doordash.com/store/corner-cafe',
    );
    try {
      const obs = registry.run(f2.doc, f2.url).observations[0]!;
      expect(obs.promoFlag).toBe('coupon_applied');
      expect(obs.allInPrice.amountMinor).toBe(4000); // $46 total - $6 tip
      expect(obs.promoPromises[0]!.text).toContain('promo credit');
    } finally {
      f2.cleanup();
    }
  });

  it('Ticketmaster separates primary vs Verified Resale & dynamic flag', () => {
    const registry = new AdapterRegistry();
    const f1 = loadFixture(
      'ticketmaster/01-primary-checkout.html',
      'https://www.ticketmaster.com/checkout?event_id=EV9988&utm_source=email',
    );
    const f2 = loadFixture(
      'ticketmaster/02-resale-dynamic.html',
      'https://www.ticketmaster.com/event/EV9988?utm_medium=cpc',
    );
    try {
      const obs1 = registry.run(f1.doc, f1.url).observations[0]!;
      expect(obs1.promoFlag).toBe('none');
      expect(obs1.meta?.itemCount).toBe(2);
      const b1 = computeFeeBreakdown(
        obs1.basePrice.amountMinor,
        obs1.allInPrice.amountMinor,
        obs1.fees,
      );
      expect(b1.mandatoryFeesMinor).toBe(7550); // 1200 + 5800 + 550
      expect(b1.reconcilesWithinOneUnit).toBe(true);

      const obs2 = registry.run(f2.doc, f2.url).observations[0]!;
      expect(obs2.promoFlag).toBe('resale');
      expect(obs2.meta?.dynamicPricing).toBe(true);
      expect(obs2.skuOrRouteRaw).toContain(':resale');
    } finally {
      f1.cleanup();
      f2.cleanup();
    }
  });

  it('JD audits PLUS higher-than-regular, flash sales, locked coupons, and clean URLs', async () => {
    const registry = new AdapterRegistry();
    const f1 = loadFixture(
      'jd/01-sku-plus-standard.html',
      'https://item.jd.com/10008899.html?utm_source=x&cu=y&refer=z&union_id=123',
    );
    const f2 = loadFixture(
      'jd/02-sku-flash-sale-locked-coupons.html',
      'https://item.jd.com/10008899.html',
    );
    try {
      const res1 = registry.run(f1.doc, f1.url);
      expect(res1.cleanUrl).toBe('https://item.jd.com/10008899.html');
      const obs1 = res1.observations[0]!;
      expect(obs1.tierFlag).toBe('member_paid');
      expect(obs1.meta?.plusPriceMinor).toBe(35200);
      expect(obs1.meta?.regularPriceMinor).toBe(29900);
      expect(obs1.meta?.couponAudit?.some((c) => c.kind === 'locked' && !c.eligible)).toBe(true);

      const obs2 = registry.run(f2.doc, f2.url).observations[0]!;
      expect(obs2.promoFlag).toBe('flash_sale');
      expect(obs2.meta?.couponAudit?.some((c) => c.label.includes('擦肩而过') && !c.eligible)).toBe(true);

      const k1 = await computeParityKey({
        merchant: 'jd',
        skuOrRouteRaw: obs1.skuOrRouteRaw,
        regionBucket: 'CN-SH',
        currency: 'CNY',
        variantFlags: deriveVariantFlags(obs1),
      });
      const k2 = await computeParityKey({
        merchant: 'jd',
        skuOrRouteRaw: obs2.skuOrRouteRaw,
        regionBucket: 'CN-SH',
        currency: 'CNY',
        variantFlags: deriveVariantFlags(obs2),
      });
      expect(k1?.parityKey).not.toBe(k2?.parityKey);
    } finally {
      f1.cleanup();
      f2.cleanup();
    }
  });

  it('Ctrip splits pre-checked add-ons and emits clean non-affiliate direct airline prompt', async () => {
    const registry = new AdapterRegistry();
    const f1 = loadFixture(
      'ctrip/01-flight-standard.html',
      'https://flights.ctrip.com/online/book?dcity=SHA&acity=PEK&depdate=2026-12-24&aff_id=evil',
    );
    const f2 = loadFixture(
      'ctrip/02-flight-roundtrip-baggage.html',
      'https://www.trip.com/flights/booking?dcity=PVG&acity=CAN&depdate=2026-12-28',
    );
    try {
      const res1 = registry.run(f1.doc, f1.url);
      expect(res1.cleanUrl).not.toContain('aff_id');
      const obs1 = res1.observations[0]!;
      expect(obs1.promoFlag).toBe('bundled_addon');
      expect(obs1.meta?.nonBundledSubtotalMinor).toBe(82000); // 720 + 100
      expect(obs1.allInPrice.amountMinor).toBe(82000); // 918 - (40 + 58)
      const b1 = computeFeeBreakdown(
        obs1.basePrice.amountMinor,
        obs1.allInPrice.amountMinor,
        obs1.fees,
      );
      expect(b1.optionalAddonMinor).toBe(9800); // 40 + 58; unchecked ¥29 excluded!
      expect(b1.reconcilesWithinOneUnit).toBe(true);
      expect(obs1.directLookupPrompt?.officialUrl).toBe('https://www.airchina.com.cn/');
      expect(obs1.directLookupPrompt?.officialUrl).not.toMatch(/utm_|aff_id|union_id|tag=/);

      const built = await buildObservationPayload(obs1, 'CN-SH');
      expect(built?.payload.all_in_price_minor).toBe(82000);
      expect(Object.keys(built!.payload)).toHaveLength(12);

      const obs2 = registry.run(f2.doc, f2.url).observations[0]!;
      expect(obs2.meta?.tripType).toBe('round_trip');
      expect(obs2.meta?.baggageFlag).toBe('no_bag');
      expect(obs2.allInPrice.amountMinor).toBe(135000);
    } finally {
      f1.cleanup();
      f2.cleanup();
    }
  });

  it('all 6 broken-selector fixtures return DEGRADED without throwing, plus circuit breaker & kill-switch', () => {
    const cases: Array<[string, string, MerchantId]> = [
      ['airbnb/03-broken-selectors.html', 'https://www.airbnb.com/rooms/1', 'airbnb'],
      ['instacart/03-broken-selectors.html', 'https://www.instacart.com/store/cart', 'instacart'],
      ['doordash/03-broken-selectors.html', 'https://www.doordash.com/consumer/checkout/', 'doordash'],
      ['ticketmaster/03-broken-selectors.html', 'https://www.ticketmaster.com/checkout', 'ticketmaster'],
      ['jd/03-broken-selectors.html', 'https://item.jd.com/12345.html', 'jd'],
      ['ctrip/03-broken-selectors.html', 'https://flights.ctrip.com/online/book', 'ctrip'],
    ];

    for (const [fixture, urlStr, merchant] of cases) {
      const registry = new AdapterRegistry();
      const { doc, url, cleanup } = loadFixture(fixture, urlStr);
      try {
        const start = performance.now();
        const res = registry.run(doc, url);
        const elapsed = performance.now() - start;
        expect(res.merchant).toBe(merchant);
        expect(res.status).toBe('DEGRADED');
        expect(elapsed).toBeLessThan(50);

        // 2 more failures trip circuit breaker
        registry.run(doc, url);
        registry.run(doc, url);
        const tripped = registry.run(doc, url);
        expect(tripped.errors).toContain('circuit_breaker_open');

        // Manifest kill-switch pauses adapter
        const manifest = createDefaultManifest();
        manifest.merchants[merchant]!.enabled = false;
        registry.setManifest(manifest);
        const disabled = registry.run(doc, url);
        expect(disabled.status).toBe('DISABLED');
      } finally {
        cleanup();
      }
    }
  });

  it('parses 50 Airbnb search cards in < 50ms', () => {
    const cards = Array.from({ length: 50 }, (_, i) => {
      return `<article data-testid="card-container">
        <a href="/rooms/${10000 + i}"><div data-testid="listing-card-title">Home ${i}</div></a>
        <span data-testid="card-nightly-rate">$200.00</span>
        <span data-testid="card-total-price">$340.00</span>
      </article>`;
    }).join('');
    const win = new Window({ url: 'https://www.airbnb.com/s/Seattle/homes' });
    win.document.write(`<html><body>${cards}</body></html>`);
    try {
      const registry = new AdapterRegistry();
      const start = performance.now();
      const res = registry.run(
        win.document as unknown as Document,
        new URL('https://www.airbnb.com/s/Seattle/homes'),
      );
      const elapsed = performance.now() - start;
      expect(res.observations).toHaveLength(50);
      expect(elapsed).toBeLessThan(50);
    } finally {
      void win.happyDOM.close();
    }
  });
});
