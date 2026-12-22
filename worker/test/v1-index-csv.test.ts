import { describe, expect, it } from 'vitest';
import {
  WEEKLY_INDEX_CSV_HEADER,
  type PublicIndexResponse,
} from '@price-truth-checker/shared';
import { createWorker } from '../src/index.js';
import { createLocalD1 } from './d1-harness.js';

describe('worker/v1.0 — anti-differencing weekly CSV index export', () => {
  it('serves GET /v1/index/summary?format=csv and /v1/index/weekly.csv while preserving JSON schema v2', async () => {
    const { db, sqlite } = createLocalD1();
    const now = 1_766_380_200; // 2025-12-22T05:10:00Z
    const worker = createWorker({ nowSec: () => now });

    const insertRow = (
      id: string,
      parityKey: string,
      merchant: string,
      tier: string,
      allIn: number,
    ) => {
      sqlite
        .prepare(
          `INSERT INTO price_observations (
             id, parity_key, merchant, region_bucket, currency, tier_flag, promo_flag,
             base_price_minor, mandatory_fees_minor, tax_minor, discount_minor,
             all_in_price_minor, adapter_version, observed_at, expires_at
           ) VALUES (?, ?, ?, 'US-CA-SFO', 'USD', ?, 'none', 10000, 1500, 500, 0, ?, '0.3.0', ?, ?)`,
        )
        .run(id, parityKey, merchant, tier, allIn, now, now + 86_400);
    };

    // 29 rows for bestbuy -> MUST be excluded from JSON and CSV
    for (let i = 0; i < 29; i += 1) {
      insertRow(`bb-${i}`, i.toString(16).padStart(32, '0'), 'bestbuy', 'guest', 12000);
    }
    // 37 rows for temu -> MUST appear with sample_tier 30-99, never leaking exact 37
    for (let i = 0; i < 37; i += 1) {
      insertRow(`tm-${i}`, (100 + i).toString(16).padStart(32, '0'), 'temu', 'guest', 12000);
    }

    // JSON remains 100% backward-compatible
    const jsonRes = await worker.fetch(
      new Request('https://parity.local/v1/index/summary'),
      { DB: db },
    );
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers.get('Cache-Control')).toBe('public, max-age=300');
    const jsonBody = (await jsonRes.json()) as PublicIndexResponse;
    expect(jsonBody.schema_version).toBe(2);
    expect(jsonBody.min_k_anonymity).toBe(30);
    expect(jsonBody.brands).toHaveLength(1);
    expect(jsonBody.brands[0]?.merchant).toBe('temu');
    expect(jsonBody.brands[0]?.sample_count).toBe(37);

    // Both CSV routes return identical anti-differencing CSV
    for (const path of ['/v1/index/summary?format=csv', '/v1/index/weekly.csv']) {
      const csvRes = await worker.fetch(new Request(`https://parity.local${path}`), {
        DB: db,
      });
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
      expect(csvRes.headers.get('Cache-Control')).toBe('public, max-age=300');
      const text = await csvRes.text();
      const lines = text.trim().split('\n');
      expect(lines[0]).toBe(WEEKLY_INDEX_CSV_HEADER);
      expect(lines).toHaveLength(2);
      expect(text).toContain(',temu,USD,30-99,20.0,15.0,,0.0');
      expect(text).not.toContain('bestbuy');
      expect(text).not.toContain(',37,');
    }

    // Invalid format -> 400
    const badFormat = await worker.fetch(
      new Request('https://parity.local/v1/index/summary?format=xml'),
      { DB: db },
    );
    expect(badFormat.status).toBe(400);
  });
});
