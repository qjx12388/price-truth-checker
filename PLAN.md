# `price-truth-checker` — v0.1 MVP Implementation Plan

> **Scope:** Full v0.1 MVP (`FR-01`–`FR-07`). Post-MVP stretch features (`FR-08` Temu/Best Buy fine-print scanner, `FR-09` iOS Share Sheet / WeChat Mini-Program companion, `FR-10` Public Price-Penalty Index / B2B Audit Export) are explicitly deferred to **v0.2**.
> **Spec Reference:** [`REQUIREMENTS.md`](./REQUIREMENTS.md)

---

## 1. Workspace Layout (npm workspaces, TypeScript strict)

```text
projects/price-truth-checker/
├── package.json                 # npm workspaces: ["shared", "extension", "worker"]
├── tsconfig.base.json           # strict TS 5.x settings (noUncheckedIndexedAccess, exactOptionalPropertyTypes)
├── vitest.config.ts             # Unified test runner (shared, extension, worker offline tests)
├── PLAN.md                      # This plan
├── README.md                    # Build, test, unpacked Chrome/Firefox loading, local Worker instructions
├── shared/                      # Zero-runtime-dependency core library (browser MV3 + Worker + Node 22)
│   └── src/
│       ├── types.ts             # Exact §7.5 SurfaceAdapter, PriceObservation, FeeLineItem, Parity API contracts
│       ├── money.ts             # Exact integer minor-unit currency parser & arithmetic (zero float drift)
│       ├── canonicalizer.ts     # FR-04 SHA-256 parity_key & sku_or_route_hash normalizer + URL cleaner
│       ├── validator.ts         # Strict allow-list ObservationPayload validator (rejects unknown fields -> 400)
│       ├── manifest.ts          # Ed25519 selector manifest verifier (Web Crypto) + default selector definitions
│       ├── proof-card.ts        # Proof card payload builder, redaction engine, SHA-256 integrity digest, Markdown/12315 template
│       └── index.ts
├── extension/                   # WXT (Manifest V3) + Preact + scoped CSS (Chrome & Firefox MV3, < 2.5 MB)
│   ├── wxt.config.ts            # Host permissions strictly limited to the 5 MVP surfaces (NO <all_urls>)
│   ├── public/_locales/
│   │   ├── en/messages.json     # 100% EN locale keys
│   │   └── zh_CN/messages.json  # 100% zh-CN locale key parity
│   ├── entrypoints/
│   │   ├── background.ts        # MV3 service worker: state store, badge updates, Slot A/B, optional parity client, daily manifest check
│   │   ├── content.ts           # Read-only DOM observer (throttled MutationObserver, 250ms debounce, zero merchant mutation)
│   │   └── sidepanel/           # Click-to-open Side Panel (Chrome sidePanel / Firefox sidebar_action; zero auto-popup)
│   │       ├── index.html
│   │       ├── main.tsx
│   │       ├── App.tsx
│   │       └── style.css
│   └── src/
│       ├── adapters/
│       │   ├── registry.ts      # Fault-isolated runner (try/catch, circuit breaker -> DEGRADED)
│       │   ├── helpers.ts       # Safe query helpers, confidence tags, text extraction
│       │   ├── airbnb.ts        # Airbnb search cards & listing pages (all-in badge, never guesses missing fees)
│       │   ├── delivery.ts      # Instacart & DoorDash cart/checkout (mandatory vs tip vs tax, promo promise snapshot)
│       │   ├── ticketmaster.ts  # Ticketmaster primary vs Verified Resale, dynamic flag, face-value fee delta
│       │   ├── jd.ts            # JD SKU/cart/settlement (PLUS vs regular, flash_sale flag, coupon eligibility audit)
│       │   └── ctrip.ts         # Ctrip/Trip.com flights (pre-checked add-ons, trip/baggage hash, direct airline/Umetrip prompt)
│       ├── i18n.ts              # Instant EN <-> zh-CN switcher backed by locale JSON (zero hardcoded strings)
│       ├── parity-client.ts     # Mode B opt-in client (strict opt-out = 0 outbound bytes) + Mode A incognito helper
│       ├── promo-store.ts       # FR-03 DoorDash/Instacart local 30-day promo-promise snapshot store
│       ├── direct-links.ts      # FR-03 clean non-affiliate direct-airline / Umetrip URL builder
│       └── proof-canvas.ts      # FR-06 local HTML5 Canvas / OffscreenCanvas PNG renderer + pure-TS SVG/PNG fallback for tests
├── worker/                      # Cloudflare Worker (TypeScript) + D1 schema (offline-testable via node:sqlite)
│   ├── wrangler.toml            # D1 binding + hourly cron trigger (`0 * * * *`)
│   ├── migrations/
│   │   └── 0001_init.sql        # Exact §7.3 D1 schema (zero PII tables, 24h TTL)
│   └── src/
│       ├── index.ts             # Router: GET /v1/parity/:key, POST /v1/observations, GET /v1/selectors/manifest.json, GET /v1/health, scheduled()
│       ├── d1-types.ts          # Strict D1Database minimal interface (zero bloat)
│       ├── rate-limit.ts        # Ephemeral rotating-window rate limiter (read 60/min, write 20/hr; no IP persisted)
│       └── stats.ts             # Median/p25/min/max/delta/confidence aggregator + >10x outlier guard
└── fixtures/                    # 18 sanitized static HTML fixtures (>= 3 per merchant)
    ├── airbnb/                  # standard, search-cards mixed, broken-selectors
    ├── instacart/               # checkout-standard, cart-promo-discount, broken-selectors
    ├── doordash/                # checkout-standard, cart-promo-credit, broken-selectors
    ├── ticketmaster/            # primary-checkout, resale-dynamic, broken-selectors
    ├── jd/                      # sku-plus-standard, sku-flash-sale-locked-coupons, broken-selectors
    └── ctrip/                   # flight-standard, flight-roundtrip-baggage, broken-selectors
```

