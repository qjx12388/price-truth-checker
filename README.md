# `price-truth-checker` (v1.1.1)

> **Languages:** **English** · [简体中文](./README.zh-CN.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md) · [Español](./README.es.md)

A bilingual (**English + `zh-CN`**), privacy-preserving browser extension (Chrome / Edge / Firefox / Safari MV3), offline mobile-quote & on-device OCR companion PWA, anti-differencing Public Price-Penalty Index (`index-web/`), public adapter-health status page, B2B corporate booking-feed auditor, and Cloudflare Worker parity API that exposes **hidden checkout drip fees**, **conditional promo fine print**, and **member-vs-guest price gaps (大数据杀熟)** locally with zero auto-popups, zero affiliate tags, and zero server-side scraping.

> **Frozen Specs:** [`docs/COMPLIANCE-SPEC-v1.md`](./docs/COMPLIANCE-SPEC-v1.md) · [`docs/API-CONTRACT-v1.md`](./docs/API-CONTRACT-v1.md) · [`SECURITY.md`](./SECURITY.md) · [`docs/key-rotation.md`](./docs/key-rotation.md) · **Audit Readiness:** [`docs/audits/v1.0-privacy-audit-readiness.md`](./docs/audits/v1.0-privacy-audit-readiness.md) *(external sign-off pending)*  
> **Background:** [`REQUIREMENTS.md`](./REQUIREMENTS.md) · [`plans/v1.0-plan.md`](./plans/v1.0-plan.md) · [`docs/day60-decision-dossier.md`](./docs/day60-decision-dossier.md) · [`docs/privacy-policy.md`](./docs/privacy-policy.md) · [`docs/store-listing.md`](./docs/store-listing.md)

## Purpose

Online travel, delivery, ticketing, and retail platforms frequently obscure total costs behind late checkout fees, pre-checked add-ons, conditional coupons, and opaque guest-vs-member pricing differences. **`price-truth-checker`** breaks down all-in pricing locally inside the user's browser or offline PWA, produces neutral shareable Proof Cards, and supports strictly opt-in `k >= 30` anonymous benchmarking—without affiliate kickbacks, ads, `<all_urls>` permissions, or server-side scraping.

## Use Cases

1. **Reveal hidden checkout drip fees:** Inspect itemized base price, mandatory service/cleaning/regulatory fees, taxes, and optional tips/add-ons across 8 calibrated surfaces (`airbnb`, `instacart`, `doordash`, `ticketmaster`, `jd`, `ctrip`, `temu`, `bestbuy`).
2. **Spot guest-vs-member price gaps & promo fine print:** Open clean comparison slots, flag conditional coupon requirements or flash-sale terms, and generate redacted Proof Cards (`1200×675` landscape or `1080×1350` portrait) locally.
3. **Check mobile app quotes & screenshots offline:** Paste mobile quotes or run opt-in on-device OCR inside [`companion/`](./companion/) (`connect-src 'self'`, zero image uploads) or via the Apple Live Text Shortcut ([`companion/shortcut/`](./companion/shortcut/)).
4. **Monitor public `k >= 30` brand-level pricing aggregates:** Publish anti-differencing weekly index snapshots and CSVs via [`index-web/`](./index-web/) (`30-99` / `100-499` / `500+` tiers, `< 30` buckets hidden completely) alongside live adapter status in [`status/`](./status/).
5. **Audit corporate travel booking exports without PII:** Normalize SAP Concur, Navan, or generic CSV/JSON exports via `npm run b2b-audit`, automatically stripping employee names, emails, phones, passports, and card digits before computing leakage variance.

## Screenshots

| Public Price-Penalty Index (`index-web/`, `k >= 30` anti-differencing tiers) | Offline Companion PWA (`companion/`, Ctrip vs. direct baseline breakdown) |
| :---: | :---: |
| ![Public Price-Penalty Index dashboard showing k>=30 brand buckets](docs/screenshots/index-web.png) | ![Price Truth Companion offline breakdown comparing Ctrip quote vs direct airline baseline](docs/screenshots/companion-pwa.png) |

| Adapter Health Status Page (`status/`, 8 calibrated merchant adapters + offline PWA) |
| :---: |
| ![Price Truth Checker adapter health status page showing all 9 calibrated surfaces](docs/screenshots/status-page.png) |

## Examples

### 1. Run Full `v1.1.1` Verification Gate
```bash
npm install
npm run release:check    # typecheck, builds, 90 Vitest tests, SW boot, PII scan, size/CSP/host checks, Ed25519 drills
```

### 2. Build & Load Browser Extensions Locally
```bash
npm run build:chrome         # load extension/.output/chrome-mv3/ in chrome://extensions
npm run build:firefox        # load extension/.output/firefox-mv3/manifest.json in about:debugging
npm run build:safari         # outputs Safari MV3 popup build to extension/.output/safari-mv3/
npm run build:safari:xcode   # generates universal macOS + iOS/iPadOS Xcode wrapper in safari/
```

> **Safari note:** The generated Xcode container (`safari/Price Truth Checker/Price Truth Checker.xcodeproj`) runs locally for free via **Safari → Settings → Developer → Allow Unsigned Extensions**. Public distribution (Mac/iOS App Store or Developer ID notarization) requires an Apple Developer Program membership to sign the container app.

