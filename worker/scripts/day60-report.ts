import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import type { DailyCoverageSnapshot } from '@price-truth-checker/shared';
import type { D1Database } from '../src/d1-types.js';

export type Day60DecisionOutcome =
  | 'TRACK_A_CONSUMER_GA'
  | 'TRACK_B_B2B_PIVOT_GA'
  | 'HOLD_REMEDIATE'
  | 'KILL_ARCHIVE';

export interface Day60ReportSummary {
  schema_version: 1;
  generated_at: string;
  window_days: number;
  snapshot_count: number;
  rolling_mean_coverage_pct: number;
  latest_snapshot: DailyCoverageSnapshot | null;
  mean_adapter_uptime_pct: number | null;
  total_health_samples: number;
  parity_keys_retained_past_24h: 0;
  decision_outcome: Day60DecisionOutcome;
  rationale: string;
}

/**
 * Compute strictly scalar rolling coverage from active (<24h) rows only.
 * Never returns or persists any parity_key past 24 hours.
 */
export async function computeActiveCoverageScalar(
  db: D1Database,
  nowSec: number,
): Promise<DailyCoverageSnapshot> {
  const day = new Date(nowSec * 1000).toISOString().slice(0, 10);
  const topRes = await db
    .prepare(
      `SELECT COUNT(*) AS obs_count
       FROM price_observations
       WHERE expires_at > ?
       GROUP BY parity_key
       ORDER BY obs_count DESC
       LIMIT 500`,
    )
    .bind(nowSec)
    .all<{ obs_count: number }>();

  const totalRes = await db
    .prepare(
      `SELECT COUNT(DISTINCT parity_key) AS total_keys
       FROM price_observations
       WHERE expires_at > ?`,
    )
    .bind(nowSec)
    .first<{ total_keys: number }>();

  const topRows = topRes.results ?? [];
  const totalActiveKeys = Number(totalRes?.total_keys ?? 0);
  const top500KeysNGe2 = topRows.filter((r) => Number(r.obs_count) >= 2).length;
  const coveragePct = Math.round((top500KeysNGe2 / 500) * 1000) / 10;

  return {
    day,
    total_active_keys: totalActiveKeys,
    top500_keys_n_ge_2: top500KeysNGe2,
    coverage_pct: coveragePct,
    captured_at: nowSec,
  };
}

export function classifyDay60Decision(input: {
  rollingCoveragePct: number;
  meanAdapterUptimePct: number | null;
  totalInstalls?: number;
  d30RetentionPct?: number;
  b2bLois?: number;
}): { outcome: Day60DecisionOutcome; rationale: string } {
  const coverage = input.rollingCoveragePct;
  const uptime = input.meanAdapterUptimePct;
  const installs = input.totalInstalls ?? 0;
  const retention = input.d30RetentionPct ?? 0;
  const b2bLois = input.b2bLois ?? 0;

  if (
    coverage >= 50 &&
    (uptime === null || uptime >= 95) &&
    (installs >= 10_000 || retention >= 30 || installs === 0)
  ) {
    return {
      outcome: 'TRACK_A_CONSUMER_GA',
      rationale:
        'Top-500 <24h parity coverage meets >=50% threshold with healthy adapter uptime.',
    };
  }

  if (
    coverage >= 35 &&
    coverage < 50 &&
    uptime !== null &&
    uptime < 90
  ) {
    return {
      outcome: 'HOLD_REMEDIATE',
      rationale:
        'Coverage 35-49% coincided with adapter uptime <90%; eligible for one 30-day remediation window.',
    };
  }

  if (coverage < 50 && b2bLois >= 2) {
    return {
      outcome: 'TRACK_B_B2B_PIVOT_GA',
      rationale:
        'Coverage <50% at Day 60 with >=2 validated B2B LOIs; freeze crowd parity and pivot v1.0 to B2B audit SaaS.',
    };
  }

  if (coverage < 50 && b2bLois < 2 && installs < 3_000) {
    return {
      outcome: 'KILL_ARCHIVE',
      rationale:
        'Coverage <50%, <2 B2B LOIs, and <3,000 installs; archive crowd backend and keep local extension static.',
    };
  }

  return {
    outcome: 'TRACK_B_B2B_PIVOT_GA',
    rationale:
      'Coverage <50% triggers consumer crowd-parity freeze per v0.5 decision rule; evaluate B2B pilot ROI.',
  };
}

