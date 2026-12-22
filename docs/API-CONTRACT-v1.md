# API Contract v1.0 — Cloudflare Worker Parity & Index API (`FROZEN`)

> **Status:** Frozen for `v1.x` (additive non-breaking extensions only)  
> **Base URL (Default):** `https://api.price-truth-checker.app`  
> **Worker Entrypoint:** [`worker/src/index.ts`](../worker/src/index.ts)  
> **Compliance Spec:** [`COMPLIANCE-SPEC-v1.md`](./COMPLIANCE-SPEC-v1.md)

---

## 1. Global Transport, Security & Rate-Limiting Rules

- **Security Headers:** Every response sets `X-Content-Type-Options: nosniff`.
- **CORS:** `GET` / `OPTIONS` expose `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, POST, OPTIONS`, `Access-Control-Allow-Headers: Content-Type`. `POST` routes honor `env.ALLOWED_WRITE_ORIGINS` (setting `Vary: Origin` when restricted).
- **Privacy Transport:** Clients send `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`. Server never logs or stores IP addresses, `Cookie`, `User-Agent`, or `Referer`.
- **Rate Limits:**
  - `RL_READ`: `60/min` (read routes)
  - `RL_WRITE`: `20/hr` in-memory ephemeral limiter (+ `20/min` edge binding) for `POST /v1/observations`
  - `RL_HEALTH`: `10/hr` for `POST /v1/health-event`
- **Body Size Caps:** `16 KiB` for `POST /v1/observations`, `2 KiB` for `POST /v1/health-event` (exceeding returns `413 PAYLOAD_TOO_LARGE`).

---

## 2. Endpoints

### 2.1 `GET /v1/health`

Returns non-PII operational status, D1 connectivity, hourly cron purge freshness, manifest `issued_at`, and rolling 24h drift status.

- **200 OK:**
  ```json
  {
    "status": "ok | stale | degraded",
    "d1_ok": true,
    "last_cron_age_sec": 120,
    "last_cron_deleted_obs": 14,
    "last_cron_deleted_buckets": 3,
    "manifest_issued_at": "2026-12-22T00:00:00Z",
    "stale_alert": false,
    "drift_alerts": [],
    "adapter_health": []
  }
  ```
- **500 Internal Server Error:** `{ "status": "error", "d1_ok": false, ... }` when D1 probe fails.
- Stale alert triggers when `last_cron_age_sec > 7200` (2 hours).

### 2.2 `POST /v1/health-event`

Accepts opt-in anonymous adapter health counters strictly restricted to the 4-field `HEALTH_EVENT_ALLOW_LIST`.

- **Request Header:** `Content-Type: application/json` (`415` otherwise)
- **Request Body (exact 4 fields):**
  ```json
  {
    "merchant": "jd",
    "adapter_version": "0.3.0",
    "status": "DEGRADED",
    "error_code": "missing_total"
  }
  ```
- **Responses:**
  - `202 Accepted`: `{ "accepted": true }`
  - `400 Bad Request`: `INVALID_JSON` | `UNKNOWN_FIELD` | `MISSING_FIELD` | `INVALID_FIELD`
  - `413 Payload Too Large` (`> 2 KiB`)
  - `415 Unsupported Media Type`
  - `429 Too Many Requests` (`Retry-After` header)

### 2.3 `GET /v1/selectors/manifest.json`

Serves the read-only Ed25519-signed CSS selector manifest and merchant kill-switches.

- **Cache-Control:** `public, max-age=3600`
- **200 OK:** JSON object matching `SelectorManifest` (`schema_version: 1`, `issued_at`, `merchants`, `signature_ed25519`).

### 2.4 `POST /v1/observations`

Accepts opt-in anonymous price observations strictly restricted to the 12-field `OBSERVATION_ALLOW_LIST`.

- **Request Header:** `Content-Type: application/json` (`415` otherwise)
- **Request Body:** Exact 12 fields defined in `COMPLIANCE-SPEC-v1.md` §4.1.
- **Processing:**
  - Rejects unknown fields (`400 UNKNOWN_FIELD`) and missing/invalid fields (`400`).
  - Rejects arithmetic mismatch `> 1` minor unit (`422 MATH_MISMATCH`).
  - Rejects `> 10x` median outliers when active bucket `n >= 5` (`422 OUTLIER_REJECTED`).
  - Floors `observed_at` to `300s` boundary; sets `expires_at = observed_at + 86400`.
  - Refreshes `parity_bucket_cache` for `(parity_key, tier_flag)`.
- **Responses:**
  - `202 Accepted`: `{ "accepted": true, "bucket_sample_count": 3 }`
  - `400` | `413` (`> 16 KiB`) | `415` | `422` | `429`

### 2.5 `GET /v1/parity/:key[?currency=XXX]`

Queries active (`expires_at > nowSec`) anonymous bucket statistics for a single `parity_key`.