---

## 2. Core Engineering Decisions

1. **Zero Native C++ Dependencies:** Avoid `node-canvas` completely. Proof card PNG rendering uses browser-native `HTMLCanvasElement` / `OffscreenCanvas` in the extension, plus a pure-TS PNG/SVG raster helper (using `zlib` only in Node tests / pure CRC32 PNG encoder) so `npm test` runs cleanly on macOS Node `v22.17.1` without native compilation.
2. **Strict Integer Minor-Unit Math (`shared/src/money.ts`):** All prices, fees, discounts, and deltas are parsed and summed as exact integer minor units (`cents` / `fen`, respecting zero-decimal currencies like `JPY`/`KRW` and EU comma-decimal formats like `1.234,56 €`). Percentage deltas are derived once for display using integer basis-point rounding to prevent floating-point drift.
3. **Deterministic SHA-256 `parity_key` (`FR-04`):** Uses Web Crypto `crypto.subtle.digest('SHA-256', ...)`:
   - `sku_or_route_hash = sha256(normalized_id).slice(0, 16)`
   - `parity_key = sha256("v1|" + merchant + "|" + sku_or_route_hash + "|" + region_bucket + "|" + currency + "|" + variant_flags).slice(0, 32)`
   - Strips tracking parameters (`utm_*`, `ref`, `refer`, `cu`, `aff_id`, `union_id`, `tag`, `fbclid`, `gclid`).
   - Suppresses community lookup/submission whenever `sku_or_route_hash` cannot be extracted.
4. **Strict Allow-List + Ed25519 Manifest (`shared/src/validator.ts`, `manifest.ts`):**
   - Exact 12-field allow-list for `POST /v1/observations`; any unknown key returns `400 Bad Request`.
   - `±1` minor-unit reconciliation check: `|all_in - (base + mandatory_fees + tax - discount)| <= 1`.
   - Ed25519 manifest signature verified via Web Crypto (`crypto.subtle.verify({ name: 'Ed25519' }, ...)`); rejects invalid signatures and enforces read-only CSS selector strings (never executable code).
5. **5 Surface Adapters & Fault Isolation (`FR-01`–`FR-03`):**
   - `registry.ts` wraps every `parse()` call in `try/catch` with a 3-failure circuit breaker downgrading the merchant to `DEGRADED`.
   - **Airbnb:** Distinguishes `search_card` vs `listing`, respects native "Display total before taxes" toggle, never fabricates missing cleaning fees (`Open listing to verify`).
   - **Instacart / DoorDash:** Separates mandatory platform fees (`delivery` + `service` + `regulatory` + `other`) from optional `tip` and pass-through `tax`. Supports 1-click local `Save Promo Promise` snapshot (`FR-03`, 30-day TTL in `chrome.storage.local`).
   - **Ticketmaster:** Separates `primary` vs `resale` (`Verified Resale`) and flags dynamic/platinum pricing; reports per-ticket and total-order fee delta over face value.
   - **JD (京东):** Extracts numeric SKU from `/(\d+)\.html`, tracks variant/spec changes (`spec_hash`), flags `flash_sale` (`秒杀`), audits coupon chips (`满减`, `PLUS券`, `新人券`, `不可领取`/`擦肩而过`), compares PLUS vs regular.
   - **Ctrip / Trip.com (携程):** Encodes `origin-dest:dep:flightNo:cabin:tripType:baggage` route hash, separates pre-checked add-ons (`addon_bundle`, `mandatory: false`) from base airfare + taxes, and generates clean non-affiliate direct-airline / **Umetrip (航旅纵横)** lookup prompts (`FR-03`).
