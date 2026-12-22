# `price-truth-checker` (v0.2)

A bilingual (**English + `zh-CN`**), privacy-preserving browser extension (Chrome / Edge / Firefox MV3), offline mobile-quote companion PWA, and optional Cloudflare Worker parity backend that exposes **hidden checkout drip fees**, **conditional promo fine print**, and **member-vs-guest price gaps (大数据杀熟)** locally with zero auto-popups, zero affiliate tags, and zero server-side scraping.

> **Spec:** [`REQUIREMENTS.md`](./REQUIREMENTS.md) · **Plan:** [`PLAN.md`](./PLAN.md)

## Features

### v0.1 Core (`FR-01`–`FR-07`)

- **Surface Adapters:** Airbnb, Instacart / DoorDash (with 30-day local promo-promise snapshot), Ticketmaster (primary vs. Verified Resale & dynamic flags), JD (京东 PLUS vs. regular, flash-sale & coupon audit), and Ctrip / Trip.com (携程 pre-checked add-on split + clean non-affiliate direct-airline / Umetrip lookup prompt).
- **Exact Integer Minor-Unit Math & SHA-256 `parity_key` (`FR-04`):** Zero floating-point drift across USD/CNY/EUR/JPY; tracking params stripped before hashing.
- **Dual-Mode Guest vs. Member Parity (`FR-05`):** Mode A clean-URL Incognito compare with Slot A/B storage & graceful `Copy Clean URL` fallback; Mode B strictly opt-in `<24h` anonymous community baseline (`0` outbound bytes when opted out).
- **1-Click Redacted Proof Card (`FR-06`):** Local Canvas PNG (`1200×675` / `1080×1350`) + Markdown export with redaction toggles, SHA-256 integrity digest, and 12315 / support narrative template.
- **Zero-Popup Bilingual Side Panel (`FR-07`):** Toolbar badge + click-to-open Side Panel; 100% EN / `zh-CN` key parity.

### v0.2 Additions (`FR-08`–`FR-10`)

- **Temu & Best Buy Adapters (`FR-08`):**
  - **Temu (`EN-EA-053`, `EN-RF-056`):** Detects gamified "free gift" / spin-wheel / minimum-spend checkout banners, extracts threshold, gift count & eligibility fine print, and shows `PROMO_CONDITIONAL` warning with zero popups or coupon injection.
  - **Best Buy (`EN-EA-064`):** Extracts standard vs. My Best Buy Plus/Total pricing and an official price-match eligibility checklist (competitor match, 60-day member window, post-purchase/lost-order re-price policy, exclusions) mirrored into Proof Cards.
  - Explicit host permissions only (still **no `<all_urls>`**) + D1 migration `worker/migrations/0002_v02_merchants.sql`.
- **Offline Mobile-Flow Companion PWA (`FR-09`, `companion/`):**
  - 100% local/offline bilingual (`en` + `zh-CN`) TypeScript + Preact + Vite PWA with `manifest.webmanifest` `share_target` support and zero backend.
  - Parses pasted mobile quotes or shared URLs for **Cainiao (菜鸟寄件, `CN-PL-056`)** packaging/insurance/overweight surcharges, mobile **Ctrip / Umetrip**, **JD App**, **Airbnb**, and **DoorDash**; strips tracking params; compares Guest/Direct vs. Member quotes; exports the exact same redacted PNG & Markdown Proof Card via `shared/src/proof-card.ts`.
- **Public Price-Penalty Index & B2B Direct-Fare Audit Export (`FR-10`):**
  - `GET /v1/index/summary` aggregates brand-level median markup %, mandatory fee %, promo-conditional rate, and member-vs-guest gap rate while **strictly enforcing `sample_count >= 30` k-anonymity** (smaller buckets excluded completely).
  - `shared/src/b2b-audit.ts` + CLI (`npm run b2b-audit`) ingests authorized corporate travel/procurement CSV/JSON bookings alongside direct/public baselines, strips PII fields, masks booking refs, and exports structured CSV + JSON leakage summary reports.

## Workspace Layout