- **Path Param:** `:key` must match `^[a-f0-9]{32}$` (`400 INVALID_PARITY_KEY`).
- **Query Param:** Optional `currency` ISO-4217 3 letters (`400 INVALID_CURRENCY`).
- **Cache-Control:** `public, max-age=60`
- **200 OK:**
  ```json
  {
    "parity_key": "0123456789abcdef0123456789abcdef",
    "currency": "USD",
    "ttl_remaining_sec": 43200,
    "tiers": { "guest": { "sample_count": 5, "min_all_in_minor": 1000, "p25_all_in_minor": 1000, "median_all_in_minor": 1100, "max_all_in_minor": 1200, "median_fees_minor": 100, "oldest_observed_at": 1766380200, "newest_observed_at": 1766380500 } },
    "max_delta_pct": 0,
    "confidence": "VERIFIED"
  }
  ```

### 2.6 `GET /v1/index/summary` (JSON — Default)

Aggregates active (`expires_at > nowSec`) brand-level statistics strictly enforcing **`k >= 30`**. Buckets with `< 30` rows are excluded completely.

- **Query Params:**
  - `merchant` (optional): supported 8-merchant enum (`400 INVALID_MERCHANT`).
  - `currency` (optional): ISO-4217 3 letters (`400 INVALID_CURRENCY`).
  - `format` (optional): `json` (default) or `csv` (`400 INVALID_FORMAT`).
- **Cache-Control:** `public, max-age=300`
- **200 OK (`application/json; charset=utf-8`):**
  ```json
  {
    "schema_version": 2,
    "min_k_anonymity": 30,
    "generated_at": 1766380200,
    "window_sec": 86400,
    "brands": [
      {
        "merchant": "temu",
        "currency": "USD",
        "sample_count": 30,
        "guest_sample_count": 20,
        "member_sample_count": 10,
        "comparable_pairs_count": 10,
        "median_markup_pct": 30,
        "median_mandatory_fee_pct": 20,
        "member_vs_guest_gap_rate_pct": 60,
        "promo_conditional_rate_pct": 66.7
      }
    ]
  }
  ```

### 2.7 `GET /v1/index/summary?format=csv` & Alias `GET /v1/index/weekly.csv`

Returns the **anti-differencing weekly CSV snapshot** built via `buildAntiDifferencingIndexSnapshot()` + `formatWeeklyIndexCsv()` (`shared/src/index-export.ts`).

- **Headers:**
  - `Content-Type: text/csv; charset=utf-8`
  - `Content-Disposition: attachment; filename="price-truth-weekly-index.csv"`
  - `Cache-Control: public, max-age=300`
- **Anti-Differencing Guarantees:**
  - Strict `k >= 30` floor (smaller buckets completely absent).
  - Exact `sample_count`, `guest_sample_count`, `member_sample_count`, and `comparable_pairs_count` are replaced by coarse `sample_tier` (`30-99` | `100-499` | `500+`).
  - Percentages rounded to `0.1%` (empty cell when `member_vs_guest_gap_rate_pct` is `null`).
  - Zero raw observation rows, zero `parity_key` values.
- **CSV Header:**
  ```csv
  week_label,generated_at,merchant,currency,sample_tier,median_markup_pct,median_mandatory_fee_pct,member_vs_guest_gap_rate_pct,promo_conditional_rate_pct
  ```

---

## 3. On-Disk D1 Migrations (Exact Order — Do Not Renumber)

The production schema is defined sequentially across **4 on-disk SQL migrations** in [`worker/migrations/`](../worker/migrations/):

| Order | Filename | Tables / Changes |
| :---: | :--- | :--- |
| 1 | `0001_init.sql` | Creates `price_observations` (6 initial merchants, `24h` TTL) + `parity_bucket_cache` + indexes `idx_obs_lookup`, `idx_obs_expiry`. |
| 2 | `0002_v02_merchants.sql` | Widens `merchant` CHECK constraint to all 8 merchants (adds `temu`, `bestbuy`), widens `promo_flag` CHECK constraint (adds `promo_conditional`), preserves existing rows, adds `idx_obs_index`. |
| 3 | `0003_v03_system_health.sql` | Creates single-row non-PII `system_health` heartbeat table (`id = 1`, `last_cron_at`, `last_cron_deleted_obs`, `last_cron_deleted_buckets`). |
| 4 | `0004_v05_health_counters.sql` | Creates `adapter_health_buckets` (hourly aggregate health counters, zero URLs/SKUs/IPs) + `daily_coverage_snapshots` (strictly scalar daily coverage metrics, zero `parity_key` retention past 24h) + `idx_health_hour`. |

> **Documentation Note:** `plans/v1.0-plan.md` §3.2 contains an editorial shorthand listing `0001 → 0002 → 0003_v05_health_counters.sql`. The authoritative on-disk sequence is all **4** files above (`0001` through `0004`), preserved verbatim without renumbering or overwriting.

---

## 4. Scheduled Hourly Cron (`0 * * * *`)

1. Purges expired rows from `price_observations` and `parity_bucket_cache` (`expires_at <= nowSec`).
2. Purges `adapter_health_buckets` older than 30 days (`hour_bucket < nowSec - 2592000`).
3. Updates single-row `system_health` (`id = 1`).
4. Records strictly scalar `daily_coverage_snapshots` (no `parity_key` retained past 24h).
5. Evaluates rolling 24h drift (`DEGRADED / total >= 20%` with `n >= 10` OR `>= 5` `circuit_breaker_open`) and posts concise PII-free alerts to `env.DRIFT_ALERT_WEBHOOK_URL` if configured.
