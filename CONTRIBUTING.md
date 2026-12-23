# Contributing to `price-truth-checker`

Thank you for helping improve `price-truth-checker`. Contributions are licensed under the [MIT License](LICENSE).

## Local Development & Verification

Prerequisites: Node.js `>= 22.0.0`, npm `>= 10.0.0`. For building the macOS/iOS Safari Xcode container, macOS with Xcode is required (`bash scripts/build-safari-xcode.sh`).

```bash
npm ci
npm run release:check
node --experimental-strip-types scripts/scrub-fixture.ts --scan fixtures
```

For targeted builds:
```bash
npm run build:chrome
npm run build:firefox
npm run build:safari
npm run build:companion
```

## Pull Request Guidelines

- Always sanitize HTML fixtures and pass `scripts/scrub-fixture.ts --scan fixtures` — **never** commit personal order data, emails, cookies, or live account tokens.
- Keep `companion/`, `index-web/`, and `status/` zero-tracker, zero-CDN, and within their CSP and byte-budget checks in `scripts/release-check.ts`.
- Never request `<all_urls>`, never inject affiliate links or popups, and preserve the `0` outbound byte guarantee when Community Baseline mode is off.
- Ensure `background.js` remains free of `document.baseURI` / DOM dependencies (verified by `background-sw-boot` in `release:check`).
- For security or privacy issues, follow [`SECURITY.md`](SECURITY.md) rather than opening a public issue.
