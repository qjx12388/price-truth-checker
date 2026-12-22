# Day-60 Validation Gate & Decision Dossier

> **Status: Track A Implementation Authorized — Live Day-60 Metrics Pending Post-Launch**  
> **Release:** `v0.5.0` → `v1.0.0` (`TRACK_A_CONSUMER_GA` implementation authorized; live gate metrics pending public-beta launch)  
> **Generated From:** `worker/scripts/day60-report.ts` + Store Dashboards + B2B Pilot Logs  
> **Privacy Invariant:** Zero `parity_key` retained past 24 hours; zero per-user tracking SDKs.

---

## 1. Executive Decision Token

- **Authorized Build Track:** `TRACK_A_CONSUMER_GA` *(user-authorized for `v1.0.0` implementation on 2026-12-22; live Day-60 metrics remain `Pending` post-launch — no live telemetry fabricated)*
- **Live Day-60 Validation Outcome:** `PENDING_LIVE_DATA` (`TRACK_A_CONSUMER_GA` | `TRACK_B_B2B_PIVOT_GA` | `HOLD_REMEDIATE` | `KILL_ARCHIVE`)
- **Decision Date (Implementation Authorization):** `2026-12-22` (live Day-60 review `TBD` post public-beta launch)
- **Reviewers:** Project maintainer (implementation authorization); external privacy auditor (`Pending external engagement`)

---

## 2. Quantitative Day-60 Scorecard (Per `v0.5-plan.md` §7.1)

| Metric | Target | Actual (Day 60) | Source (Privacy-Preserving) | Status |
| :--- | :---: | :---: | :--- | :---: |
| **Top-500 `parity_key` coverage (`n >= 2` within `<24h`)** | **`>= 50%`** | `Pending` | Rolling Day 30–60 mean of `daily_coverage_snapshots` (`worker/scripts/day60-report.ts`) | Pending |
| Total installs (Chrome + Edge + Firefox) | `>= 10,000` | `Pending` | Store developer dashboards (zero extension analytics SDK) | Pending |
| WAU / D30 retention | `>= 30%` | `Pending` | Store aggregate active-user reports | Pending |
| Local Proof Cards exported | `>= 2,000` | `Pending` | Opt-in / community survey aggregate | Pending |
| Supporter tier intent (`$2/mo` or `¥15/mo`) | `>= 1.0%` (`>= 30–100`) | `Pending` | External waitlist page (separate from extension) | Pending |
| Mean adapter uptime (`status == 'OK'`) across 8 merchants | `>= 95%` | `Pending` | `adapter_health_buckets` (rolling 30d) + weekly fixture runs | Pending |
| B2B Pilot audits completed | `>= 3` | `Pending` | Design-partner pilot memos (local CLI runs) | Pending |
| B2B LOIs (`$99–$499/mo`) | `>= 2` | `Pending` | Signed non-binding pilot LOIs | Pending |
| Unresolved PII / security incidents | `0` | `0 (baseline)` | Security review & audit logs | Pending |

---

## 3. Data Privacy & 24-Hour TTL Verification

Attach output of:

```bash
node --experimental-strip-types worker/scripts/day60-report.ts \
  --db <readonly-d1-sqlite-export> \
  --days 30 \
  --installs <store-total> \
  --b2b-lois <loi-count>
```

Checklist:
- [ ] `parity_keys_retained_past_24h` === `0`
- [ ] `daily_coverage_snapshots` contains only `{ day, total_active_keys, top500_keys_n_ge_2, coverage_pct, captured_at }`
- [ ] `adapter_health_buckets` purged past 30 days (`hour_bucket < nowSec - 2592000`)
- [ ] Zero raw URLs, SKUs, cookies, user IDs, or IPs stored in D1 or alert webhooks

---

## 4. Bilingual Seeding & Store Distribution Log (EN + `zh-CN`)

| Channel | Post / Case URL | Verified Case Type | Notes |
| :--- | :--- | :--- | :--- |
| Hacker News / Reddit / Lemmy | `Pending` | Airbnb drip / Ticketmaster / DoorDash | Methodology note attached, zero spam |
| V2EX / Xiaohongshu | `Pending` | JD PLUS / Ctrip vs. Umetrip / Cainiao | `1080×1350` portrait cards |

---

## 5. B2B Alpha Design-Partner Feedback (`3–5` Partners)

| Partner ID (Anonymized) | Feed Format (`concur`/`navan`/`generic`) | Records Audited | Verified Net Leakage | `pii_fields_stripped` | LOI / WTP Signal |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `DP-01` | `Pending` | `—` | `—` | `true` | `—` |
| `DP-02` | `Pending` | `—` | `—` | `true` | `—` |
| `DP-03` | `Pending` | `—` | `—` | `true` | `—` |

---

## 6. Explicit Decision Matrix

- **`TRACK_A_CONSUMER_GA`:** Top-500 `<24h` coverage `>= 50%` AND `>= 10,000` installs (or `>= 30%` D30 retention) AND `>= 95%` uptime → ship Public Price-Penalty Index + `$2/mo` Supporter Tier.
- **`TRACK_B_B2B_PIVOT_GA`:** Top-500 `<24h` coverage `< 50%` at Day 60 → freeze consumer crowd-parity expansion (keep local extension free & maintained) and pivot `v1.0.0` to multi-tenant B2B Corporate Travel & Procurement Direct-Fare Audit SaaS (`$99–$499/mo`) backed by `>= 2` LOIs.
- **`HOLD_REMEDIATE`:** Coverage `35–49%` caused strictly by adapter downtime (`< 90%`) or delayed store approval → one 30-day extension, zero new scope.
- **`KILL_ARCHIVE`:** Coverage `< 50%`, `< 2` B2B LOIs, and `< 3,000` installs → shut down D1 writes, archive crowd backend, keep offline extension & `companion/` open-source.

---

## 7. Sign-Off

- Outcome rationale: User authorized `TRACK_A_CONSUMER_GA` `v1.0.0` implementation (Shared Core `D10-C1..C4` + Track A `D10-A1..A3`) on 2026-12-22. Live Day-60 quantitative scorecard metrics above remain honestly `Pending` until post-launch telemetry is collected; external privacy audit sign-off remains `Pending external engagement`.
- Follow-up action items for `v1.0.0`: Complete external privacy audit (`docs/audits/v1.0-privacy-audit-readiness.md`), deploy Worker + `index-web/` + external billing portal, populate maintainer Ed25519 public key rings, and record real Day-60 metrics via `worker/scripts/day60-report.ts`.
