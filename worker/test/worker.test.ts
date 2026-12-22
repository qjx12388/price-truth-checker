import { describe, expect, it } from 'vitest';
import type { ParityResponse } from '@price-truth-checker/shared';
import { createWorker, purgeExpiredRows } from '../src/index.js';
import { createLocalD1 } from './d1-harness.js';

function makeObs(overrides: Record<string, unknown> = {}) {
  return {
    parity_key: '1'.repeat(32),
    merchant: 'jd',
    region_bucket: 'CN-SH',
    currency: 'CNY',
    tier_flag: 'guest',
    promo_flag: 'none',
    base_price_minor: 29900,
    mandatory_fees_minor: 0,
    tax_minor: 0,
    discount_minor: 0,
    all_in_price_minor: 29900,
    adapter_version: '0.1.0',
    ...overrides,
  };
}

function postObs(body: unknown, headers: Record<string, string> = {}) {
  return new Request('https://parity.local/v1/observations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

describe('worker — offline SQLite D1 integration tests', () => {
  it('health & selector manifest endpoints work cleanly', async () => {
    const { db } = createLocalD1();
    const worker = createWorker();

    const health = await worker.fetch(
      new Request('https://parity.local/v1/health'),
      { DB: db },
    );
    expect(health.status).toBe(200);
    expect(health.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await health.json()).toMatchObject({
      status: 'ok',
      d1_ok: true,
      stale_alert: false,
      last_cron_age_sec: null,
    });

    const manifest = await worker.fetch(
      new Request('https://parity.local/v1/selectors/manifest.json'),
      { DB: db },
    );
    expect(manifest.status).toBe(200);
    const json = (await manifest.json()) as {
      schema_version: number;
      merchants: Record<string, { enabled: boolean }>;
    };
    expect(json.schema_version).toBe(1);
    expect(json.merchants['airbnb']?.enabled).toBe(true);
  });

  it('rejects unknown fields with 400 and math mismatch >1 with 422', async () => {
    const { db } = createLocalD1();
    const worker = createWorker();

    for (const extra of ['cookie', 'email', 'user_id', 'raw_url']) {
      const res = await worker.fetch(
        postObs(makeObs({ [extra]: 'sensitive-value' })),
        { DB: db },
      );
      expect(res.status).toBe(400);
    }

    const mismatch = await worker.fetch(
      postObs(makeObs({ all_in_price_minor: 29905 })),
      { DB: db },
    );
    expect(mismatch.status).toBe(422);

    // ±1 minor-unit rounding tolerance accepted
    const rounded = await worker.fetch(
      postObs(makeObs({ all_in_price_minor: 29901 })),
      { DB: db },
    );
    expect(rounded.status).toBe(202);
  });

  it('enforces 300s timestamp bucketing, zero PII schema, confidence levels & delta %', async () => {
    const { db, sqlite } = createLocalD1();
    const now = 1_766_380_123; // non-multiple of 300
    const worker = createWorker({ nowSec: () => now });

    // Confirm zero PII tables or columns exist in D1 schema
    const tables = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as Array<{ name: string }>;
    expect(tables.map((t) => t.name).sort()).toEqual([
      'adapter_health_buckets',
      'daily_coverage_snapshots',
      'parity_bucket_cache',
      'price_observations',
      'system_health',
    ]);

    const cols = sqlite
      .prepare('PRAGMA table_info(price_observations)')
      .all() as Array<{ name: string }>;
    const colNames = cols.map((c) => c.name);
    for (const pii of ['ip', 'cookie', 'email', 'user_id', 'ua', 'user_agent', 'url']) {
      expect(colNames).not.toContain(pii);
    }

    // Send PII headers — must NOT be persisted
    const res1 = await worker.fetch(
      postObs(makeObs(), {
        Cookie: 'sid=secret',
        'User-Agent': 'EvilBot/1.0',
        Referer: 'https://item.jd.com/123.html?token=abc',
        'CF-Connecting-IP': '203.0.113.9',
      }),
      { DB: db },
    );
    expect(res1.status).toBe(202);

    const row = sqlite
      .prepare('SELECT observed_at, expires_at FROM price_observations LIMIT 1')
      .get() as { observed_at: number; expires_at: number };
    expect(row.observed_at).toBe(Math.floor(now / 300) * 300);
    expect(row.expires_at).toBe(row.observed_at + 86_400);

    // n=1 -> UNCONFIRMED
    const p1 = (await (
      await worker.fetch(
        new Request(`https://parity.local/v1/parity/${'1'.repeat(32)}`),
        { DB: db },
      )
    ).json()) as ParityResponse;
    expect(p1.confidence).toBe('UNCONFIRMED');

    // Add 1 member_paid observation at ¥352 -> n=2 LOW, delta ~17.7%
    await worker.fetch(
      postObs(
        makeObs({
          tier_flag: 'member_paid',
          base_price_minor: 35200,
          all_in_price_minor: 35200,
        }),
        { 'CF-Connecting-IP': '203.0.113.10' },
      ),
      { DB: db },
    );
    const p2 = (await (
      await worker.fetch(
        new Request(`https://parity.local/v1/parity/${'1'.repeat(32)}`),
        { DB: db },
      )
    ).json()) as ParityResponse;
    expect(p2.confidence).toBe('LOW');
    expect(p2.max_delta_pct).toBe(17.7);

    // Add 3 more guest observations -> n=5 VERIFIED, then test >10x outlier rejection -> 422
    for (let i = 0; i < 3; i += 1) {
      await worker.fetch(
        postObs(makeObs({ tier_flag: 'guest' }), {
          'CF-Connecting-IP': `203.0.113.${20 + i}`,
        }),
        { DB: db },
      );
    }
    // Wait: we need >=5 in the SAME tier ('guest') for outlier check; right now guest has 4.
    await worker.fetch(
      postObs(makeObs({ tier_flag: 'guest' }), { 'CF-Connecting-IP': '203.0.113.25' }),
      { DB: db },
    );
    const p5 = (await (
      await worker.fetch(
        new Request(`https://parity.local/v1/parity/${'1'.repeat(32)}`),
        { DB: db },
      )
    ).json()) as ParityResponse;
    expect(p5.confidence).toBe('VERIFIED');
    expect(p5.tiers.guest?.sample_count).toBe(5);

    const outlier = await worker.fetch(
      postObs(
        makeObs({
          tier_flag: 'guest',
          base_price_minor: 500000,
          all_in_price_minor: 500000,
        }),
        { 'CF-Connecting-IP': '203.0.113.99' },
      ),
      { DB: db },
    );
    expect(outlier.status).toBe(422);
  });

  it('excludes expired rows on read before cron and deletes them on scheduled() purge', async () => {
    const { db, sqlite } = createLocalD1();
    let now = 1_766_380_200; // exact 300s boundary
    const worker = createWorker({ nowSec: () => now });

    await worker.fetch(postObs(makeObs({ parity_key: '2'.repeat(32) })), { DB: db });

    // Advance 24h + 1s (before cron runs)
    now += 86_401;
    const beforeCron = (await (
      await worker.fetch(
        new Request(`https://parity.local/v1/parity/${'2'.repeat(32)}`),
        { DB: db },
      )
    ).json()) as ParityResponse;
    expect(beforeCron.confidence).toBe('NONE');
    expect(Object.keys(beforeCron.tiers)).toHaveLength(0);

    // Add a fresh row so cron deletes ONLY expired row
    await worker.fetch(
      postObs(makeObs({ parity_key: '3'.repeat(32) }), {
        'CF-Connecting-IP': '198.51.100.2',
      }),
      { DB: db },
    );

    const purged = await purgeExpiredRows({ DB: db }, now);
    expect(purged.deletedObservations).toBe(1);
    expect(purged.deletedBuckets).toBe(1);

    const remaining = sqlite
      .prepare('SELECT parity_key FROM price_observations')
      .all() as Array<{ parity_key: string }>;
    expect(remaining).toEqual([{ parity_key: '3'.repeat(32) }]);

    // Scheduled handler executes cleanly
    await worker.scheduled({ scheduledTime: (now + 90_000) * 1000 }, { DB: db });
    const afterAll = sqlite
      .prepare('SELECT COUNT(*) AS cnt FROM price_observations')
      .get() as { cnt: number };
    expect(afterAll.cnt).toBe(0);
  });

  it('enforces ephemeral write (20/hr) and read (60/min) rate limits', async () => {
    const { db } = createLocalD1();
    const now = 1_766_380_200;
    const worker = createWorker({ nowSec: () => now });

    for (let i = 0; i < 20; i += 1) {
      const r = await worker.fetch(
        postObs(makeObs(), { 'CF-Connecting-IP': '192.0.2.50' }),
        { DB: db },
      );
      expect(r.status).toBe(202);
    }
    const blockedWrite = await worker.fetch(
      postObs(makeObs(), { 'CF-Connecting-IP': '192.0.2.50' }),
      { DB: db },
    );
    expect(blockedWrite.status).toBe(429);
    expect(blockedWrite.headers.get('Retry-After')).toBeTruthy();

    for (let i = 0; i < 60; i += 1) {
      const r = await worker.fetch(
        new Request(`https://parity.local/v1/parity/${'1'.repeat(32)}`, {
          headers: { 'CF-Connecting-IP': '192.0.2.60' },
        }),
        { DB: db },
      );
      expect(r.status).toBe(200);
    }
    const blockedRead = await worker.fetch(
      new Request(`https://parity.local/v1/parity/${'1'.repeat(32)}`, {
        headers: { 'CF-Connecting-IP': '192.0.2.60' },
      }),
      { DB: db },
    );
    expect(blockedRead.status).toBe(429);
  });
});
