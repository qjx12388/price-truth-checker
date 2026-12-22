-- Raw anonymous observations (STRICT 24h TTL; purged hourly by Cron + filtered on read)
CREATE TABLE IF NOT EXISTS price_observations (
  id                  TEXT PRIMARY KEY,        -- random UUIDv4 (no user/device link)
  parity_key          TEXT NOT NULL,           -- 32-char SHA-256 prefix (see FR-04)
  merchant            TEXT NOT NULL CHECK (merchant IN ('airbnb','instacart','doordash','ticketmaster','jd','ctrip')),
  region_bucket       TEXT NOT NULL,           -- coarse e.g. 'US-CA-SFO', 'CN-SH'
  currency            TEXT NOT NULL,           -- ISO-4217 e.g. 'USD', 'CNY'
  tier_flag           TEXT NOT NULL CHECK (tier_flag IN ('guest','member_paid','new_user','direct_official')),
  promo_flag          TEXT NOT NULL DEFAULT 'none' CHECK (promo_flag IN ('none','flash_sale','resale','bundled_addon','coupon_applied')),
  base_price_minor    INTEGER NOT NULL CHECK (base_price_minor > 0),
  mandatory_fees_minor INTEGER NOT NULL DEFAULT 0 CHECK (mandatory_fees_minor >= 0),
  tax_minor           INTEGER NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  discount_minor      INTEGER NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  all_in_price_minor  INTEGER NOT NULL CHECK (all_in_price_minor > 0),
  adapter_version     TEXT NOT NULL,
  observed_at         INTEGER NOT NULL,        -- unix seconds (rounded to 5-min bucket to resist timing correlation)
  expires_at          INTEGER NOT NULL         -- observed_at + 86400
);

CREATE INDEX IF NOT EXISTS idx_obs_lookup
  ON price_observations (parity_key, tier_flag, expires_at);

CREATE INDEX IF NOT EXISTS idx_obs_expiry
  ON price_observations (expires_at);

-- Optional pre-computed rolling stats (refreshed on write or lazily; zero user linkage)
CREATE TABLE IF NOT EXISTS parity_bucket_cache (
  parity_key          TEXT NOT NULL,
  tier_flag           TEXT NOT NULL,
  sample_count        INTEGER NOT NULL,
  min_all_in_minor    INTEGER NOT NULL,
  p25_all_in_minor    INTEGER NOT NULL,
  median_all_in_minor INTEGER NOT NULL,
  max_all_in_minor    INTEGER NOT NULL,
  median_fees_minor   INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL,
  expires_at          INTEGER NOT NULL,
  PRIMARY KEY (parity_key, tier_flag)
);

-- NOTE: Deliberately NO tables for users, emails, IP logs, cookies, order IDs, URLs, or >24h history.