6. **Dual-Mode Parity Engine (`FR-05`):**
   - **Mode A (Local, Zero Backend):** Opens a stripped clean URL in an incognito/private window when permitted; gracefully falls back to `Copy Clean URL` when incognito permission is absent. Persists Slot A (current/member) & Slot B (guest/clean) in `chrome.storage.session`.
   - **Mode B (Community, Opt-In):** Strictly disabled by default (`0` network bytes on opt-out). Opt-in queries/submits only allow-listed payloads to the Worker API, showing `UNCONFIRMED` (`n=1`), `LOW` (`2<=n<5`), or `VERIFIED` (`n>=5`) confidence badges with neutral disclaimers and amber (`>=5%`) / red (`>=10%` or `>=¥20`/`>=$10`) delta thresholds.
7. **Proof Card Generator (`FR-06`):**
   - Local Canvas 2D (`1200×675` landscape & `1080×1350` portrait) + Markdown export with 12315 / support / card-dispute narrative template.
   - Redaction checkboxes: SKU ID, route/travel date, store/merchant label, region bucket.
   - Computes deterministic SHA-256 integrity fingerprint over the redacted card JSON payload; zero PII or EXIF data.
8. **Zero-Popup Bilingual UI (`FR-07`):**
   - MV3 host permissions strictly limited to Airbnb, Instacart, DoorDash, Ticketmaster, JD, and Ctrip/Trip.com origins.
   - Toolbar badge shows compact delta (`+$42`, `+¥53`, `✓`, `!`). Click-to-open Side Panel (`chrome.sidePanel` / Firefox `sidebar_action`). Zero auto-popups, zero modals, zero CLS.
   - Instant `EN ↔ 中文` toggle using `_locales/en/messages.json` and `_locales/zh_CN/messages.json` (100% key parity).
9. **Cloudflare Worker + Offline D1 Harness (`worker/`):**
   - Exact §7.3 D1 DDL (`price_observations` + `parity_bucket_cache`, zero PII tables).
   - `GET /v1/parity/:parity_key`, `POST /v1/observations`, `GET /v1/selectors/manifest.json`, `GET /v1/health`, and hourly `scheduled()` purge (`DELETE FROM price_observations WHERE expires_at <= ?` and `parity_bucket_cache`).
   - Ephemeral rotating-bucket rate limiter (no IP, Cookie, or User-Agent stored or logged).
   - Timestamp rounding to 300s boundary; `expires_at = observed_at + 86400`; `>10×` median outlier rejection when `n >= 5`.
   - Local test harness wraps Node 22 built-in `node:sqlite` (`DatabaseSync`) implementing the exact `D1Database` subset so all Worker SQL/constraint/TTL/cron tests run 100% offline.

---

## 3. Verification Matrix

| Layer | Suite / Check | Pass Criteria |
| :--- | :--- | :--- |
| 1. Shared Core | `money`, `canonicalizer`, `validator`, `manifest` | Exact integer sums across USD/CNY/EUR/JPY; identical `parity_key` across tracking URLs; distinct keys across compatibility dims; strict allow-list rejects unknown fields; Ed25519 verify passes valid / rejects tampered signatures. |
| 2. HTML Fixtures (18 fixtures) | `adapters.test.ts` (`happy-dom`) | All 6 merchant fixtures (`>= 3` each: standard, promo/bundle/multi-tier, broken) pass exact integer minor-unit sums, fee classifications, Ctrip add-on split, JD flash-sale & coupon flags, DoorDash promo extraction, Airbnb no-guess rule, and `DEGRADED` status with `0` thrown errors. |
| 3. Worker API & Zero-PII | `worker.test.ts` (`node:sqlite` D1 harness) | Unknown field → `400`; math mismatch (`> ±1`) → `422`; `>10×` outlier when `n >= 5` → `422`; rate limit → `429`; 300s bucketing & 24h TTL read filter; `scheduled()` cron purge deletes expired rows; zero PII columns/headers persisted; opt-out client emits `0` outbound bytes. |
| 4. Proof Card & Redaction | `proof-card.test.ts` | EN + `zh-CN` cards render cleanly (including long CJK SKU names); every redaction toggle strips sensitive substrings from both Markdown and Canvas draw-ops/PNG output; deterministic SHA-256 digest matches canonical redacted JSON; PNG magic bytes & dimensions verified. |
| 5. i18n Key Parity | `i18n.test.ts` | `_locales/en/messages.json` and `_locales/zh_CN/messages.json` have 100% identical non-empty key sets and valid placeholder syntax. |
| 6. Build, Size & Static Ban-List | `compliance.test.ts` + `npm run build` | Chrome MV3 + Firefox MV3 bundles each `< 2.5 MB` uncompressed; `host_permissions` contains zero `<all_urls>`; zero matches for `eval(`, `new Function`, `aff_id`, `utm_source`, `union_id`, `puppeteer`, `playwright` in `src/` or `entrypoints/`. |

