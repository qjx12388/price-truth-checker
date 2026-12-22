-- v0.5 migration: opt-in anonymous adapter health counters & strictly scalar Day-60 daily coverage snapshots.
-- Zero URLs, zero SKU hashes, zero parity_key retention past 24h, zero selectors, zero PII, zero IPs.

CREATE TABLE IF NOT EXISTS adapter_health_buckets (
  hour_bucket      INTEGER NOT NULL, -- unix seconds floored to 3600s
  merchant         TEXT NOT NULL CHECK (merchant IN ('airbnb','instacart','doordash','ticketmaster','jd','ctrip','temu','bestbuy')),
  adapter_version  TEXT NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('OK','PARTIAL','DEGRADED')),
  error_code       TEXT NOT NULL CHECK (error_code IN ('none','missing_base','missing_total','selector_timeout','circuit_breaker_open','adapter_exception','partial_fees')),
  hit_count        INTEGER NOT NULL DEFAULT 0 CHECK (hit_count >= 0),
  PRIMARY KEY (hour_bucket, merchant, adapter_version, status, error_code)
);

CREATE INDEX IF NOT EXISTS idx_health_hour ON adapter_health_buckets (hour_bucket);

CREATE TABLE IF NOT EXISTS daily_coverage_snapshots (
  day                  TEXT PRIMARY KEY, -- YYYY-MM-DD (UTC)
  total_active_keys    INTEGER NOT NULL DEFAULT 0 CHECK (total_active_keys >= 0),
  top500_keys_n_ge_2   INTEGER NOT NULL DEFAULT 0 CHECK (top500_keys_n_ge_2 >= 0),
  coverage_pct         REAL NOT NULL DEFAULT 0 CHECK (coverage_pct >= 0 AND coverage_pct <= 100),
  captured_at          INTEGER NOT NULL DEFAULT 0
);
