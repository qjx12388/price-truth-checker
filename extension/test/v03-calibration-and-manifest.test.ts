import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Window } from 'happy-dom';
import { describe, expect, it, vi } from 'vitest';
import {
  computeFeeBreakdown,
  createDefaultManifest,
  DEFAULT_SELECTORS,
  isSafeSelectorRecord,
  MERCHANT_IDS,
  type MerchantId,
  type SelectorManifest,
} from '@price-truth-checker/shared';
import { scanHtmlForPii, scrubFixtureHtml } from '../../scripts/scrub-fixture.js';
import { signSelectorManifest } from '../../scripts/sign-manifest.js';
import { AdapterRegistry, ALL_ADAPTERS } from '../src/adapters/registry.js';
import {
  MANIFEST_CACHE_KEY,
  ManifestClient,
  type ManifestStorageAdapter,
} from '../src/manifest-client.js';
import { DEFAULT_PARITY_SETTINGS } from '../src/parity-client.js';

const ROOT = path.resolve(__dirname, '../..');
const FIXTURES_DIR = path.join(ROOT, 'fixtures');

function loadCandidateManifestIfSet(): SelectorManifest | null {
  const candidatePath = process.env['PTC_CANDIDATE_MANIFEST_PATH'];
  if (!candidatePath) return null;
  const raw = JSON.parse(
    fs.readFileSync(path.resolve(ROOT, candidatePath), 'utf8'),
  ) as SelectorManifest;
  return raw;
}

function loadFixture(relPath: string, urlStr: string) {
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

function createMemoryStorage(): ManifestStorageAdapter & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async get(key: string) {
      return data.get(key);
    },
    async set(key: string, value: unknown) {
      data.set(key, value);
    },
  };
}