---

## 4. v0.2 Iteration Plan (`FR-08`–`FR-10`, `M4`)

> **Goal:** Close the remaining 4 `OPP-13` evidence reviews (`EN-EA-053`, `EN-RF-056`, `EN-EA-064`, `CN-PL-056`) and add the B2B / public-index analytics wedge while preserving 100% of v0.1 tests, strict opt-in privacy (`0` bytes egress when opted out), explicit host permissions (no `<all_urls>`), zero scraping, and zero affiliate links.

### 4.1 Scope & Deliverables

| Requirement | Module / Path | Deliverable Summary |
| :--- | :--- | :--- |
| **`FR-08` Temu Promo Fine-Print & Best Buy Price-Match Adapters** | `shared/`, `extension/src/adapters/{temu,bestbuy}.ts`, `extension/wxt.config.ts`, `fixtures/{temu,bestbuy}/`, `worker/migrations/0002_v02_merchants.sql` | Add `temu` (`EN-EA-053`, `EN-RF-056`) and `bestbuy` (`EN-EA-064`) adapters to `MerchantId` (8 merchants total) with explicit host permissions (no `<all_urls>`). `temu` detects gamified "free gift" / spin-wheel / minimum-spend checkout banners, extracts threshold & eligibility fine print, and raises `promo_flag: 'promo_conditional'` / `PROMO_CONDITIONAL` warning with zero popups or coupon injection. `bestbuy` extracts regular vs. My Best Buy Plus/Total pricing and official price-match eligibility checklist (competitor match, member gate, order re-price policy, exclusions). Add 6 sanitized static HTML fixtures (`3` Temu + `3` Best Buy → `24` total across 8 merchants). D1 migration `0002_v02_merchants.sql` widens `merchant` and `promo_flag` `CHECK` constraints cleanly. |
| **`FR-09` Offline Mobile-Flow Companion PWA** | `companion/` (new workspace: TypeScript + Preact + Vite), `shared/src/proof-card-render.ts` | 100% local/offline bilingual (`en` + `zh-CN`) PWA with `manifest.webmanifest` (`share_target` GET handler) + offline cache service worker (zero backend, zero tracking). Parses user-pasted text or shared URLs for **Cainiao (菜鸟寄件, `CN-PL-056`)** shipping/packaging/weight/insurance surcharges, mobile **Ctrip / Umetrip**, **JD App**, **Airbnb**, and **DoorDash** quotes; strips tracking params; compares Guest/Direct vs. Member quotes; generates the exact same redacted PNG & Markdown Proof Card via `shared/src/proof-card.ts` + shared `proof-card-render.ts`. Includes iOS Shortcut setup instructions in `README.md`. |
| **`FR-10` Public Price-Penalty Index & B2B Direct-Fare Audit Export** | `worker/src/index.ts`, `worker/src/stats.ts`, `shared/src/b2b-audit.ts`, `shared/src/b2b-audit-cli.ts` | `GET /v1/index/summary` aggregates active `<24h` brand-level median markup %, mandatory fee %, promo-conditional rate, and member-vs-guest gap rate while **strictly enforcing `sample_count >= 30` k-anonymity** (smaller buckets excluded completely). `shared/src/b2b-audit.ts` + `npm run b2b-audit` CLI ingests authorized corporate travel/procurement CSV/JSON bookings alongside public/direct baseline fares, strips PII columns, masks booking refs, and exports structured CSV + JSON leakage summary reports. |
| **i18n & Docs** | `extension/public/_locales/{en,zh_CN}/messages.json`, `companion/src/i18n.ts`, `README.md` | 100% EN / `zh-CN` key parity across both extension and companion catalogs; concise v0.2 & iOS Shortcut documentation. |

### 4.2 v0.2 Verification Gates

1. `npm run typecheck` passes across `shared`, `worker`, `extension`, and `companion`.
2. `npm run build` produces Chrome MV3 `< 2.5 MB`, Firefox MV3 `< 2.5 MB`, `shared/dist/`, `worker/dist/`, and `companion/dist/`.
3. `npm test` passes 100% offline: all 24 HTML fixtures across 8 merchants, `temu` `PROMO_CONDITIONAL` detection & `bestbuy` price-match checklist, D1 `0001` → `0002` migration upgrade, `GET /v1/index/summary` strict `k >= 30` exclusion test, B2B audit CSV/JSON exporter & CLI test, Cainiao & mobile companion parser + Proof Card tests, zero-PII & opt-out `0`-byte test, EN/`zh-CN` key parity, and static ban-list check (including `companion/src`).
