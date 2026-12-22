import {
  createDefaultManifest,
  isValidParityKey,
  MERCHANT_IDS,
  validateObservationPayload,
  type BucketStats,
  type ParityResponse,
  type PublicIndexResponse,
  type TierFlag,
} from '@price-truth-checker/shared';
import type {
  ExecutionContextLike,
  RateLimitBindingLike,
  ScheduledControllerLike,
  WorkerEnv,
} from './d1-types.js';
import { EphemeralRateLimiter } from './rate-limit.js';
import {
  bucketTimestampTo300s,
  computeBucketStats,
  computeConfidence,
  computeMaxDeltaPct,
  computePublicIndexSummaries,
  DAY_SECONDS,
  isTenXOutlier,
  MIN_INDEX_SAMPLE_COUNT,
  type ActiveObservationRow,
  type IndexObservationRow,
} from './stats.js';

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
};

const READ_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const READ_LIMIT_PER_MIN = 60;
const WRITE_LIMIT_PER_HOUR = 20;
export const MAX_OBSERVATION_BODY_BYTES = 16 * 1024; // 16 KiB strict body cap
export const STALE_CRON_THRESHOLD_SEC = 7200; // Alert if cron older than 2 hours

type RouteClass = 'health' | 'manifest' | 'parity' | 'observations' | 'index' | 'other';

interface SystemHealthRow {
  last_cron_at: number;
  last_cron_deleted_obs: number;
  last_cron_deleted_buckets: number;
}

export interface AggregateMetricsSnapshot {
  byRouteStatus: Record<RouteClass, Record<string, number>>;
}

export interface WorkerRuntimeOptions {
  nowSec?: () => number;
  rateLimiter?: EphemeralRateLimiter;
}

function resolveWriteCorsOrigin(request: Request, env: WorkerEnv): string {
  const allowlistRaw = env.ALLOWED_WRITE_ORIGINS?.trim();
  if (!allowlistRaw) return '*';
  const reqOrigin = request.headers.get('Origin')?.trim() ?? '';
  if (!reqOrigin) return allowlistRaw.split(',')[0]?.trim() || '*';
  const allowed = allowlistRaw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return allowed.includes(reqOrigin) ? reqOrigin : allowed[0] ?? 'null';
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SECURITY_HEADERS,
      ...READ_CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function getManifestIssuedAt(env: WorkerEnv): string | null {
  if (env.SELECTOR_MANIFEST_JSON) {
    try {
      const parsed = JSON.parse(env.SELECTOR_MANIFEST_JSON) as { issued_at?: unknown };
      if (typeof parsed.issued_at === 'string' && parsed.issued_at) {
        return parsed.issued_at;
      }
    } catch {
      return null;
    }
  }
  return createDefaultManifest().issued_at;
}

async function readBodyWithinLimit(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; status: 413; message: string }> {
  const clHeader = request.headers.get('Content-Length');
  if (clHeader !== null) {
    const parsedLength = Number.parseInt(clHeader, 10);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        message: `Request body exceeds ${maxBytes} bytes limit.`,
      };
    }
  }

  if (!request.body) {
    return { ok: true, text: '' };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return {
          ok: false,
          status: 413,
          message: `Request body exceeds ${maxBytes} bytes limit.`,
        };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: true, text: '' };
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

async function checkRateLimit(
  limiter: EphemeralRateLimiter,
  binding: RateLimitBindingLike | undefined,
  request: Request,
  scope: 'read' | 'write',
  limit: number,
  windowSec: number,
  nowSec: number,
  salt?: string,
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const rateKey = await limiter.deriveEphemeralKey(request, scope, nowSec, salt);
  if (binding) {
    try {
      const edgeOutcome = await binding.limit({ key: rateKey });
      if (!edgeOutcome.success) {
        return { allowed: false, retryAfterSec: 60 };
      }
    } catch {
      // Fall through to ephemeral in-memory limiter if edge binding fails transiently
    }
  }
  return limiter.check(rateKey, limit, windowSec, nowSec);
}