describe('v0.3 D03-1 — calibrated selectors, 0.3.0 adapters & 32 PII-clean fixtures', () => {
  it('all 8 adapters are version 0.3.0 and DEFAULT_SELECTORS are safe multi-fallback chains', () => {
    expect(ALL_ADAPTERS).toHaveLength(8);
    for (const adapter of ALL_ADAPTERS) {
      expect(adapter.version).toBe('0.3.0');
    }
    for (const merchant of MERCHANT_IDS) {
      const selectors = DEFAULT_SELECTORS[merchant];
      expect(isSafeSelectorRecord(selectors)).toBe(true);
      for (const value of Object.values(selectors)) {
        expect(value.length).toBeLessThanOrEqual(256);
        // No brittle CSS-in-JS hashed class names like .css-1abc23
        expect(value).not.toMatch(/\.css-[a-z0-9]{5,}/i);
      }
    }
  });

  it('has 32 total sanitized HTML fixtures with ZERO PII findings', () => {
    const htmlFiles: string[] = [];
    for (const m of MERCHANT_IDS) {
      const files = fs
        .readdirSync(path.join(FIXTURES_DIR, m))
        .filter((f) => f.endsWith('.html'))
        .sort();
      expect(files.length).toBeGreaterThanOrEqual(4);
      for (const f of files) {
        htmlFiles.push(path.join(FIXTURES_DIR, m, f));
      }
    }
    expect(htmlFiles.length).toBeGreaterThanOrEqual(32);

    for (const file of htmlFiles) {
      const html = fs.readFileSync(file, 'utf8');
      const findings = scanHtmlForPii(html);
      expect(
        findings,
        `Unexpected PII finding in ${path.relative(ROOT, file)}: ${JSON.stringify(findings)}`,
      ).toEqual([]);
    }

    // Verify scrubber removes synthetic PII accurately
    const dirty = `<div><script>evil()</script>test@example.com 13812345678 415-555-0199 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEF123456 cookie=sid123456789 order_id: AB12345678 <a href="https://item.jd.com/123.html?utm_source=x">x</a></div>`;
    const clean = scrubFixtureHtml(dirty);
    expect(scanHtmlForPii(clean)).toEqual([]);
    expect(clean).not.toContain('utm_source');
  });

  it('all 8 04-live-calibrated.html fixtures parse accurately via semantic/ARIA fallback chains', () => {
    const candidateManifest = loadCandidateManifestIfSet();
    const cases: Array<{
      merchant: MerchantId;
      fixture: string;
      url: string;
      check: (obs: ReturnType<AdapterRegistry['run']>['observations'][number]) => void;
    }> = [
      {
        merchant: 'airbnb',
        fixture: 'airbnb/04-live-calibrated.html',
        url: 'https://www.airbnb.com/rooms/556677?check_in=2026-12-26&check_out=2026-12-29&adults=2',
        check: (obs) => {
          expect(obs.meta?.nativeTotalBeforeTaxes).toBe(true);
          expect(obs.basePrice.amountMinor).toBe(45000);
          expect(obs.allInPrice.amountMinor).toBe(60200); // taxes excluded under total-before-taxes mode
          expect(computeFeeBreakdown(obs.basePrice.amountMinor, obs.allInPrice.amountMinor, obs.fees).reconcilesWithinOneUnit).toBe(true);
        },
      },
      {
        merchant: 'instacart',
        fixture: 'instacart/04-live-calibrated.html',
        url: 'https://www.instacart.com/store/checkout_v3',
        check: (obs) => {
          const b = computeFeeBreakdown(obs.basePrice.amountMinor, obs.allInPrice.amountMinor, obs.fees);
          expect(b.optionalTipMinor).toBe(1000);
          expect(b.allInMinor).toBe(8800);
          expect(b.reconcilesWithinOneUnit).toBe(true);
          expect(obs.meta?.itemMarkupFlag).toBe(true);
        },
      },
      {
        merchant: 'doordash',
        fixture: 'doordash/04-live-calibrated.html',
        url: 'https://www.doordash.com/consumer/checkout/',
        check: (obs) => {
          const b = computeFeeBreakdown(obs.basePrice.amountMinor, obs.allInPrice.amountMinor, obs.fees);
          expect(b.optionalTipMinor).toBe(600);
          expect(b.allInMinor).toBe(5100);
          expect(obs.promoPromises[0]?.text).toContain('$8 credit');
          expect(b.reconcilesWithinOneUnit).toBe(true);
        },
      },
      {
        merchant: 'ticketmaster',
        fixture: 'ticketmaster/04-live-calibrated.html',
        url: 'https://www.ticketmaster.com/checkout?event_id=EV4455',
        check: (obs) => {
          expect(obs.promoFlag).toBe('resale');
          expect(obs.meta?.dynamicPricing).toBe(true);
          const b = computeFeeBreakdown(obs.basePrice.amountMinor, obs.allInPrice.amountMinor, obs.fees);
          expect(b.allInMinor).toBe(34000);
          expect(b.reconcilesWithinOneUnit).toBe(true);
        },
      },
      {
        merchant: 'jd',
        fixture: 'jd/04-live-calibrated.html',
        url: 'https://item.jd.com/10009911.html',
        check: (obs) => {
          expect(obs.tierFlag).toBe('member_paid');
          expect(obs.promoFlag).toBe('flash_sale');
          expect(obs.meta?.plusPriceMinor).toBe(45900);
          expect(obs.meta?.regularPriceMinor).toBe(42900);
          expect(obs.meta?.couponAudit?.some((c) => c.kind === 'locked' && !c.eligible)).toBe(true);
          expect(obs.allInPrice.amountMinor).toBe(43900);
        },
      },
      {
        merchant: 'ctrip',
        fixture: 'ctrip/04-live-calibrated.html',
        url: 'https://flights.ctrip.com/online/book?dcity=SHA&acity=PEK&depdate=2026-12-30',
        check: (obs) => {
          expect(obs.promoFlag).toBe('bundled_addon');
          expect(obs.meta?.tripType).toBe('round_trip');
          expect(obs.meta?.baggageFlag).toBe('with_bag');
          const b = computeFeeBreakdown(obs.basePrice.amountMinor, obs.allInPrice.amountMinor, obs.fees);
          expect(b.optionalAddonMinor).toBe(4500); // unchecked ¥88 excluded
          expect(b.allInMinor).toBe(143000);
          expect(b.reconcilesWithinOneUnit).toBe(true);
        },
      },
      {
        merchant: 'temu',
        fixture: 'temu/04-live-calibrated.html',
        url: 'https://www.temu.com/checkout',
        check: (obs) => {
          expect(obs.promoFlag).toBe('promo_conditional');
          expect(obs.meta?.promoConditionCode).toBe('PROMO_CONDITIONAL');
          expect(obs.meta?.promoGiftCount).toBe(5);
          expect(obs.meta?.promoThresholdMinor).toBe(5000);
          const b = computeFeeBreakdown(obs.basePrice.amountMinor, obs.allInPrice.amountMinor, obs.fees);
          expect(b.allInMinor).toBe(3119);
          expect(b.reconcilesWithinOneUnit).toBe(true);
        },
      },
      {
        merchant: 'bestbuy',
        fixture: 'bestbuy/04-live-calibrated.html',
        url: 'https://www.bestbuy.com/site/ssd/6581234.p',
        check: (obs) => {
          expect(obs.tierFlag).toBe('member_paid');
          expect(obs.basePrice.amountMinor).toBe(15999);
          expect(obs.allInPrice.amountMinor).toBe(17279);
          expect(obs.meta?.priceMatchChecklist?.some((c) => c.code === 'order_reprice' && c.eligible === false)).toBe(true);
          const b = computeFeeBreakdown(obs.basePrice.amountMinor, obs.allInPrice.amountMinor, obs.fees);
          expect(b.reconcilesWithinOneUnit).toBe(true);
        },
      },
    ];

    for (const c of cases) {
      const registry = new AdapterRegistry();
      if (candidateManifest) registry.setManifest(candidateManifest);
      const { doc, url, cleanup } = loadFixture(c.fixture, c.url);
      try {
        const before = doc.body.innerHTML;
        const result = registry.run(doc, url);
        expect(doc.body.innerHTML).toBe(before);
        expect(result.merchant).toBe(c.merchant);
        expect(result.status).toBe('OK');
        const obs = result.observations[0]!;
        expect(obs.adapterVersion).toBe('0.3.0');
        c.check(obs);
      } finally {
        cleanup();
      }
    }
  });
});

