# `price-truth-checker` (v0.3.0)

A bilingual (**English + `zh-CN`**), privacy-preserving browser extension (Chrome / Edge / Firefox MV3), offline mobile-quote companion PWA, public adapter-health status page, and production-ready Cloudflare Worker parity API that exposes **hidden checkout drip fees**, **conditional promo fine print**, and **member-vs-guest price gaps (大数据杀熟)** locally with zero auto-popups, zero affiliate tags, and zero server-side scraping.

> **Spec:** [`REQUIREMENTS.md`](./REQUIREMENTS.md) · **Plan:** [`PLAN.md`](./PLAN.md) · **v0.3 Plan:** [`plans/v0.3-plan.md`](./plans/v0.3-plan.md) · **Privacy:** [`docs/privacy-policy.md`](./docs/privacy-policy.md) · **Store Disclosures:** [`docs/store-listing.md`](./docs/store-listing.md)

## What's New in `v0.3.0` (`D03-1`–`D03-6`)

- **Calibrated Multi-Fallback Selectors & `0.3.0` Adapters (`D03-1`):**
  - All 8 adapters (`airbnb`, `instacart`, `doordash`, `ticketmaster`, `jd`, `ctrip`, `temu`, `bestbuy`) upgraded to `0.3.0` with ordered semantic/ARIA/structural fallback selector chains (`<= 256` chars, priority-order matching, zero brittle CSS-in-JS hashes).
  - **`32` sanitized HTML fixtures** (`4` per merchant, including realistic `04-live-calibrated.html`) + automated PII scanner CLI (`scripts/scrub-fixture.ts`).
- **Ed25519 Signed Selector Manifest Pipeline (`D03-2`):**
  - Signing CLI (`scripts/sign-manifest.ts`), 2-key rotation public key ring (`MANIFEST_PUBLIC_KEY_SPKI_RING`), and monotonic `issued_at` downgrade protection (no private keys committed).
  - `extension/src/manifest-client.ts` wired into `background.ts` (startup/install + 24h `chrome.alarms` refresh, `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`, `ptc_verified_manifest_v1` cache) and `content.ts` (`PTC_GET_MANIFEST` → `registry.setManifest()`, remote kill-switch → `DISABLED`).
  - GitHub Actions workflows: [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) and [`.github/workflows/selector-manifest.yml`](./.github/workflows/selector-manifest.yml).
- **Production-Ready Cloudflare Worker & Observability (`D03-3`):**
  - `[env.staging]` and `[env.production]` D1 configs + Cloudflare native Rate Limiting bindings (`RL_READ`, `RL_WRITE`, graceful `EphemeralRateLimiter` fallback for offline tests) in [`worker/wrangler.toml`](./worker/wrangler.toml).
  - Migration [`worker/migrations/0003_v03_system_health.sql`](./worker/migrations/0003_v03_system_health.sql) single-row non-PII `system_health` heartbeat exposed on `GET /v1/health` (`last_cron_age_sec`, `stale_alert` if `> 7200s`, `manifest_issued_at`), strict `16 KiB` body cap (`413`), and `X-Content-Type-Options: nosniff`.
  - Env-driven `apiBaseUrl` via `VITE_PTC_API_BASE_URL` (production default: `https://api.price-truth-checker.app`).
- **Public Adapter-Health Status Page (`D03-4`):**
  - Zero-tracker static status page under [`status/`](./status/) (`< 25 KiB`) displaying live `/v1/health`, cron freshness, manifest `issued_at`, and badges for all 8 merchants + `companion/`.
- **Store Packaging & `release:check` (`D03-5`):**
  - Production Firefox Gecko ID `price-truth-checker@qjx12388.github.io`, `strict_min_version: '140.0'`, explicit `data_collection_permissions`, bilingual privacy policy & store listing docs.
  - `npm run release:check` runs `typecheck`, `build`, `test`, `zip:chrome`, `zip:firefox`, bundle/ZIP `< 2.5 MB` caps, built-output security scan, EN/`zh_CN` parity check, 32-fixture PII scan, `sw.js` precache verification, and an ephemeral Ed25519 sign/verify/rotation/downgrade/kill-switch drill.
