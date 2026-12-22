# Compliance Specification v1.0 — `price-truth-checker` (`FROZEN`)

> **Status:** Frozen for `v1.x` (breaking relaxations prohibited on `v1.x`)  
> **Release:** `v1.0.0` (Track A — Consumer Index GA)  
> **Effective Date:** 2026-12-22  
> **Companion Contracts:** [`API-CONTRACT-v1.md`](./API-CONTRACT-v1.md) · [`SECURITY.md`](../SECURITY.md) · [`key-rotation.md`](./key-rotation.md)

---

## 1. Zero-PII & Zero-Account Invariant

1. **No Accounts, No Persistent Identifiers:** Neither the browser extension, the offline `companion/` PWA, nor the Worker parity API creates user accounts, sets cookies, collects emails, stores Stripe/payment customer IDs, or records device fingerprints.
2. **Default Opt-Out (`0` Outbound Egress Bytes):** With default settings (`communityOptIn: false`, `shareObservations: false`, `shareAdapterHealth: false`), the extension emits **zero outbound parity or health-event network bytes**.
3. **Unlinkable Transport:** All optional network calls use `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`. The Worker never persists or logs client IPs, `User-Agent`, `Cookie`, `Referer`, or raw request bodies. Rate limiting uses ephemeral rotating SHA-256 keys in memory / edge bindings.
4. **No Payment SDKs Inside Extension:** Optional Supporter perks are unlocked strictly via an offline Ed25519 token (`PTS1.<base64url(JSON)>.<base64url(Ed25519Sig)>`) containing only `{ tier: 'supporter', exp_yyyymm }`. Zero payment SDKs (Stripe, PayPal, Adyen, Braintree, WeChat Pay, Alipay) may be bundled in `extension/`, `companion/`, `worker/`, or `index-web/`.

---

## 2. Zero-Affiliate & Neutrality Invariant

1. **Zero Affiliate Injection:** No `aff_id`, `utm_source`, `union_id`, referral tag, cookie stuffing, or coupon auto-injection anywhere in runtime code or generated URLs. The only reference to tracking parameter names lives inside the read-only URL stripper (`shared/src/canonicalizer.ts`).
2. **Zero Merchant Pay-to-Hide:** No payment or partnership may suppress, edit, or hide verified fee breakdowns or `k >= 30` index entries.
3. **Neutral Framing:** UI, Proof Cards, and `index-web/` frame discrepancies neutrally (*"Observed price difference — verify dates, coupons, and terms"*) and explicitly state observations are non-notarized and do not constitute legal advice.

---

## 3. Zero-Scraping & Anti-Bot Invariant

1. **User-Visited Read-Only DOM Parsing Only:** The extension reads visible DOM elements solely on pages the user actively visits. It never clicks checkout buttons, submits forms, injects overlays, or triggers background navigations.
2. **Zero Server-Side Scraping / Bypass:** No Puppeteer, Playwright, headless crawling of live merchant websites, proxy rotation, or CAPTCHA / login-wall bypass anywhere in runtime code or CI (`nightly-canary.yml` runs strictly on sanitized static HTML fixtures).

---

## 4. Strict Data Allow-Lists

### 4.1 12-Field `OBSERVATION_ALLOW_LIST` (`POST /v1/observations`)

Unknown fields are rejected with HTTP `400 UNKNOWN_FIELD`. Arithmetic drift `|all_in_price_minor - (base + mandatory_fees + tax - discount)| > 1` is rejected with HTTP `422 MATH_MISMATCH`.

| # | Field | Type / Constraint |
| :---: | :--- | :--- |
| 1 | `parity_key` | 32 lowercase hex chars (truncated SHA-256 of canonicalized product/route + bucket) |
| 2 | `merchant` | Enum: `airbnb`, `instacart`, `doordash`, `ticketmaster`, `jd`, `ctrip`, `temu`, `bestbuy` |
| 3 | `region_bucket` | Coarse bucket regex `^[A-Z0-9]{2}(?:-[A-Z0-9]{1,6}){0,2}$` (e.g. `US-CA-SFO`, `CN-SH`) |
| 4 | `currency` | Uppercase ISO-4217 3-letter code (e.g. `USD`, `CNY`) |
| 5 | `tier_flag` | Enum: `guest`, `member_paid`, `new_user`, `direct_official` |
| 6 | `promo_flag` | Enum: `none`, `flash_sale`, `resale`, `bundled_addon`, `coupon_applied`, `promo_conditional` |
| 7 | `base_price_minor` | Safe positive integer (`1 .. 1_000_000_000`) |
| 8 | `mandatory_fees_minor` | Safe non-negative integer (`0 .. 1_000_000_000`) |
| 9 | `tax_minor` | Safe non-negative integer (`0 .. 1_000_000_000`) |
| 10 | `discount_minor` | Safe non-negative integer (`0 .. 1_000_000_000`) |
| 11 | `all_in_price_minor` | Safe positive integer (`1 .. 1_000_000_000`) |
| 12 | `adapter_version` | Semver string (`^\d+\.\d+\.\d+$`) |

### 4.2 4-Field `HEALTH_EVENT_ALLOW_LIST` (`POST /v1/health-event`)

