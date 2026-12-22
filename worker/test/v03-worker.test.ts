import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { RateLimitBindingLike } from '../src/d1-types.js';
import { createWorker, MAX_OBSERVATION_BODY_BYTES, STALE_CRON_THRESHOLD_SEC } from '../src/index.js';
import { createLocalD1 } from './d1-harness.js';

const MIGRATION_0002 = path.resolve(__dirname, '../migrations/0002_v02_merchants.sql');
const MIGRATION_0003 = path.resolve(__dirname, '../migrations/0003_v03_system_health.sql');

function makeObs(overrides: Record<string, unknown> = {}) {
  return {
    parity_key: 'c'.repeat(32),
    merchant: 'bestbuy',
    region_bucket: 'US-MN-MSP',
    currency: 'USD',
    tier_flag: 'guest',
    promo_flag: 'none',
    base_price_minor: 15999,
    mandatory_fees_minor: 0,
    tax_minor: 1280,
    discount_minor: 0,
    all_in_price_minor: 17279,
    adapter_version: '0.3.0',
    ...overrides,
  };
}

describe('worker/v0.3 — migration 0003, system_health, 16 KiB cap, nosniff & RL bindings', () => {
  it('upgrades 0001 -> 0002 -> 0003 cleanly and tracks non-PII cron freshness + stale alert', async () => {
    const { db, sqlite } = createLocalD1({ upTo: '0001_init.sql' });
    let now = 1_766_380_200;

    sqlite
      .prepare(
        `INSERT INTO price_observations (
           id, parity_key, merchant, region_bucket, currency, tier_flag, promo_flag,
           base_price_minor, mandatory_fees_minor, tax_minor, discount_minor,
           all_in_price_minor, adapter_version, observed_at, expires_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run('old-1', '1'.repeat(32), 'jd', 'CN-SH', 'CNY', 'guest', 'none', 10000, 0, 0, 0, 10000, '0.1.0', now - 90_000, now - 3_600);

    sqlite.exec(fs.readFileSync(MIGRATION_0002, 'utf8'));
    sqlite.exec(fs.readFileSync(MIGRATION_0003, 'utf8'));

    const healthCols = (
      sqlite.prepare('PRAGMA table_info(system_health)').all() as Array<{ name: string }>
    ).map((c) => c.name);
    expect(healthCols).toEqual([
      'id',
      'last_cron_at',
      'last_cron_deleted_obs',
      'last_cron_deleted_buckets',
    ]);

    const worker = createWorker({ nowSec: () => now });

    // Run cron -> deletes old-1 and records heartbeat
    await worker.scheduled({ scheduledTime: now * 1000 }, { DB: db });
    const freshHealthRes = await worker.fetch(
      new Request('https://parity.local/v1/health'),
      { DB: db },
    );
    expect(freshHealthRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const freshHealth = (await freshHealthRes.json()) as {
      status: string;
      d1_ok: boolean;
      last_cron_age_sec: number;
      last_cron_deleted_obs: number;
      last_cron_deleted_buckets: number;
      manifest_issued_at: string;
      stale_alert: boolean;
    };
    expect(freshHealth.status).toBe('ok');
    expect(freshHealth.d1_ok).toBe(true);
    expect(freshHealth.last_cron_age_sec).toBe(0);
    expect(freshHealth.last_cron_deleted_obs).toBe(1);
    expect(freshHealth.stale_alert).toBe(false);
    expect(freshHealth.manifest_issued_at).toBeTruthy();

    // Advance past STALE_CRON_THRESHOLD_SEC (7200s) -> stale alert fires
    now += STALE_CRON_THRESHOLD_SEC + 1;
    const staleRes = await worker.fetch(
      new Request('https://parity.local/v1/health'),
      { DB: db },
    );
    const stale = (await staleRes.json()) as { status: string; stale_alert: boolean; last_cron_age_sec: number };
    expect(stale.status).toBe('stale');
    expect(stale.stale_alert).toBe(true);
    expect(stale.last_cron_age_sec).toBe(STALE_CRON_THRESHOLD_SEC + 1);
  });

  it('enforces 16 KiB body cap (413), JSON Content-Type (415), nosniff header & CORS allowlist', async () => {
    const { db } = createLocalD1();
    const worker = createWorker();

    const oversized = JSON.stringify({ ...makeObs(), padding: 'x'.repeat(MAX_OBSERVATION_BODY_BYTES + 128) });
    const tooLargeRes = await worker.fetch(
      new Request('https://parity.local/v1/observations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: oversized,
      }),
      { DB: db },
    );
    expect(tooLargeRes.status).toBe(413);
    expect(tooLargeRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const badCt = await worker.fetch(
      new Request('https://parity.local/v1/observations', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(makeObs()),
      }),
      { DB: db },
    );
    expect(badCt.status).toBe(415);
    expect(badCt.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const corsRes = await worker.fetch(
      new Request('https://parity.local/v1/observations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'chrome-extension://allowedid',
        },
        body: JSON.stringify(makeObs()),
      }),
      { DB: db, ALLOWED_WRITE_ORIGINS: 'chrome-extension://allowedid,moz-extension://other' },
    );
    expect(corsRes.status).toBe(202);
    expect(corsRes.headers.get('Access-Control-Allow-Origin')).toBe('chrome-extension://allowedid');
    expect(corsRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const optRes = await worker.fetch(
      new Request('https://parity.local/v1/observations', { method: 'OPTIONS' }),
      { DB: db },
    );
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const manifestRes = await worker.fetch(
      new Request('https://parity.local/v1/selectors/manifest.json'),
      { DB: db },
    );
    expect(manifestRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const metrics = worker.getMetricsSnapshot();
    expect(metrics.byRouteStatus.observations['413']).toBe(1);
    expect(metrics.byRouteStatus.observations['415']).toBe(1);
    expect(metrics.byRouteStatus.observations['202']).toBe(1);
    expect(metrics.byRouteStatus.manifest['200']).toBe(1);
  });

  it('delegates to native RL_READ / RL_WRITE bindings when present and returns 429 on limit', async () => {
    const { db } = createLocalD1();
    const worker = createWorker();
    const seenKeys: string[] = [];

    const denyBinding: RateLimitBindingLike = {
      async limit({ key }) {
        seenKeys.push(key);
        return { success: false };
      },
    };

    const readBlocked = await worker.fetch(
      new Request(`https://parity.local/v1/parity/${'a'.repeat(32)}`, {
        headers: { 'CF-Connecting-IP': '198.51.100.77' },
      }),
      { DB: db, RL_READ: denyBinding },
    );
    expect(readBlocked.status).toBe(429);
    expect(readBlocked.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const writeBlocked = await worker.fetch(
      new Request('https://parity.local/v1/observations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.77',
        },
        body: JSON.stringify(makeObs()),
      }),
      { DB: db, RL_WRITE: denyBinding },
    );
    expect(writeBlocked.status).toBe(429);
    // Ephemeral SHA-256 keys MUST never contain raw IP strings
    expect(seenKeys.length).toBe(2);
    for (const k of seenKeys) {
      expect(k).not.toContain('198.51.100.77');
    }
  });
});
