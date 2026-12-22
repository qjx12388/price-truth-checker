# `price-truth-checker` (v1.0.0)

A bilingual (**English + `zh-CN`**), privacy-preserving browser extension (Chrome / Edge / Firefox MV3), offline mobile-quote & on-device OCR companion PWA, anti-differencing Public Price-Penalty Index (`index-web/`), public adapter-health status page, B2B corporate booking-feed auditor, and Cloudflare Worker parity API that exposes **hidden checkout drip fees**, **conditional promo fine print**, and **member-vs-guest price gaps (大数据杀熟)** locally with zero auto-popups, zero affiliate tags, and zero server-side scraping.

> **Frozen Specs:** [`docs/COMPLIANCE-SPEC-v1.md`](./docs/COMPLIANCE-SPEC-v1.md) · [`docs/API-CONTRACT-v1.md`](./docs/API-CONTRACT-v1.md) · [`SECURITY.md`](./SECURITY.md) · [`docs/key-rotation.md`](./docs/key-rotation.md) · **Audit Readiness:** [`docs/audits/v1.0-privacy-audit-readiness.md`](./docs/audits/v1.0-privacy-audit-readiness.md) *(external sign-off pending)*  
> **Background:** [`REQUIREMENTS.md`](./REQUIREMENTS.md) · [`plans/v1.0-plan.md`](./plans/v1.0-plan.md) · [`docs/day60-decision-dossier.md`](./docs/day60-decision-dossier.md) · [`docs/privacy-policy.md`](./docs/privacy-policy.md) · [`docs/store-listing.md`](./docs/store-listing.md)

## What's New in `v1.0.0` (Shared Core `D10-C1..C4` + Track A `D10-A1..A3`)

- **Frozen Compliance, API Contract & Security Policy (`D10-C1`, `D10-C4`):**
  - [`docs/COMPLIANCE-SPEC-v1.md`](./docs/COMPLIANCE-SPEC-v1.md) & [`docs/API-CONTRACT-v1.md`](./docs/API-CONTRACT-v1.md) freeze the 12-field observation allow-list, 4-field health-event allow-list, 15 explicit host patterns, `k >= 30` anti-differencing floor, 24h D1 TTL, Ed25519 manifest contract, and all 4 on-disk D1 migrations (`0001`–`0004`).
  - [`SECURITY.md`](./SECURITY.md), [`docs/key-rotation.md`](./docs/key-rotation.md), [`status/.well-known/security.txt`](./status/.well-known/security.txt), and [`docs/audits/v1.0-privacy-audit-readiness.md`](./docs/audits/v1.0-privacy-audit-readiness.md) (external auditor sign-off honestly marked pending engagement).
- **Anti-Differencing Weekly Index & Static Dashboard (`D10-A1`):**
  - [`shared/src/index-export.ts`](./shared/src/index-export.ts) buckets counts into `30-99` | `100-499` | `500+` (`< 30` dropped), rounds percentages to `0.1%`, and formats anonymized CSVs with zero raw rows or `parity_key`s.
  - Worker exposes `GET /v1/index/summary?format=csv` and alias `GET /v1/index/weekly.csv` while keeping JSON `GET /v1/index/summary` (`schema_version: 2`, `min_k_anonymity: 30`) 100% backward-compatible.
  - Static bilingual [`index-web/`](./index-web/) (`<= 35 KiB`, zero third-party CDNs/fonts, strict CSP) backed exclusively by `GET /v1/index/summary`.
- **Offline Ed25519 Supporter Token & Local Non-Paywall Perks (`D10-A2`):**
  - [`shared/src/supporter-token.ts`](./shared/src/supporter-token.ts) verifies unlinkable `PTS1.<b64url(JSON)>.<b64url(Sig)>` tokens containing strictly `{ tier: 'supporter', exp_yyyymm }` (rejecting any extra/PII fields, supporting key rotation, zero network calls, zero payment SDKs).
  - CLI helper [`scripts/issue-supporter-token.ts`](./scripts/issue-supporter-token.ts) (private key via env/file only — never commit private keys!).
  - Proof Card themes `'standard'` (free forever), `'dark'`, and `'compact'` in [`shared/src/proof-card-render.ts`](./shared/src/proof-card-render.ts) + [`extension/src/proof-canvas.ts`](./extension/src/proof-canvas.ts).
  - Local Web Crypto `AES-GCM-256` + `PBKDF2-SHA256` Proof Card archive export/import in [`extension/src/proof-archive.ts`](./extension/src/proof-archive.ts), wired into the side panel with 100% EN/`zh_CN` parity.
- **Nightly Fixture Canary CI & `v1.0.0` Release Check (`D10-C3`, `D10-A3`):**
  - [`.github/workflows/nightly-canary.yml`](./.github/workflows/nightly-canary.yml) runs `npm run release:check`, fixture PII scans, Ed25519 rotation drills, and `npm audit` with **zero live merchant scraping**.
  - Version bumped to `1.0.0` across all workspaces, MV3 manifest, and Companion SW cache (`price-truth-companion-v1.0.0-<hash>`).

## Inherited `v0.5.0` Foundation (`D05-1`–`D05-5`)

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
npm run release:check    # full v1.0 verification gate + Chrome/Firefox ZIPs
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