## Pre-Built Multi-Platform Releases (`v1.1.1`)

Download versioned archives and `SHA256SUMS.txt` from [GitHub Releases](https://github.com/qjx12388/price-truth-checker/releases):

- **Browser Extensions (MV3):** `price-truth-checker-1.1.1-chrome-mv3.zip`, `price-truth-checker-1.1.1-firefox-mv3.zip`, `price-truth-checker-1.1.1-safari-mv3.zip`
- **Safari macOS & iOS:** `PriceTruthChecker-Safari-1.1.1-macos-universal.dmg` (`arm64` + `x86_64`), `price-truth-checker-1.1.1-safari-xcode-project.zip`
- **Web, CLI & Worker:** `price-truth-checker-1.1.1-companion-pwa.{tar.gz,zip}`, `price-truth-checker-1.1.1-index-web.tar.gz`, `price-truth-checker-1.1.1-status-page.tar.gz`, `price-truth-checker-1.1.1-b2b-cli.{tar.gz,zip}`, `price-truth-checker-1.1.1-worker.tar.gz`
- **Checksums:** `SHA256SUMS.txt`

### 3. Preview Companion PWA, Index Dashboard & Status Page
```bash
npm run build:companion
python3 -m http.server 8080 -d companion/dist    # http://127.0.0.1:8080/
python3 -m http.server 8081 -d status            # http://127.0.0.1:8081/
python3 -m http.server 8082 -d index-web         # http://127.0.0.1:8082/
```

### 4. Audit Corporate Booking Exports, Scrub Fixtures & Issue Offline Supporter Tokens
```bash
# B2B booking-feed audit (strict column allow-list strips PII before report output)
npm run b2b-audit -- --provider concur --input bookings.csv --out-dir ./out --format both

# Scan HTML regression fixtures for leaked PII
node --experimental-strip-types scripts/scrub-fixture.ts --scan fixtures

# Evaluate Day-60 rolling coverage metrics (read-only SQLite)
node --experimental-strip-types worker/scripts/day60-report.ts --db <readonly-sqlite> --days 30

# Issue an unlinkable offline Ed25519 supporter token (key via env/file only — never commit!)
node --experimental-strip-types scripts/issue-supporter-token.ts --exp 202712 --private-key-env SUPPORTER_SIGNING_PRIVATE_KEY
```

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
  - Proof Card themes `'standard'` (free forever), `'dark'`, and `'compact'` in [`shared/src/proof-card-render.ts`](./shared/src/proof-card-render.ts) + [`extension/src/proof-canvas.ts`](./extension/src/proof-canvas.ts).
  - Local Web Crypto `AES-GCM-256` + `PBKDF2-SHA256` Proof Card archive export/import in [`extension/src/proof-archive.ts`](./extension/src/proof-archive.ts), wired into the side panel with 100% EN/`zh_CN` parity.
- **Nightly Fixture Canary CI & `v1.0.0` Release Check (`D10-C3`, `D10-A3`):**
  - [`.github/workflows/nightly-canary.yml`](./.github/workflows/nightly-canary.yml) runs `npm run release:check`, fixture PII scans, Ed25519 rotation drills, and `npm audit` with **zero live merchant scraping**.
  - Version bumped to `1.0.0` across all workspaces, MV3 manifest, and Companion SW cache (`price-truth-companion-v1.0.0-<hash>`).

## Inherited `v0.5.0` & `v0.3.0` Foundation

- On-device OCR in [`companion/src/ocr.ts`](./companion/src/ocr.ts) + hardened [`companion/src/parser.ts`](./companion/src/parser.ts) (`13` OCR noise fixture tests) + Apple Live Text Shortcut [`companion/shortcut/Check-Price-Truth-OCR.plist`](./companion/shortcut/Check-Price-Truth-OCR.plist).
- Opt-in anonymous adapter health counters (`POST /v1/health-event`, migration [`worker/migrations/0004_v05_health_counters.sql`](./worker/migrations/0004_v05_health_counters.sql)), 24h drift alerting, and independent `shareAdapterHealth: false` default toggle.
- B2B normalizers ([`shared/src/b2b-connectors/`](./shared/src/b2b-connectors/): `concur.ts`, `navan.ts`, `generic-csv.ts`), all 8 calibrated DOM adapters (`32` PII-clean HTML fixtures), and Ed25519 signed selector manifest pipeline ([`scripts/sign-manifest.ts`](./scripts/sign-manifest.ts)).

## Privacy & Compliance Guarantees

- Strictly 15 explicit merchant host permissions (zero `<all_urls>`).
- Zero OCR WASM inside `extension/` (target `<= 300 KiB`, cap `< 2.5 MB`).
- Zero `eval`, zero `new Function`, zero remote executable JS, zero payment SDKs in extension.
- Zero affiliate tags, zero coupon auto-injection, zero auto-popups, zero merchant DOM mutation.
- Zero server-side scraping or anti-bot/CAPTCHA bypass.
- Opt-out mode emits strictly `0` outbound bytes; Companion PWA enforces `connect-src 'self'; worker-src 'self'`.