- `shared/` — Zero-dependency TypeScript core (`SurfaceAdapter` types, minor-unit math, SHA-256 canonicalizer, allow-list validator, Ed25519 manifest verifier, proof-card builder + shared Canvas/PNG renderer, B2B audit exporter & CLI)
- `extension/` — WXT Manifest V3 + Preact side panel, 8 merchant adapters, `_locales/{en,zh_CN}/messages.json`
- `worker/` — Cloudflare Worker API (`/v1/parity/:key`, `/v1/observations`, `/v1/index/summary`, `/v1/selectors/manifest.json`, `/v1/health`) + D1 migrations `0001_init.sql` & `0002_v02_merchants.sql` + offline `node:sqlite` test harness
- `companion/` — Offline Preact + Vite PWA (`manifest.webmanifest` with `share_target`, `sw.js`, bilingual quote parser)
- `fixtures/` — `24` sanitized static HTML fixtures (`3` per merchant × `8` merchants)

## Prerequisites

- Node.js `>= 22.0.0` (verified on `v22.17.1`)
- npm `>= 10.0.0`

## Install, Typecheck, Build & Test

```bash
cd projects/price-truth-checker
npm install
npm run typecheck
npm run build
npm test
```

Individual builds:

```bash
npm run build:chrome     # outputs to extension/.output/chrome-mv3/
npm run build:firefox    # outputs to extension/.output/firefox-mv3/
npm run build:companion  # outputs to companion/dist/
```

All `npm test` suites run **100% offline** (no Cloudflare login required; Worker D1 tests use Node 22 built-in `node:sqlite` applying `0001_init.sql` and `0002_v02_merchants.sql`).

## B2B Direct-Fare Audit CLI (`FR-10`)

```bash
npm run build -w shared
npm run b2b-audit -- --input ./bookings.csv --baseline ./direct-fares.json --out-dir ./audit-out --format both
```

Accepts CSV or JSON bookings (optional separate `--baseline` CSV/JSON joined on `route_or_sku` + `currency` + optional `date`), strips PII columns (`employee_name`, `email`, `phone`, `card_last4`, `cookie`), masks `booking_ref`, and emits `b2b-audit-report.json` and `b2b-audit-report.csv`.

## iOS Shortcut Setup (Offline Companion PWA, `FR-09`)

1. Host or serve `companion/dist/` locally or on a static HTTPS origin (all parsing stays 100% in-browser; zero data leaves the device) and tap **Share → Add to Home Screen** in Safari to install the PWA.
2. Open the iOS **Shortcuts** app → tap **+** → name it **Check Price Truth**.
3. Enable **Show in Share Sheet** (accept **Text** and **URLs**).
4. Add action **URL** → set to `https://<your-companion-host>/?text=[Shortcut Input]`.
   *(Use **URL Encode** on `Shortcut Input` before appending if pasting multiline receipts.)*
5. Add action **Open URLs** pointing to the encoded URL.
6. Copy/share a Cainiao receipt, Ctrip/Umetrip flight quote, or JD/Airbnb/DoorDash text from the iOS Share Sheet → **Check Price Truth** to inspect fees and export a redacted Proof Card offline.

*(On Android Chrome/Edge, installing the PWA enables native Web Share Target sharing via `manifest.webmanifest` automatically.)*

## Load Unpacked Extension

### Chrome / Edge (MV3)

1. Run `npm run build:chrome`.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select `projects/price-truth-checker/extension/.output/chrome-mv3`.
4. Optional for Mode A 1-click guest compare: open extension **Details** and enable **Allow in Incognito**.

### Firefox 128+ (MV3)

1. Run `npm run build:firefox`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select `projects/price-truth-checker/extension/.output/firefox-mv3/manifest.json`.

## Privacy & Compliance Guarantees

- Host permissions restricted strictly to the 8 declared merchant surfaces (no `<all_urls>`).
- Zero `eval`, zero `new Function`, zero remote executable JS code.
- Zero affiliate tags, zero coupon auto-injection, zero auto-popups, zero merchant DOM mutation.
- Zero server-side scraping or anti-bot bypass.
- Public index (`GET /v1/index/summary`) enforces strict `k >= 30` minimum sample count per `(merchant, currency)` bucket.