Independent opt-in toggle (`shareAdapterHealth: false` default), client-side deduplicated to max 1 event per `(merchant, status)` per 6 hours. Unknown fields are rejected with HTTP `400 UNKNOWN_FIELD`.

| # | Field | Type / Constraint |
| :---: | :--- | :--- |
| 1 | `merchant` | Supported 8-merchant enum |
| 2 | `adapter_version` | Semver string (`^\d+\.\d+\.\d+$`) |
| 3 | `status` | Enum: `OK`, `PARTIAL`, `DEGRADED` |
| 4 | `error_code` | Enum: `none`, `missing_base`, `missing_total`, `selector_timeout`, `circuit_breaker_open`, `adapter_exception`, `partial_fees` |

---

## 5. Retention, TTL & Public Index Anti-Differencing Floor

- **24-Hour D1 TTL:** `price_observations.observed_at` is rounded down to `300s` (5-minute) buckets; `expires_at = observed_at + 86400`. Rows are excluded on read when `expires_at <= nowSec` and physically deleted by the hourly cron (`0 * * * *`).
- **30-Day Health Bucket Purge:** `adapter_health_buckets` stores strictly scalar hourly counts with zero URLs/SKUs/IPs and is purged after 30 days (`2_592_000s`).
- **Scalar Coverage Snapshots:** `daily_coverage_snapshots` retains only scalar daily metrics (`day`, `total_active_keys`, `top500_keys_n_ge_2`, `coverage_pct`, `captured_at`) — zero `parity_key` retained past 24h.
- **`k >= 30` Public Index Floor:** `GET /v1/index/summary` omits every `(merchant, currency)` bucket with `< 30` active observations completely (never returning small counts such as `n=12`).
- **Anti-Differencing Weekly Export (`GET /v1/index/summary?format=csv`, `GET /v1/index/weekly.csv`, and `index-web/`):** Drops `< 30`, rounds all percentages to `0.1%`, replaces exact counts with coarse sample tiers (`30-99`, `100-499`, `500+`), and strips all raw rows and `parity_key` values.

---

## 6. Exact 15 Explicit Host Permissions (Zero `<all_urls>`)

Defined in `extension/wxt.config.ts` and enforced in `scripts/release-check.ts`:

1. `*://*.airbnb.com/*`
2. `*://airbnb.com/*`
3. `*://*.airbnb.cn/*`
4. `*://*.instacart.com/*`
5. `*://*.doordash.com/*`
6. `*://*.ticketmaster.com/*`
7. `*://item.jd.com/*`
8. `*://cart.jd.com/*`
9. `*://trade.jd.com/*`
10. `*://flights.ctrip.com/*`
11. `*://*.trip.com/flights/*`
12. `*://*.temu.com/*`
13. `*://temu.com/*`
14. `*://*.bestbuy.com/*`
15. `*://bestbuy.com/*`

API permissions are limited to `storage`, `activeTab`, `alarms` (plus `sidePanel` on Chromium browsers only). No `<all_urls>`, no `*://*/*`, no `webRequest`, no `cookies`, no `history`.

---

## 7. Ed25519 Signed Selector Manifest Contract

- Served at `GET /v1/selectors/manifest.json` (`schema_version: 1`, `issued_at` UTC ISO-8601, `merchants`, `signature_ed25519`).
- **Zero Executable Code:** Only boolean `enabled` kill-switches, semver `version`, and CSS selector strings (`<= 256` chars, rejecting `javascript:`, `<script`, `eval(`, `new Function`).
- **Cryptographic Verification:** Web Crypto Ed25519 signature over canonical sorted JSON payload, checked against a pinned 2-key SPKI rotation ring (`MANIFEST_PUBLIC_KEY_SPKI_RING`) with monotonic `issued_at` anti-downgrade enforcement.

---

## 8. Offline Companion PWA & Extension Bundle Rules

- **Extension (`extension/`):** Zero `.wasm`, `.traineddata`, or `.gz` OCR payloads bundled; unpacked bundle target `<= 300 KiB` (hard cap `< 2.5 MB`).
- **Companion PWA (`companion/`):** Strict same-origin CSP (`connect-src 'self'; worker-src 'self'`), zero image uploads, explicit user click before loading optional local `/ocr/` packs.
- **Public Index Dashboard (`index-web/`):** Zero third-party CDNs, zero external fonts, strict CSP (`script-src 'self'; style-src 'self'; connect-src 'self' https://api.price-truth-checker.app`), bundle `<= 35 KiB`.
- **100% EN / `zh_CN` Parity:** Verified automatically by CI and Vitest across `extension/public/_locales/{en,zh_CN}/messages.json`, `companion/src/i18n.ts`, and `index-web/`.

---

## 9. Permanent Non-Goals

- No merchant pay-to-hide or paid suppression of verified fee/gap data.
- No ads, affiliate kickbacks, cookie stuffing, coupon auto-injection, or behavioral telemetry.
- No server-side scraping, residential proxy networks, or anti-bot/CAPTCHA bypass.
- No automated chargeback, `12315`, or FTC legal filing (proof cards remain user-actionable evidence only).
- No simultaneous full-scale commercialization of both Track A Consumer Index and Track B B2B SaaS (Track A selected for `v1.0.0`).