async function refreshBucketCache(
  env: WorkerEnv,
  parityKey: string,
  tierFlag: TierFlag,
  nowSec: number,
): Promise<number> {
  const result = await env.DB.prepare(
    `SELECT tier_flag, currency, all_in_price_minor, mandatory_fees_minor, observed_at, expires_at
     FROM price_observations
     WHERE parity_key = ? AND tier_flag = ? AND expires_at > ?`,
  )
    .bind(parityKey, tierFlag, nowSec)
    .all<ActiveObservationRow>();

  const rows = result.results ?? [];
  if (rows.length === 0) return 0;

  const stats = computeBucketStats(rows);
  const maxExpiry = Math.max(...rows.map((r) => r.expires_at));
  await env.DB.prepare(
    `INSERT INTO parity_bucket_cache (
       parity_key, tier_flag, sample_count, min_all_in_minor, p25_all_in_minor,
       median_all_in_minor, max_all_in_minor, median_fees_minor, updated_at, expires_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(parity_key, tier_flag) DO UPDATE SET
       sample_count = excluded.sample_count,
       min_all_in_minor = excluded.min_all_in_minor,
       p25_all_in_minor = excluded.p25_all_in_minor,
       median_all_in_minor = excluded.median_all_in_minor,
       max_all_in_minor = excluded.max_all_in_minor,
       median_fees_minor = excluded.median_fees_minor,
       updated_at = excluded.updated_at,
       expires_at = excluded.expires_at`,
  )
    .bind(
      parityKey,
      tierFlag,
      stats.sample_count,
      stats.min_all_in_minor,
      stats.p25_all_in_minor,
      stats.median_all_in_minor,
      stats.max_all_in_minor,
      stats.median_fees_minor,
      nowSec,
      maxExpiry,
    )
    .run();

  return stats.sample_count;
}

export async function purgeExpiredRows(
  env: WorkerEnv,
  nowSec: number,
): Promise<{ deletedObservations: number; deletedBuckets: number }> {
  const obsRes = await env.DB.prepare(
    'DELETE FROM price_observations WHERE expires_at <= ?',
  )
    .bind(nowSec)
    .run();
  const cacheRes = await env.DB.prepare(
    'DELETE FROM parity_bucket_cache WHERE expires_at <= ?',
  )
    .bind(nowSec)
    .run();

  const deletedObservations = obsRes.meta?.changes ?? 0;
  const deletedBuckets = cacheRes.meta?.changes ?? 0;

  // Record aggregate non-PII cron heartbeat (single row id=1)
  try {
    await env.DB.prepare(
      `INSERT INTO system_health (
         id, last_cron_at, last_cron_deleted_obs, last_cron_deleted_buckets
       ) VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         last_cron_at = excluded.last_cron_at,
         last_cron_deleted_obs = excluded.last_cron_deleted_obs,
         last_cron_deleted_buckets = excluded.last_cron_deleted_buckets`,
    )
      .bind(nowSec, deletedObservations, deletedBuckets)
      .run();
  } catch {
    // Gracefully skip if running against a pre-0003 schema during migration window
  }

  return { deletedObservations, deletedBuckets };
}

