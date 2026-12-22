# `price-truth-checker` (v0.5.0)

A bilingual (**English + `zh-CN`**), privacy-preserving browser extension (Chrome / Edge / Firefox MV3), offline mobile-quote & on-device OCR companion PWA, public adapter-health status page, B2B corporate booking-feed auditor, and Cloudflare Worker parity API that exposes **hidden checkout drip fees**, **conditional promo fine print**, and **member-vs-guest price gaps (大数据杀熟)** locally with zero auto-popups, zero affiliate tags, and zero server-side scraping.

> **Spec:** [`REQUIREMENTS.md`](./REQUIREMENTS.md) · **Plan:** [`PLAN.md`](./PLAN.md) · **v0.5 Plan:** [`plans/v0.5-plan.md`](./plans/v0.5-plan.md) · **Day-60 Dossier:** [`docs/day60-decision-dossier.md`](./docs/day60-decision-dossier.md) · **Privacy:** [`docs/privacy-policy.md`](./docs/privacy-policy.md) · **Store Disclosures:** [`docs/store-listing.md`](./docs/store-listing.md)

## What's New in `v0.5.0` (`D05-1`–`D05-5`)

- **On-Device Screenshot OCR in `companion/` (`D05-1` — Zero Image Uploads):**
  - Lazy-loaded [`companion/src/ocr.ts`](./companion/src/ocr.ts): explicit user click (`"Enable Offline OCR (~12 MB)"`), in-memory grayscale/contrast + dark-mode inversion pre-processor, strictly same-origin `/ocr/` Web Worker loader, immediate `bitmap.close()` memory release, and amber `<70%` low-confidence warning forcing confirmation before Proof Card export.
  - [`companion/public/_headers`](./companion/public/_headers) relaxes CSP solely from `connect-src 'none'` to **`connect-src 'self'; worker-src 'self'`** (zero external origins).
  - Hardened [`companion/src/parser.ts`](./companion/src/parser.ts) `normalizeOcrNoise()` handling `¥`/`￥`/`Y`/`半`/`羊`/`$`/`S` confusions, full-width digits, broken decimal commas/spaces, and split label/amount lines across Cainiao, JD App, Ctrip, Umetrip, Airbnb, and DoorDash (**`13` OCR noise fixture tests**).
  - Apple Live Text Shortcut [`companion/shortcut/Check-Price-Truth-OCR.plist`](./companion/shortcut/Check-Price-Truth-OCR.plist) (`Extract Text from Image` → `/?text=`, zero extra download) + bilingual docs in [`companion/shortcut/README.md`](./companion/shortcut/README.md).
- **Opt-In Anonymous Adapter-Health Counters & 24h Drift Alerting (`D05-2`):**
  - Migration [`worker/migrations/0004_v05_health_counters.sql`](./worker/migrations/0004_v05_health_counters.sql) (`0001 → 0002 → 0003 → 0004`) adds `adapter_health_buckets` (zero URLs/SKUs/PII/IPs) and strictly scalar `daily_coverage_snapshots` (zero `parity_key` retained past 24h).
  - `POST /v1/health-event` enforces strict 4-field allow-list (`merchant`, `adapter_version`, `status`, `error_code`; unknown fields → `400`), `RL_HEALTH` `10/hr` rate limit, `2 KiB` body cap, and 30-day rolling purge in `scheduled()`.
  - Rolling 24h drift detector (`DEGRADED / total >= 20%` with `n >= 10` OR `>= 5` `circuit_breaker_open`) surfaces drift flags on `GET /v1/health`, fires an optional concise PII-free webhook, and updates [`status/`](./status/).
  - Independent opt-in `shareAdapterHealth: false` default toggle + 6h client-side `(merchant, status)` dedup in `extension/` (`0` outbound bytes when both `communityOptIn` and `shareAdapterHealth` are `false`).
- **Proof-Card Presets, i18n Parity & `0.5.0` Bump (`D05-3`):**
  - Exported `PROOF_CARD_PRESETS` (`1200×675` landscape for HN/Reddit/X/V2EX & `1080×1350` portrait for Xiaohongshu/mobile) in [`shared/src/proof-card-render.ts`](./shared/src/proof-card-render.ts) and wired into both extension side panel & companion UI with **100% EN/`zh-CN` parity**.
- **B2B Corporate Booking-Feed Normalizer Alpha (`D05-4`):**
  - [`shared/src/b2b-connectors/`](./shared/src/b2b-connectors/) (`concur.ts`, `navan.ts`, `generic-csv.ts`) maps SAP Concur CSV, Navan CSV (`Policy Benchmark` → `contract_benchmark`), and generic CSV/JSON using **strict column allow-listing**, dropping PII columns (`employee_name`, `email`, `phone`, `card_last4`, `passport`, `frequent_flyer_id`, etc.) and recording stripped names in `strippedPiiColumns`.
  - Upgraded CLI: `npm run b2b-audit -- --provider concur|navan|generic|auto --input <file> --out-dir <dir> --format both` emits anonymized JSON/CSV reports + stdout executive leakage summary (`pii_fields_stripped: true`).
- **Day-60 Coverage Report & Decision Dossier (`D05-5`):**
  - Read-only [`worker/scripts/day60-report.ts`](./worker/scripts/day60-report.ts) computes scalar rolling top-500 coverage (`n >= 2` within `<24h`, `parity_keys_retained_past_24h: 0`) and evaluates `TRACK_A_CONSUMER_GA` / `TRACK_B_B2B_PIVOT_GA` / `HOLD_REMEDIATE` / `KILL_ARCHIVE`.
  - Decision memo template committed at [`docs/day60-decision-dossier.md`](./docs/day60-decision-dossier.md) (`Status: Pending Day-60 Live Data`).

## Inherited `v0.3.0` Foundation

- All 8 DOM adapters (`airbnb`, `instacart`, `doordash`, `ticketmaster`, `jd`, `ctrip`, `temu`, `bestbuy`, adapter `0.3.0`) calibrated with multi-fallback selector chains + **`32` PII-clean HTML fixtures**.
- Ed25519 signed selector manifest pipeline (`scripts/sign-manifest.ts`, 2-key rotation ring, downgrade rejection, remote `enabled: false` kill-switch).
- Production Worker `wrangler.toml` (`[env.staging]` / `[env.production]`), `RL_READ`/`RL_WRITE`/`RL_HEALTH` bindings, `16 KiB` body cap, `X-Content-Type-Options: nosniff`.

## Commands

```bash
cd projects/price-truth-checker
npm install
npm run release:check    # full v0.5 verification gate + Chrome/Firefox ZIPs
npm run typecheck
npm run build
npm test
npm run b2b-audit -- --provider concur --input bookings.csv --out-dir ./out --format both
node --experimental-strip-types worker/scripts/day60-report.ts --db <readonly-sqlite> --days 30
node --experimental-strip-types scripts/scrub-fixture.ts --scan fixtures
```

## Privacy & Compliance Guarantees

- Strictly 15 explicit merchant host permissions (zero `<all_urls>`).
- Zero OCR WASM inside `extension/` (target `<= 300 KiB`, cap `< 2.5 MB`).
- Zero `eval`, zero `new Function`, zero remote executable JS.
- Zero affiliate tags, zero coupon auto-injection, zero auto-popups, zero merchant DOM mutation.
- Zero server-side scraping or anti-bot/CAPTCHA bypass.
- Opt-out mode emits strictly `0` outbound bytes; Companion PWA enforces `connect-src 'self'; worker-src 'self'`.