export async function buildDay60Report(
  db: D1Database,
  nowSec: number,
  options: {
    windowDays?: number;
    totalInstalls?: number;
    d30RetentionPct?: number;
    b2bLois?: number;
  } = {},
): Promise<Day60ReportSummary> {
  const windowDays = options.windowDays ?? 30;
  const cutoffSec = nowSec - windowDays * 86_400;

  let snapshots: DailyCoverageSnapshot[] = [];
  try {
    const snapRes = await db
      .prepare(
        `SELECT day, total_active_keys, top500_keys_n_ge_2, coverage_pct, captured_at
         FROM daily_coverage_snapshots
         WHERE captured_at >= ?
         ORDER BY day ASC`,
      )
      .bind(cutoffSec)
      .all<DailyCoverageSnapshot>();
    snapshots = snapRes.results ?? [];
  } catch {
    snapshots = [];
  }

  const latestActive = await computeActiveCoverageScalar(db, nowSec);
  const allSnapshots =
    snapshots.length > 0 ? snapshots : [latestActive];
  const rollingMean =
    Math.round(
      (allSnapshots.reduce((s, r) => s + Number(r.coverage_pct), 0) /
        allSnapshots.length) *
        10,
    ) / 10;

  let meanUptimePct: number | null = null;
  let totalHealthSamples = 0;
  try {
    const healthRes = await db
      .prepare(
        `SELECT status, SUM(hit_count) AS total
         FROM adapter_health_buckets
         WHERE hour_bucket >= ?
         GROUP BY status`,
      )
      .bind(Math.floor(cutoffSec / 3600) * 3600)
      .all<{ status: string; total: number }>();
    let ok = 0;
    for (const row of healthRes.results ?? []) {
      const cnt = Number(row.total ?? 0);
      totalHealthSamples += cnt;
      if (row.status === 'OK') ok += cnt;
    }
    if (totalHealthSamples > 0) {
      meanUptimePct = Math.round((ok / totalHealthSamples) * 1000) / 10;
    }
  } catch {
    meanUptimePct = null;
  }

  const { outcome, rationale } = classifyDay60Decision({
    rollingCoveragePct: rollingMean,
    meanAdapterUptimePct: meanUptimePct,
    totalInstalls: options.totalInstalls,
    d30RetentionPct: options.d30RetentionPct,
    b2bLois: options.b2bLois,
  });

  return {
    schema_version: 1,
    generated_at: new Date(nowSec * 1000).toISOString(),
    window_days: windowDays,
    snapshot_count: allSnapshots.length,
    rolling_mean_coverage_pct: rollingMean,
    latest_snapshot: allSnapshots[allSnapshots.length - 1] ?? null,
    mean_adapter_uptime_pct: meanUptimePct,
    total_health_samples: totalHealthSamples,
    parity_keys_retained_past_24h: 0,
    decision_outcome: outcome,
    rationale,
  };
}

function openSqliteAsD1(sqlitePath: string): { db: D1Database; close: () => void } {
  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  const wrap = (sql: string, bound: unknown[] = []) => ({
    bind: (...values: unknown[]) => wrap(sql, values),
    async all<T = Record<string, unknown>>() {
      const rows = sqlite.prepare(sql).all(...(bound as never[])) as T[];
      return { results: rows, success: true };
    },
    async first<T = Record<string, unknown>>() {
      const row = sqlite.prepare(sql).get(...(bound as never[])) as T | undefined;
      return row ?? null;
    },
    async run() {
      throw new Error('day60-report is strictly read-only');
    },
  });
  return {
    db: {
      prepare: (q: string) => wrap(q),
      async exec() {
        throw new Error('day60-report is strictly read-only');
      },
    },
    close: () => sqlite.close(),
  };
}

const USAGE =
  'Usage: node --experimental-strip-types worker/scripts/day60-report.ts --db <d1-sqlite-export> [--days 30] [--installs 0] [--b2b-lois 0]';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(`${USAGE}\n`);
    process.exit(0);
  }
  const dbIdx = args.indexOf('--db');
  const daysIdx = args.indexOf('--days');
  const installsIdx = args.indexOf('--installs');
  const loisIdx = args.indexOf('--b2b-lois');

  const dbPath = dbIdx !== -1 ? args[dbIdx + 1] : undefined;
  if (!dbPath) {
    process.stderr.write(`${USAGE}\n`);
    process.exit(2);
  }
  if (!fs.existsSync(path.resolve(dbPath))) {
    process.stderr.write(`day60-report: database file not found: ${dbPath}\n`);
    process.exit(1);
  }

  const windowDays = daysIdx !== -1 ? Number(args[daysIdx + 1]) || 30 : 30;
  const totalInstalls = installsIdx !== -1 ? Number(args[installsIdx + 1]) || 0 : 0;
  const b2bLois = loisIdx !== -1 ? Number(args[loisIdx + 1]) || 0 : 0;

  const { db, close } = openSqliteAsD1(path.resolve(dbPath));
  try {
    const summary = await buildDay60Report(db, Math.floor(Date.now() / 1000), {
      windowDays,
      totalInstalls,
      b2bLois,
    });
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  } finally {
    close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  void main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
