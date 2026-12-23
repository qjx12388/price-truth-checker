# Support & Release Lifecycle Policy (`price-truth-checker`)

## 1. Semantic Versioning

Starting with `v1.0.0`, `price-truth-checker` follows SemVer 2.0.0:
- **Patch (`1.1.x`):** Bug fixes, selector-drift calibration updates, Safari/browser compatibility fixes, and security patches.
- **Minor (`1.x.0`):** Additive features, new merchant adapters, and non-breaking manifest/API additions.
- **Major (`2.0.0`):** Reserved for breaking public API (`GET /v1/index/summary`) or schema changes.

## 2. Browser & Surface Support Matrix

| Surface | Floor / Target | Distribution |
| :--- | :--- | :--- |
| Chrome / Edge MV3 | Chromium `120+` | GitHub Release zip (store submission pending) |
| Firefox MV3 | Firefox `140+` (`data_collection_permissions`) | GitHub Release zip (AMO submission pending) |
| Safari MV3 | macOS universal `.dmg` / iOS Xcode container | GitHub Release `.dmg` & zip (App Store pending) |
| Offline Companion PWA | Modern browsers (`connect-src 'self'`) | Hosted on GitHub Pages (`/companion/`) |
| Public Index Web & Status Page | Static HTML/CSS/JS, zero trackers | Hosted on GitHub Pages (`/index/`, `/status/`) |
| B2B Audit CLI | Node.js `>= 22.0.0` | GitHub Release `.tar.gz` / `.zip` |

## 3. Selector Manifest Cadence & Zero-Telemetry Guarantee

- When a merchant changes DOM markup, report sanitized drift details via [GitHub Issues](https://github.com/qjx12388/price-truth-checker/issues).
- Remote selector manifests contain strictly JSON CSS selectors and boolean kill-switches verified with pinned Ed25519 keys — zero remote executable code.
- Local fee inspection and Companion PWA work **100% offline** with `0` outbound parity bytes when Community Baseline mode is disabled.

## 4. Security Contact

For privacy leaks, Ed25519 verification issues, or CSP regressions, follow [`SECURITY.md`](SECURITY.md) privately before public disclosure.
