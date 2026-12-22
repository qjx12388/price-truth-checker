-- v0.3 migration: single-row non-PII system_health heartbeat table for cron purge observability.
-- Stores ONLY aggregate cron timestamp & deleted row counts — zero user/IP/URL/request identifiers.

CREATE TABLE IF NOT EXISTS system_health (
  id                        INTEGER PRIMARY KEY CHECK (id = 1),
  last_cron_at              INTEGER NOT NULL DEFAULT 0,
  last_cron_deleted_obs     INTEGER NOT NULL DEFAULT 0,
  last_cron_deleted_buckets INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO system_health (
  id, last_cron_at, last_cron_deleted_obs, last_cron_deleted_buckets
) VALUES (1, 0, 0, 0);
