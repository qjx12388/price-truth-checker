# Changelog

All notable changes to `price-truth-checker` are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Semantic Versioning.

## [1.1.1] — 2026-12-23

### Added
- **Safari MV3 Web Extension support:** Added `wxt build -b safari --mv3`, Safari-only `entrypoints/popup/` (with `sidepanel` excluded on Safari), crisp Canvas-rendered PNG icons (`16..256`), API guards (`setBadgeBackgroundColor`, `memorySlots`), and universal Swift Xcode container script (`scripts/build-safari-xcode.sh`).
- **Multi-platform Release workflow (`.github/workflows/release.yml`):** Publishes Chrome, Edge/Firefox, and Safari MV3 zips, universal macOS Safari `.dmg`, Companion PWA, Public Index Web, Status Page, B2B CLI, Worker bundle, and `SHA256SUMS.txt` (plus iOS Simulator verification).
- Added permanent `background-sw-boot` VM regression gate ensuring classic IIFE MV3 service workers contain zero DOM/`document.baseURI` references.

### Fixed
- **P0 MV3 Service Worker crash:** Eliminated `ReferenceError: document is not defined` caused by Rollup lowering `typeof import.meta !== 'undefined'` to `document.baseURI` in `background.js` across Chrome, Firefox, and Safari.
- Added live Side Panel `PTC_STATE_UPDATED` sync and deferred `URL.revokeObjectURL` (`5000ms`) across extension, companion PWA, and `index-web/` for WebKit/Safari and Firefox downloads.
- Fixed CLI `--help` / `--format` / missing-file exit codes (`0` / `2` / `1`) in `day60-report.ts` and `b2b-audit-cli.ts`.
- Synced `package-lock.json` for `npm ci` and invoked `npm` via `process.env.npm_execpath` in `scripts/release-check.ts` for Windows CI compatibility.

## [1.1.0] — 2026-12-22

### Added
- Synced 5-language READMEs (`en`, `zh-CN`, `ja`, `ko`, `es`) with use cases, examples, and PII-free screenshots (`companion-pwa.png`, `index-web.png`, `status-page.png`).

## [1.0.0] — 2026-12-22

### Added
- Frozen `v1.x` compliance/API specs, anti-differencing Public Price-Penalty Index (`index-web/`, `k >= 30`, sample tiers `30-99`/`100-499`/`500+`), offline Ed25519 supporter token (`PTS1...`), `nightly-canary.yml`, `SECURITY.md`, and `docs/audits/v1.0-privacy-audit-readiness.md`.
- Clean CLI `--help`/exit codes, ESM `d1-harness`, local UI timeout, and same-origin enforcement.

## [0.5.0] — 2026-12-22

### Added
- On-device OCR (`companion/src/ocr.ts`), hardened parser (`13` noise fixture tests), Apple Live Text Shortcut, adapter health counters & drift reporting, proof-card presets, B2B connectors, and Day-60 decision dossier.

## [0.3.0] — 2026-12-22

### Added
- Beta readiness across 8 merchant adapters, Ed25519-signed remote CSS selector manifest verification, hourly cron purge, and `status/` health page.

## [0.2.0] — 2026-12-22

### Added
- Expanded merchant adapter suite, offline Companion PWA foundation, and sanitized fixture library.

## [0.1.0] — 2026-12-22

### Added
- Initial local-first fee breakdown engine, minor-unit arithmetic, redacted proof-card exporter, and bilingual (`en`/`zh-CN`) MV3 extension shell.
