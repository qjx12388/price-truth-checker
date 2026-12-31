import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { RateLimitBindingLike } from '../src/d1-types.js';
import {
  buildDay60Report,
  classifyDay60Decision,
  computeActiveCoverageScalar,
} from '../scripts/day60-report.js';
import {
  createWorker,
  HEALTH_RETENTION_SEC,
  recordDailyCoverageSnapshot,
} from '../src/index.js';
import { createLocalD1 } from './d1-harness.js';

const MIGRATION_0002 = path.resolve(__dirname, '../migrations/0002_v02_merchants.sql');
const MIGRATION_0003 = path.resolve(__dirname, '../migrations/0003_v03_system_health.sql');
const MIGRATION_0004 = path.resolve(__dirname, '../migrations/0004_v05_health_counters.sql');

function makeHealthEvent(overrides: Record<string, unknown> = {}) {
  return {
    merchant: 'jd',
    adapter_version: '0.3.0',
    status: 'OK',
    error_code: 'none',
    ...overrides,
  };
}

describe('worker/v0.5 — D05-2 health counters, drift alerting & D05-5 Day-60 snapshot integrity', () => {
  it('upgrades 0001 -> 0002 -> 0003 -> 0004 cleanly with zero PII columns', async () => {
    const { sqlite } = createLocalD1({ upTo: '0001_init.sql' });
    sqlite.exec(fs.readFileSync(MIGRATION_0002, 'utf8'));
    sqlite.exec(fs.readFileSync(MIGRATION_0003, 'utf8'));
    sqlite.exec(fs.readFileSync(MIGRATION_0004, 'utf8'));

    const healthCols = (
      sqlite.prepare('PRAGMA table_info(adapter_health_buckets)').all() as Array<{ name: string }>
    ).map((c) => c.name);
    expect(healthCols).toEqual([
      'hour_bucket',
      'merchant',
      'adapter_version',
      'status',
      'error_code',
      'hit_count',
    ]);

    const snapCols = (
      sqlite.prepare('PRAGMA table_info(daily_coverage_snapshots)').all() as Array<{ name: string }>
    ).map((c) => c.name);
    expect(snapCols).toEqual([
      'day',
      'total_active_keys',
      'top500_keys_n_ge_2',
      'coverage_pct',
      'captured_at',
    ]);
    // Strictly zero parity_key column in long-term snapshot table
    expect(snapCols).not.toContain('parity_key');
  });

  it('enforces strict 4-field allow-list on POST /v1/health-event and RL_HEALTH rate limit', async () => {
    const { db } = createLocalD1();
    const worker = createWorker();

    for (const forbidden of ['url', 'parity_key', 'selector', 'ua', 'ip', 'cookie']) {
      const badRes = await worker.fetch(
        new Request('https://parity.local/v1/health-event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...makeHealthEvent(), [forbidden]: 'leaked' }),
        }),
        { DB: db },
      );
      expect(badRes.status).toBe(400);
      const body = (await badRes.json()) as { error: string };
      expect(body.error).toBe('UNKNOWN_FIELD');
      expect(badRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
    }

    const okRes = await worker.fetch(
      new Request('https://parity.local/v1/health-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeHealthEvent()),
      }),
      { DB: db },
    );
    expect(okRes.status).toBe(202);

    const denyBinding: RateLimitBindingLike = {
      async limit() {
        return { success: false };
      },
    };
    const limited = await worker.fetch(
      new Request('https://parity.local/v1/health-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeHealthEvent()),
      }),
      { DB: db, RL_HEALTH: denyBinding },
    );
    expect(limited.status).toBe(429);

    // Also confirm in-memory 10/hr cap triggers on 11th request from same edge token
    const rlWorker = createWorker();
    let lastStatus = 0;
    for (let i = 0; i < 11; i += 1) {
      const r = await rlWorker.fetch(
        new Request('https://parity.local/v1/health-event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Rate-Token': 'tok-a' },
          body: JSON.stringify(makeHealthEvent()),
        }),
        { DB: db },
      );
      lastStatus = r.status;
    }
    expect(lastStatus).toBe(429);
  });

  it('triggers 24h drift alert + PII-free webhook on >=20% DEGRADED (n>=10) and purges >30d buckets', async () => {
    const { db, sqlite } = createLocalD1();
    const now = 1_766_400_000;
    const mockWebhook = vi.fn<typeof fetch>(
      async () => new Response('ok', { status: 200 }),
    );
    const worker = createWorker({ nowSec: () => now, fetchImpl: mockWebhook });

    // Seed expired >30d bucket directly
    const oldBucket = Math.floor((now - HEALTH_RETENTION_SEC - 7200) / 3600) * 3600;
    sqlite
      .prepare(
        `INSERT INTO adapter_health_buckets
         (hour_bucket, merchant, adapter_version, status, error_code, hit_count)
         VALUES (?, 'airbnb', '0.3.0', 'OK', 'none', 42)`,
      )
      .run(oldBucket);

    // Submit 7 OK + 3 DEGRADED (= 30% >= 20%, n = 10) for 'jd'
    const postEvent = (status: string, errorCode: string, token: string) =>
      worker.fetch(
        new Request('https://parity.local/v1/health-event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Rate-Token': token },
          body: JSON.stringify(makeHealthEvent({ merchant: 'jd', status, error_code: errorCode })),
        }),
        { DB: db },
      );

    for (let i = 0; i < 7; i += 1) {
      expect((await postEvent('OK', 'none', `ok-${i}`)).status).toBe(202);
    }
    for (let i = 0; i < 3; i += 1) {
      expect((await postEvent('DEGRADED', 'missing_total', `deg-${i}`)).status).toBe(202);
    }

    // Trigger scheduled cron: purges >30d bucket, snapshots coverage, fires webhook
    await worker.scheduled(
      { scheduledTime: now * 1000 },
      { DB: db, DRIFT_ALERT_WEBHOOK_URL: 'https://hooks.example/drift' },
    );

    const remainingOld = sqlite
      .prepare('SELECT COUNT(*) AS c FROM adapter_health_buckets WHERE hour_bucket = ?')
      .get(oldBucket) as { c: number };
    expect(remainingOld.c).toBe(0);

    expect(mockWebhook).toHaveBeenCalledTimes(1);
    const webhookBody = JSON.parse(String(mockWebhook.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(Object.keys(webhookBody).sort()).toEqual([
      'adapter_version',
      'degraded_pct',
      'merchant',
      'sample_count',
      'top_error_code',
    ]);
    expect(webhookBody).toEqual({
      merchant: 'jd',
      adapter_version: '0.3.0',
      degraded_pct: 30,
      sample_count: 10,
      top_error_code: 'missing_total',
    });

    // GET /v1/health surfaces live drift flag
    const healthRes = await worker.fetch(
      new Request('https://parity.local/v1/health'),
      { DB: db },
    );
    const health = (await healthRes.json()) as {
      status: string;
      drift_alerts: Array<{ merchant: string; degraded_pct: number; sample_count: number; drift_alert: boolean }>;
    };
    expect(health.status).toBe('degraded');
    expect(health.drift_alerts).toHaveLength(1);
    expect(health.drift_alerts[0]?.merchant).toBe('jd');
    expect(health.drift_alerts[0]?.degraded_pct).toBe(30);
    expect(health.drift_alerts[0]?.sample_count).toBe(10);
  });

  it('triggers drift alert on >= 5 circuit_breaker_open events even when total samples < 10', async () => {
    const { db } = createLocalD1();
    const now = 1_766_400_000;
    const worker = createWorker({ nowSec: () => now });
    for (let i = 0; i < 5; i += 1) {
      await worker.fetch(
        new Request('https://parity.local/v1/health-event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Rate-Token': `cb-${i}` },
          body: JSON.stringify(
            makeHealthEvent({
              merchant: 'ctrip',
              status: 'DEGRADED',
              error_code: 'circuit_breaker_open',
            }),
          ),
        }),
        { DB: db },
      );
    }
    const res = await worker.fetch(new Request('https://parity.local/v1/health'), { DB: db });
    const body = (await res.json()) as { drift_alerts: Array<{ merchant: string; circuit_breaker_count: number }> };
    expect(body.drift_alerts[0]?.merchant).toBe('ctrip');
    expect(body.drift_alerts[0]?.circuit_breaker_count).toBe(5);
  });

  it('computes Day-60 scalar coverage without retaining any parity_key past 24h', async () => {
    const { db, sqlite } = createLocalD1();
    const now = 1_766_400_000;
    const insert = sqlite.prepare(
      `INSERT INTO price_observations (
         id, parity_key, merchant, region_bucket, currency, tier_flag, promo_flag,
         base_price_minor, mandatory_fees_minor, tax_minor, discount_minor,
         all_in_price_minor, adapter_version, observed_at, expires_at
       ) VALUES (?, ?, 'airbnb', 'US-CA-SFO', 'USD', 'guest', 'none', 10000, 2000, 1000, 0, 13000, '0.3.0', ?, ?)`,
    );

    // 250 active keys with n=2, 10 active keys with n=1, 5 expired keys with n=3
    for (let i = 0; i < 250; i += 1) {
      const k = `a${i.toString(16).padStart(31, '0')}`;
      insert.run(`a-${i}-1`, k, now - 100, now + 80_000);
      insert.run(`a-${i}-2`, k, now - 50, now + 80_000);
    }
    for (let i = 0; i < 10; i += 1) {
      const k = `b${i.toString(16).padStart(31, '0')}`;
      insert.run(`b-${i}-1`, k, now - 100, now + 80_000);
    }
    for (let i = 0; i < 5; i += 1) {
      const k = `e${i.toString(16).padStart(31, '0')}`;
      insert.run(`e-${i}-1`, k, now - 90_000, now - 10);
      insert.run(`e-${i}-2`, k, now - 90_000, now - 10);
      insert.run(`e-${i}-3`, k, now - 90_000, now - 10);
    }

    const scalar = await computeActiveCoverageScalar(db, now);
    expect(scalar.total_active_keys).toBe(260);
    expect(scalar.top500_keys_n_ge_2).toBe(250);
    expect(scalar.coverage_pct).toBe(50);

    const saved = await recordDailyCoverageSnapshot({ DB: db }, now);
    expect(saved?.coverage_pct).toBe(50);

    const report = await buildDay60Report(db, now, {
      windowDays: 30,
      totalInstalls: 12_000,
    });
    expect(report.parity_keys_retained_past_24h).toBe(0);
    expect(report.rolling_mean_coverage_pct).toBe(50);
    expect(report.decision_outcome).toBe('TRACK_A_CONSUMER_GA');

    // Ensure ZERO parity_key hex strings leak into serialized Day-60 report or snapshots table
    const dump = JSON.stringify(report);
    expect(dump).not.toContain(`a${'0'.repeat(24)}`);
    expect(dump).not.toContain(`e${'0'.repeat(24)}`);

    // Verify alternative decision branches
    expect(
      classifyDay60Decision({ rollingCoveragePct: 40, meanAdapterUptimePct: 85 }).outcome,
    ).toBe('HOLD_REMEDIATE');
    expect(
      classifyDay60Decision({ rollingCoveragePct: 30, meanAdapterUptimePct: 98, b2bLois: 2 }).outcome,
    ).toBe('TRACK_B_B2B_PIVOT_GA');
    expect(
      classifyDay60Decision({ rollingCoveragePct: 20, meanAdapterUptimePct: 98, totalInstalls: 1200, b2bLois: 0 }).outcome,
    ).toBe('KILL_ARCHIVE');
  });

  it('evaluateRollingDrift picks dominant adapter_version and top error_code without sorting', async () => {
    const { db, sqlite } = createLocalD1();
    const now = 1_766_500_000;
    const hour = Math.floor(now / 3600) * 3600;
    const ins = sqlite.prepare(
      `INSERT INTO adapter_health_buckets
       (hour_bucket, merchant, adapter_version, status, error_code, hit_count)
       VALUES (?, 'temu', ?, ?, ?, ?)`,
    );
    ins.run(hour, '0.2.0', 'OK', 'none', 3);
    ins.run(hour, '0.3.1', 'DEGRADED', 'missing_base', 7);
    ins.run(hour, '0.3.1', 'DEGRADED', 'missing_total', 2);
    ins.run(hour, '0.3.1', 'OK', 'none', 5);

    const { evaluateRollingDrift } = await import('../src/index.js');
    const drifts = await evaluateRollingDrift({ DB: db }, now);
    const temu = drifts.find((d) => d.merchant === 'temu');
    expect(temu).toBeDefined();
    expect(temu?.adapter_version).toBe('0.3.1');
    expect(temu?.top_error_code).toBe('missing_base');
    expect(temu?.drift_alert).toBe(true);
  });
});