export function createWorker(options: WorkerRuntimeOptions = {}) {
  const limiter = options.rateLimiter ?? new EphemeralRateLimiter();
  const getNowSec = options.nowSec ?? (() => Math.floor(Date.now() / 1000));

  // Strictly PII-free aggregate HTTP counters (route class + status code only)
  const metrics: AggregateMetricsSnapshot['byRouteStatus'] = {
    health: {},
    manifest: {},
    parity: {},
    observations: {},
    index: {},
    other: {},
  };

  const recordMetric = (routeClass: RouteClass, status: number): void => {
    const bucket = metrics[routeClass];
    const key = String(status);
    bucket[key] = (bucket[key] ?? 0) + 1;
  };

  async function handleGetParity(
    request: Request,
    url: URL,
    env: WorkerEnv,
    parityKey: string,
    nowSec: number,
  ): Promise<Response> {
    if (!isValidParityKey(parityKey)) {
      return jsonResponse(
        { error: 'INVALID_PARITY_KEY', message: 'parity_key must be 32 lowercase hex chars.' },
        400,
      );
    }

    const rate = await checkRateLimit(
      limiter,
      env.RL_READ,
      request,
      'read',
      READ_LIMIT_PER_MIN,
      60,
      nowSec,
      env.RATE_LIMIT_SALT,
    );
    if (!rate.allowed) {
      return jsonResponse(
        { error: 'RATE_LIMITED', message: 'Read rate limit exceeded.' },
        429,
        { 'Retry-After': String(rate.retryAfterSec) },
      );
    }

    const currencyParam = url.searchParams.get('currency')?.toUpperCase() ?? null;
    if (currencyParam && !/^[A-Z]{3}$/.test(currencyParam)) {
      return jsonResponse(
        { error: 'INVALID_CURRENCY', message: 'currency must be ISO-4217 3 letters.' },
        400,
      );
    }

    const queryResult = currencyParam
      ? await env.DB.prepare(
          `SELECT tier_flag, currency, all_in_price_minor, mandatory_fees_minor, observed_at, expires_at
           FROM price_observations
           WHERE parity_key = ? AND currency = ? AND expires_at > ?`,
        )
          .bind(parityKey, currencyParam, nowSec)
          .all<ActiveObservationRow>()
      : await env.DB.prepare(
          `SELECT tier_flag, currency, all_in_price_minor, mandatory_fees_minor, observed_at, expires_at
           FROM price_observations
           WHERE parity_key = ? AND expires_at > ?`,
        )
          .bind(parityKey, nowSec)
          .all<ActiveObservationRow>();

    const rows = queryResult.results ?? [];
    const tiers: Partial<Record<TierFlag, BucketStats>> = {};
    const grouped = new Map<TierFlag, ActiveObservationRow[]>();
    let resolvedCurrency = currencyParam ?? '';
    let maxExpiry = 0;

    for (const row of rows) {
      if (!resolvedCurrency) resolvedCurrency = row.currency;
      if (row.expires_at > maxExpiry) maxExpiry = row.expires_at;
      const list = grouped.get(row.tier_flag) ?? [];
      list.push(row);
      grouped.set(row.tier_flag, list);
    }

    for (const [tier, tierRows] of grouped.entries()) {
      tiers[tier] = computeBucketStats(tierRows);
    }

    const totalSamples = rows.length;
    const response: ParityResponse = {
      parity_key: parityKey,
      currency: resolvedCurrency || 'USD',
      ttl_remaining_sec: maxExpiry > nowSec ? maxExpiry - nowSec : 0,
      tiers,
      max_delta_pct: computeMaxDeltaPct(tiers),
      confidence: computeConfidence(totalSamples),
    };

    return jsonResponse(response, 200, {
      'Cache-Control': 'public, max-age=60',
    });
  }

  async function handleGetIndexSummary(
    request: Request,
    url: URL,
    env: WorkerEnv,
    nowSec: number,
  ): Promise<Response> {
    const rate = await checkRateLimit(
      limiter,
      env.RL_READ,
      request,
      'read',
      READ_LIMIT_PER_MIN,
      60,
      nowSec,
      env.RATE_LIMIT_SALT,
    );
    if (!rate.allowed) {
      return jsonResponse(
        { error: 'RATE_LIMITED', message: 'Read rate limit exceeded.' },
        429,
        { 'Retry-After': String(rate.retryAfterSec) },
      );
    }

    const currencyParam = url.searchParams.get('currency')?.toUpperCase() ?? null;
    if (currencyParam && !/^[A-Z]{3}$/.test(currencyParam)) {
      return jsonResponse(
        { error: 'INVALID_CURRENCY', message: 'currency must be ISO-4217 3 letters.' },
        400,
      );
    }

    const merchantParam = url.searchParams.get('merchant')?.toLowerCase() ?? null;
    if (
      merchantParam &&
      !MERCHANT_IDS.includes(merchantParam as (typeof MERCHANT_IDS)[number])
    ) {
      return jsonResponse(
        { error: 'INVALID_MERCHANT', message: 'merchant is not supported.' },
        400,
      );
    }

    const conditions = ['expires_at > ?'];
    const bindings: unknown[] = [nowSec];
    if (currencyParam) {
      conditions.push('currency = ?');
      bindings.push(currencyParam);
    }
    if (merchantParam) {
      conditions.push('merchant = ?');
      bindings.push(merchantParam);
    }

    const queryResult = await env.DB.prepare(
      `SELECT parity_key, merchant, currency, tier_flag, promo_flag,
              base_price_minor, mandatory_fees_minor, all_in_price_minor
       FROM price_observations
       WHERE ${conditions.join(' AND ')}`,
    )
      .bind(...bindings)
      .all<IndexObservationRow>();

    const brands = computePublicIndexSummaries(
      queryResult.results ?? [],
      MIN_INDEX_SAMPLE_COUNT,
    );
    const payload: PublicIndexResponse = {
      schema_version: 2,
      min_k_anonymity: 30,
      generated_at: nowSec,
      window_sec: DAY_SECONDS,
      brands,
    };

    return jsonResponse(payload, 200, {
      'Cache-Control': 'public, max-age=300',
    });
  }

  async function handlePostObservation(
    request: Request,
    env: WorkerEnv,
    nowSec: number,
  ): Promise<Response> {
    const corsOrigin = resolveWriteCorsOrigin(request, env);
    const writeCorsHeaders: Record<string, string> = {
      'Access-Control-Allow-Origin': corsOrigin,
      ...(corsOrigin !== '*' ? { Vary: 'Origin' } : {}),
    };

    const rate = await checkRateLimit(
      limiter,
      env.RL_WRITE,
      request,
      'write',
      WRITE_LIMIT_PER_HOUR,
      3600,
      nowSec,
      env.RATE_LIMIT_SALT,
    );
    if (!rate.allowed) {
      return jsonResponse(
        { error: 'RATE_LIMITED', message: 'Write rate limit exceeded.' },
        429,
        { ...writeCorsHeaders, 'Retry-After': String(rate.retryAfterSec) },
      );
    }

    const contentType = request.headers.get('Content-Type') ?? '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return jsonResponse(
        { error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Content-Type must be application/json.' },
        415,
        writeCorsHeaders,
      );
    }

    const bodyRead = await readBodyWithinLimit(request, MAX_OBSERVATION_BODY_BYTES);
    if (!bodyRead.ok) {
      return jsonResponse(
        { error: 'PAYLOAD_TOO_LARGE', message: bodyRead.message },
        413,
        writeCorsHeaders,
      );
    }

    let rawBody: unknown;
    try {
      rawBody = JSON.parse(bodyRead.text);
    } catch {
      return jsonResponse(
        { error: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
        400,
        writeCorsHeaders,
      );
    }

    const validation = validateObservationPayload(rawBody);
    if (!validation.ok) {
      return jsonResponse(
        {
          error: validation.code,
          message: validation.message,
          ...(validation.unknownFields
            ? { unknown_fields: validation.unknownFields }
            : {}),
        },
        validation.status,
        writeCorsHeaders,
      );
    }

    const obs = validation.value;

    // Outlier check (>10x median deviation when n >= 5)
    const existingRes = await env.DB.prepare(
      `SELECT all_in_price_minor
       FROM price_observations
       WHERE parity_key = ? AND tier_flag = ? AND currency = ? AND expires_at > ?`,
    )
      .bind(obs.parity_key, obs.tier_flag, obs.currency, nowSec)
      .all<{ all_in_price_minor: number }>();

    const existingValues = (existingRes.results ?? []).map(
      (r) => r.all_in_price_minor,
    );
    if (isTenXOutlier(obs.all_in_price_minor, existingValues)) {
      return jsonResponse(
        {
          error: 'OUTLIER_REJECTED',
          message: 'Observation deviates more than 10x from active median.',
        },
        422,
        writeCorsHeaders,
      );
    }

    // Round timestamp to 300s boundary; deliberately ignore Cookie / IP / User-Agent / Referer
    const observedAt = bucketTimestampTo300s(nowSec);
    const expiresAt = observedAt + DAY_SECONDS;
    const id = crypto.randomUUID();

    await env.DB.prepare(
      `INSERT INTO price_observations (
         id, parity_key, merchant, region_bucket, currency, tier_flag, promo_flag,
         base_price_minor, mandatory_fees_minor, tax_minor, discount_minor,
         all_in_price_minor, adapter_version, observed_at, expires_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        obs.parity_key,
        obs.merchant,
        obs.region_bucket,
        obs.currency,
        obs.tier_flag,
        obs.promo_flag,
        obs.base_price_minor,
        obs.mandatory_fees_minor,
        obs.tax_minor,
        obs.discount_minor,
        obs.all_in_price_minor,
        obs.adapter_version,
        observedAt,
        expiresAt,
      )
      .run();

    const bucketSampleCount = await refreshBucketCache(
      env,
      obs.parity_key,
      obs.tier_flag,
      nowSec,
    );

    return jsonResponse(
      { accepted: true, bucket_sample_count: bucketSampleCount },
      202,
      writeCorsHeaders,
    );
  }

  return {
    rateLimiter: limiter,
    getMetricsSnapshot(): AggregateMetricsSnapshot {
      return {
        byRouteStatus: {
          health: { ...metrics.health },
          manifest: { ...metrics.manifest },
          parity: { ...metrics.parity },
          observations: { ...metrics.observations },
          index: { ...metrics.index },
          other: { ...metrics.other },
        },
      };
    },
    async fetch(
      request: Request,
      env: WorkerEnv,
      _ctx?: ExecutionContextLike,
    ): Promise<Response> {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: { ...SECURITY_HEADERS, ...READ_CORS_HEADERS },
        });
      }

      const url = new URL(request.url);
      const nowSec = getNowSec();
      let routeClass: RouteClass = 'other';
      let response: Response;

      if (request.method === 'GET' && url.pathname === '/v1/health') {
        routeClass = 'health';
        try {
          const check = await env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
          let healthRow: SystemHealthRow | null = null;
          try {
            healthRow = await env.DB.prepare(
              `SELECT last_cron_at, last_cron_deleted_obs, last_cron_deleted_buckets
               FROM system_health WHERE id = 1`,
            ).first<SystemHealthRow>();
          } catch {
            healthRow = null;
          }
          const lastCronAt = healthRow?.last_cron_at ?? 0;
          const lastCronAgeSec = lastCronAt > 0 ? Math.max(0, nowSec - lastCronAt) : null;
          const staleAlert =
            lastCronAgeSec !== null && lastCronAgeSec > STALE_CRON_THRESHOLD_SEC;

          response = jsonResponse({
            status: staleAlert ? 'stale' : 'ok',
            d1_ok: check?.ok === 1,
            last_cron_age_sec: lastCronAgeSec,
            last_cron_deleted_obs: healthRow?.last_cron_deleted_obs ?? 0,
            last_cron_deleted_buckets: healthRow?.last_cron_deleted_buckets ?? 0,
            manifest_issued_at: getManifestIssuedAt(env),
            stale_alert: staleAlert,
          });
        } catch {
          response = jsonResponse(
            {
              status: 'error',
              d1_ok: false,
              last_cron_age_sec: null,
              last_cron_deleted_obs: 0,
              last_cron_deleted_buckets: 0,
              manifest_issued_at: getManifestIssuedAt(env),
              stale_alert: true,
            },
            500,
          );
        }
      } else if (
        request.method === 'GET' &&
        url.pathname === '/v1/selectors/manifest.json'
      ) {
        routeClass = 'manifest';
        if (env.SELECTOR_MANIFEST_JSON) {
          response = new Response(env.SELECTOR_MANIFEST_JSON, {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'public, max-age=3600',
              ...SECURITY_HEADERS,
              ...READ_CORS_HEADERS,
            },
          });
        } else {
          response = jsonResponse(createDefaultManifest(), 200, {
            'Cache-Control': 'public, max-age=3600',
          });
        }
      } else if (
        request.method === 'GET' &&
        url.pathname === '/v1/index/summary'
      ) {
        routeClass = 'index';
        response = await handleGetIndexSummary(request, url, env, nowSec);
      } else if (
        request.method === 'GET' &&
        url.pathname.startsWith('/v1/parity/')
      ) {
        routeClass = 'parity';
        const key = decodeURIComponent(url.pathname.slice('/v1/parity/'.length));
        response = await handleGetParity(request, url, env, key, nowSec);
      } else if (
        request.method === 'POST' &&
        url.pathname === '/v1/observations'
      ) {
        routeClass = 'observations';
        response = await handlePostObservation(request, env, nowSec);
      } else {
        response = jsonResponse({ error: 'NOT_FOUND' }, 404);
      }

      recordMetric(routeClass, response.status);
      return response;
    },

    async scheduled(
      controller: ScheduledControllerLike,
      env: WorkerEnv,
      _ctx?: ExecutionContextLike,
    ): Promise<void> {
      const nowSec = controller.scheduledTime
        ? Math.floor(controller.scheduledTime / 1000)
        : getNowSec();
      await purgeExpiredRows(env, nowSec);
    },
  };
}

const defaultWorker = createWorker();
export default defaultWorker;
