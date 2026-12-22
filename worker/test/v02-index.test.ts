import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PublicIndexResponse } from '@price-truth-checker/shared';
import { createWorker } from '../src/index.js';
import { createLocalD1 } from './d1-harness.js';

const MIGRATION_0002 = path.resolve(
  __dirname,
  '../migrations/0002_v02_merchants.sql',
);

function makeObs(overrides: Record<string, unknown> = {}) {
  return {
    parity_key: 'a'.repeat(32),
    merchant: 'temu',
    region_bucket: 'US-CA-SFO',
    currency: 'USD',
    tier_flag: 'guest',
    promo_flag: 'promo_conditional',
    base_price_minor: 3000,
    mandatory_fees_minor: 600,
    tax_minor: 300,
    discount_minor: 0,
    all_in_price_minor: 3900,
    adapter_version: '0.2.0',
    ...overrides,
  };
}

function postObs(body: unknown, ip: string) {
  return new Request('https://parity.local/v1/observations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': ip,
    },
    body: JSON.stringify(body),
  });
}

describe('worker/v0.2 — migration 0002 & GET /v1/index/summary k>=30 privacy floor', () => {
  it('upgrades cleanly from 0001_init.sql to 0002_v02_merchants.sql preserving rows & supporting temu/bestbuy', async () => {
    const { db, sqlite } = createLocalD1({ upTo: '0001_init.sql' });
    const now = 1_766_380_200;

    // Seed an existing v0.1 row before applying migration 0002
    sqlite
      .prepare(
        `INSERT INTO price_observations (
           id, parity_key, merchant, region_bucket, currency, tier_flag, promo_flag,
           base_price_minor, mandatory_fees_minor, tax_minor, discount_minor,
           all_in_price_minor, adapter_version, observed_at, expires_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        'legacy-1',
        '1'.repeat(32),
        'jd',
        'CN-SH',
        'CNY',
        'guest',
        'none',
        29900,
        0,
        0,
        0,
        29900,
        '0.1.0',
        now,
        now + 86_400,
      );

    // Apply migration 0002
    sqlite.exec(fs.readFileSync(MIGRATION_0002, 'utf8'));

    // Legacy row preserved
    const legacy = sqlite
      .prepare('SELECT merchant, all_in_price_minor FROM price_observations WHERE id = ?')
      .get('legacy-1') as { merchant: string; all_in_price_minor: number };
    expect(legacy).toEqual({ merchant: 'jd', all_in_price_minor: 29900 });

    const worker = createWorker({ nowSec: () => now });
    const rTemu = await worker.fetch(postObs(makeObs(), '203.0.113.1'), { DB: db });
    expect(rTemu.status).toBe(202);

    const rBb = await worker.fetch(
      postObs(
        makeObs({
          parity_key: 'b'.repeat(32),
          merchant: 'bestbuy',
          promo_flag: 'none',
          base_price_minor: 30000,
          mandatory_fees_minor: 0,
          tax_minor: 2400,
          all_in_price_minor: 32400,
        }),
        '203.0.113.2',
      ),
      { DB: db },
    );
    expect(rBb.status).toBe(202);

    // Zero PII columns introduced
    const cols = sqlite
      .prepare('PRAGMA table_info(price_observations)')
      .all() as Array<{ name: string }>;
    for (const pii of ['ip', 'cookie', 'email', 'user_id', 'url']) {
      expect(cols.map((c) => c.name)).not.toContain(pii);
    }
  });

  it('strictly excludes buckets with < 30 observations and reports median markup & member gap rate at >= 30', async () => {
    const { db, sqlite } = createLocalD1();
    const now = 1_766_380_200;
    const worker = createWorker({ nowSec: () => now });

    const insertRow = (
      id: string,
      parityKey: string,
      merchant: string,
      currency: string,
      tier: string,
      promo: string,
      base: number,
      fees: number,
      tax: number,
      allIn: number,
      expiresAt = now + 86_400,
    ) => {
      sqlite
        .prepare(
          `INSERT INTO price_observations (
             id, parity_key, merchant, region_bucket, currency, tier_flag, promo_flag,
             base_price_minor, mandatory_fees_minor, tax_minor, discount_minor,
             all_in_price_minor, adapter_version, observed_at, expires_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, '0.2.0', ?, ?)`,
        )
        .run(id, parityKey, merchant, 'US-CA-SFO', currency, tier, promo, base, fees, tax, allIn, now, expiresAt);
    };

    // 29 rows for 'bestbuy' -> MUST be excluded from /v1/index/summary!
    for (let i = 0; i < 29; i += 1) {
      insertRow(
        `bb-${i}`,
        i.toString(16).padStart(32, '0'),
        'bestbuy',
        'USD',
        'guest',
        'none',
        10000,
        0,
        800,
        10800,
      );
    }

    // 30 rows for 'temu' -> MUST be included (15 pairs across 15 parity keys? Wait: 10 guest/member pairs + 10 extra guest = 30!)
    // Pairs 0..5 (6 pairs): member > guest; Pairs 6..9 (4 pairs): member == guest -> 60.0% gap rate!
    for (let i = 0; i < 10; i += 1) {
      const pk = (100 + i).toString(16).padStart(32, '0');
      insertRow(`t-g-${i}`, pk, 'temu', 'USD', 'guest', 'promo_conditional', 1000, 200, 100, 1300);
      insertRow(
        `t-m-${i}`,
        pk,
        'temu',
        'USD',
        'member_paid',
        'promo_conditional',
        1000,
        i < 6 ? 300 : 200,
        100,
        i < 6 ? 1400 : 1300,
      );
    }
    for (let i = 0; i < 10; i += 1) {
      insertRow(
        `t-x-${i}`,
        (200 + i).toString(16).padStart(32, '0'),
        'temu',
        'USD',
        'guest',
        'none',
        1000,
        200,
        100,
        1300,
      );
    }

    // Expired rows must never count toward k=30
    for (let i = 0; i < 5; i += 1) {
      insertRow(
        `exp-${i}`,
        (300 + i).toString(16).padStart(32, '0'),
        'bestbuy',
        'USD',
        'guest',
        'none',
        10000,
        0,
        800,
        10800,
        now - 10,
      );
    }

    const res = await worker.fetch(
      new Request('https://parity.local/v1/index/summary'),
      { DB: db },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as PublicIndexResponse;
    expect(body.min_k_anonymity).toBe(30);
    expect(body.brands).toHaveLength(1);
    expect(body.brands[0]?.merchant).toBe('temu');
    expect(body.brands[0]?.sample_count).toBe(30);
    expect(body.brands[0]?.comparable_pairs_count).toBe(10);
    expect(body.brands[0]?.member_vs_guest_gap_rate_pct).toBe(60);
    expect(body.brands[0]?.median_markup_pct).toBe(30); // (1300-1000)/1000 = 30.0%
    expect(body.brands[0]?.median_mandatory_fee_pct).toBe(20); // 200/1000 = 20.0%
    expect(body.brands[0]?.promo_conditional_rate_pct).toBe(66.7); // 20/30

    // Filtering explicitly for bestbuy (n=29 active) STILL returns empty list
    const filtered = (await (
      await worker.fetch(
        new Request('https://parity.local/v1/index/summary?merchant=bestbuy'),
        { DB: db },
      )
    ).json()) as PublicIndexResponse;
    expect(filtered.brands).toEqual([]);

    // Invalid merchant filter -> 400
    const bad = await worker.fetch(
      new Request('https://parity.local/v1/index/summary?merchant=unknown'),
      { DB: db },
    );
    expect(bad.status).toBe(400);
  });
});
