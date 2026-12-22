-- v0.2 migration: widen merchant CHECK constraint to include 'temu' and 'bestbuy',
-- and widen promo_flag CHECK constraint to include 'promo_conditional'.
-- Zero PII tables or columns are introduced.

CREATE TABLE IF NOT EXISTS price_observations_v2 (
  id                   TEXT PRIMARY KEY,
  parity_key           TEXT NOT NULL,
  merchant             TEXT NOT NULL CHECK (merchant IN ('airbnb','instacart','doordash','ticketmaster','jd','ctrip','temu','bestbuy')),
  region_bucket        TEXT NOT NULL,
  currency             TEXT NOT NULL,
  tier_flag            TEXT NOT NULL CHECK (tier_flag IN ('guest','member_paid','new_user','direct_official')),
  promo_flag           TEXT NOT NULL DEFAULT 'none' CHECK (promo_flag IN ('none','flash_sale','resale','bundled_addon','coupon_applied','promo_conditional')),
  base_price_minor     INTEGER NOT NULL CHECK (base_price_minor > 0),
  mandatory_fees_minor INTEGER NOT NULL DEFAULT 0 CHECK (mandatory_fees_minor >= 0),
  tax_minor            INTEGER NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  discount_minor       INTEGER NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  all_in_price_minor   INTEGER NOT NULL CHECK (all_in_price_minor > 0),
  adapter_version      TEXT NOT NULL,
  observed_at          INTEGER NOT NULL,
  expires_at           INTEGER NOT NULL
);

INSERT INTO price_observations_v2 (
  id, parity_key, merchant, region_bucket, currency, tier_flag, promo_flag,
  base_price_minor, mandatory_fees_minor, tax_minor, discount_minor,
  all_in_price_minor, adapter_version, observed_at, expires_at
)
SELECT
  id, parity_key, merchant, region_bucket, currency, tier_flag, promo_flag,
  base_price_minor, mandatory_fees_minor, tax_minor, discount_minor,
  all_in_price_minor, adapter_version, observed_at, expires_at
FROM price_observations;

DROP TABLE price_observations;

ALTER TABLE price_observations_v2 RENAME TO price_observations;

CREATE INDEX IF NOT EXISTS idx_obs_lookup
  ON price_observations (parity_key, tier_flag, expires_at);

CREATE INDEX IF NOT EXISTS idx_obs_expiry
  ON price_observations (expires_at);

CREATE INDEX IF NOT EXISTS idx_obs_index
  ON price_observations (merchant, currency, expires_at);
