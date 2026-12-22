# Security Policy — `price-truth-checker`

## Supported Versions

| Version | Supported | Notes |
| :--- | :---: | :--- |
| `1.0.x` | Yes | Active GA branch (security & selector-drift patches) |
| `< 1.0.0` | No | Beta releases superseded by `v1.0.0` |

## Reporting a Vulnerability

Please report security or privacy issues **privately** before public disclosure:

- **Email:** `price-truth-checker@qjx12388.github.io`
- **GitHub Security Advisories:** `https://github.com/qjx12388/price-truth-checker/security/advisories/new`
- **RFC 9116 Metadata:** `status/.well-known/security.txt`

Include:
1. Affected component (`extension/`, `worker/`, `companion/`, `index-web/`, or `shared/`).
2. Minimal reproduction steps (avoid including real personal order data or live credentials).
3. Impact assessment (especially any PII egress, allow-list bypass, host-permission escape, Ed25519 verification bypass, or CSP regression).

## Response SLA Targets

| Severity | Initial Triage | Mitigation Target |
| :--- | :---: | :---: |
| **Critical / Privacy Leak / Key Compromise** | `<= 24 hours` | Emergency manifest kill-switch (`enabled: false`) or hotfix release `<= 24h` |
| **High** | `<= 48 hours` | Patch release & advisory |
| **Merchant DOM / Selector Drift** | `<= 24 hours` | Signed manifest selector update target `<= 48 hours` |
| **Medium / Low** | `<= 7 days` | Next scheduled `1.0.x` maintenance release |

## In-Scope Surfaces

- MV3 Browser Extensions (Chrome, Edge, Firefox — strictly 15 explicit host permissions)
- Hosted Offline Companion PWA (`companion/`) and Apple Shortcuts plist generators
- Public Price-Penalty Index Dashboard (`index-web/`)
- Cloudflare Worker Parity & Index API (`worker/`) and D1 schema/TTL purge cron
- Ed25519 selector manifest signing (`scripts/sign-manifest.ts`) & offline Supporter token verification (`shared/src/supporter-token.ts`)
- Local AES-GCM-256 Proof Card archive encryption (`extension/src/proof-archive.ts`)

## Key Management & Disclosure

- **Zero private keys** are ever committed to this repository.
- Rotation and compromise-recovery procedures are documented in [`docs/key-rotation.md`](./docs/key-rotation.md).
- Frozen privacy invariants are documented in [`docs/COMPLIANCE-SPEC-v1.md`](./docs/COMPLIANCE-SPEC-v1.md).

## Safe Harbor

Good-faith security research against your own local builds, sanitized fixtures, or staging deployments is welcomed and appreciated. Do **not** run automated scraping, credential stuffing, or load tests against third-party merchant websites or production user traffic.