describe('v0.3 D03-2 — Ed25519 manifest client, 2-key rotation, downgrade & kill-switch', () => {
  it('verifies with key ring, rejects tamper/downgrade, retains cache, and enforces kill-switch', async () => {
    const keyA = crypto.generateKeyPairSync('ed25519');
    const keyB = crypto.generateKeyPairSync('ed25519');
    const pubA = keyA.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    const pubB = keyB.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    const storage = createMemoryStorage();

    const v1 = await signSelectorManifest(createDefaultManifest('2026-12-22T01:00:00Z'), keyA.privateKey);
    const v2Raw = createDefaultManifest('2026-12-22T02:00:00Z');
    v2Raw.merchants.jd!.enabled = false;
    const v2 = await signSelectorManifest(v2Raw, keyB.privateKey);

    const mockFetch = vi.fn<typeof fetch>();
    const client = new ManifestClient({
      fetchImpl: mockFetch,
      storage,
      keyRing: [pubA, pubB],
      manifestUrl: 'https://api.price-truth-checker.app/v1/selectors/manifest.json',
    });

    // 1. Key A signed manifest accepted & cached with zero credentials/referrer
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(v1.signed), { status: 200 }));
    const r1 = await client.syncManifest();
    expect(r1.status).toBe('updated');
    expect(r1.matchedKeyIndex).toBe(0);
    expect(storage.data.get(MANIFEST_CACHE_KEY)).toEqual(v1.signed);
    const fetchInit = mockFetch.mock.calls[0]?.[1];
    expect(fetchInit?.credentials).toBe('omit');
    expect(fetchInit?.referrerPolicy).toBe('no-referrer');

    // 2. Rotation key B newer manifest with JD kill-switch accepted
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(v2.signed), { status: 200 }));
    const r2 = await client.syncManifest();
    expect(r2.status).toBe('updated');
    expect(r2.matchedKeyIndex).toBe(1);

    const registry = new AdapterRegistry();
    registry.setManifest(r2.manifest);
    const jdFix = loadFixture('jd/04-live-calibrated.html', 'https://item.jd.com/10009911.html');
    try {
      expect(registry.run(jdFix.doc, jdFix.url).status).toBe('DISABLED');
    } finally {
      jdFix.cleanup();
    }

    // 3. Downgrade v1 rejected & v2 cache retained
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(v1.signed), { status: 200 }));
    const r3 = await client.syncManifest();
    expect(r3.status).toBe('retained_downgrade_rejected');
    expect(r3.manifest?.issued_at).toBe('2026-12-22T02:00:00Z');

    // 4. Tampered manifest rejected & v2 cache retained
    const tampered = structuredClone(v2.signed);
    tampered.issued_at = '2026-12-22T03:00:00Z';
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(tampered), { status: 200 }));
    const r4 = await client.syncManifest();
    expect(r4.status).toBe('retained_invalid_signature');
    expect(r4.manifest?.issued_at).toBe('2026-12-22T02:00:00Z');

    // 5. Offline network error retains last valid cache cleanly
    mockFetch.mockRejectedValueOnce(new Error('offline'));
    const r5 = await client.syncManifest();
    expect(r5.status).toBe('retained_network_error');
    expect(r5.manifest?.issued_at).toBe('2026-12-22T02:00:00Z');
  });

  it('defaults apiBaseUrl to production HTTPS origin (never 127.0.0.1)', () => {
    expect(DEFAULT_PARITY_SETTINGS.apiBaseUrl).toMatch(/^https:\/\//);
    expect(DEFAULT_PARITY_SETTINGS.apiBaseUrl).not.toContain('127.0.0.1');
  });

  it('empty key ring retains cached/default gracefully without throwing', async () => {
    const client = new ManifestClient({
      storage: createMemoryStorage(),
      keyRing: ['', ''],
    });
    const res = await client.syncManifest();
    expect(res).toEqual({ status: 'retained_unconfigured', manifest: null });
  });
});

describe('v0.3 D03-4 — status page size & zero-tracker invariants', () => {
  it('stays < 25 KiB with zero third-party trackers and covers all 8 merchants + companion', () => {
    const statusDir = path.join(ROOT, 'status');
    const files = fs.readdirSync(statusDir);
    let totalBytes = 0;
    for (const f of files) {
      totalBytes += fs.statSync(path.join(statusDir, f)).size;
    }
    expect(totalBytes).toBeGreaterThan(0);
    expect(totalBytes).toBeLessThan(25 * 1024);

    const html = fs.readFileSync(path.join(statusDir, 'index.html'), 'utf8');
    expect(html).not.toMatch(/https?:\/\/(?:fonts\.googleapis|www\.googletagmanager|cdn\.jsdelivr|unpkg\.com)/i);
    expect(html).toContain('Content-Security-Policy');

    const cal = JSON.parse(
      fs.readFileSync(path.join(statusDir, 'calibration.json'), 'utf8'),
    ) as { surfaces: Array<{ id: string }> };
    const ids = cal.surfaces.map((s) => s.id);
    for (const m of MERCHANT_IDS) {
      expect(ids).toContain(m);
    }
    expect(ids).toContain('companion');
  });
});