- **Cold-Offline Companion PWA & iOS Shortcut (`D03-6`):**
  - Vite build plugin injects all hashed `assets/*.js` & `assets/*.css` + build-hash `CACHE_NAME` into `companion/dist/sw.js`.
  - [`companion/public/_headers`](./companion/public/_headers) enforces strict CSP `connect-src 'none'`.
  - iOS Shortcut generator & bilingual setup guide under [`companion/shortcut/`](./companion/shortcut/README.md).

## Workspace Layout

- `shared/` — Zero-dependency TS core (types, minor-unit math, SHA-256 canonicalizer, allow-list validator, Ed25519 key-ring manifest verifier, Proof Card PNG/Markdown renderer, B2B audit exporter & CLI)
- `extension/` — WXT MV3 + Preact side panel, 8 merchant adapters (`0.3.0`), `manifest-client.ts`, `_locales/{en,zh_CN}/messages.json`
- `worker/` — Cloudflare Worker API + D1 migrations `0001`→`0002`→`0003` + offline `node:sqlite` harness
- `companion/` — Offline Preact + Vite PWA (`sw.js` hashed precache, `_headers` CSP, `shortcut/`)
- `status/` — Static `< 25 KiB` adapter-health status page
- `scripts/` — `scrub-fixture.ts`, `sign-manifest.ts`, `release-check.ts`
- `docs/` — `privacy-policy.md`, `store-listing.md`
- `fixtures/` — `32` sanitized HTML fixtures (`4` per merchant × `8` merchants)

## Commands

```bash
cd projects/price-truth-checker
npm install
npm run release:check    # full v0.3 verification gate + Chrome/Firefox ZIPs
npm run typecheck
npm run build
npm test
node --experimental-strip-types scripts/scrub-fixture.ts --scan fixtures
```

## Post-Push Live Deployment Steps (Require User Credentials)

Live infrastructure and store uploads are **not** automated in this repo without maintainer accounts/secrets:
1. **Cloudflare D1 & Worker:** Create staging/prod D1 databases via `wrangler d1 create`, replace the placeholder UUIDs in `worker/wrangler.toml`, apply migrations `0001`–`0003`, set `RATE_LIMIT_SALT`, and run `wrangler deploy --env staging` → `--env production`.
2. **Ed25519 Manifest Signing Key:** Generate an Ed25519 keypair offline (`openssl genpkey -algorithm ed25519`), populate `MANIFEST_PUBLIC_KEY_SPKI_RING` in `shared/src/manifest.ts` (or `VITE_PTC_MANIFEST_PUBKEYS` at build time), and store the private key solely in the GitHub Actions protected `release-manifest` secret `MANIFEST_SIGNING_PRIVATE_KEY`.
3. **Companion PWA & Status Page:** Deploy `companion/dist/` (with `_headers` CSP) and `status/` to Cloudflare Pages; optionally sign the generated iOS Shortcut plist with `shortcuts sign --mode anyone` on macOS.
4. **Browser Stores:** Upload `extension/.output/price-truth-checkerextension-0.3.0-{chrome,firefox}.zip` to Chrome Web Store (Unlisted), Edge Add-ons (Hidden), and Firefox AMO (Beta) using [`docs/store-listing.md`](./docs/store-listing.md) and [`docs/privacy-policy.md`](./docs/privacy-policy.md).

## Privacy & Compliance Guarantees

- Strictly 15 explicit merchant host permissions (zero `<all_urls>`).
- Zero `eval`, zero `new Function`, zero remote executable JS.
- Zero affiliate tags, zero coupon auto-injection, zero auto-popups, zero merchant DOM mutation.
- Zero server-side scraping or anti-bot/CAPTCHA bypass.
- Opt-out parity mode emits strictly `0` outbound bytes; Companion PWA enforces `connect-src 'none'`.
