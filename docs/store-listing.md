# Store Listing & Review Disclosures — `v1.1.1` (GA)

## 1. Metadata & Identifiers

| Field | Value |
| :--- | :--- |
| **Extension Name (EN)** | Price Truth Checker |
| **Extension Name (`zh-CN`)** | Price Truth Checker（价格真相核查） |
| **Version** | `1.1.1` (General Availability) |
| **Browser Floor** | Chrome `120+`, Edge `120+`, Firefox `128+` (`strict_min_version: 140.0` for `data_collection_permissions`), Safari `17+` (macOS/iOS MV3) |
| **Firefox Gecko ID** | `price-truth-checker@qjx12388.github.io` |
| **Firefox `strict_min_version`** | `140.0` (supports `data_collection_permissions.optional`) |
| **Firefox Data Collection** | `required: ["none"]`, `optional: ["technicalAndInteraction"]` |
| **Chrome / Edge Archive** | `price-truth-checker-1.1.1-chrome-mv3.zip` |
| **Firefox Archive** | `price-truth-checker-1.1.1-firefox-mv3.zip` |
| **Safari MV3 Archive** | `price-truth-checker-1.1.1-safari-mv3.zip` |
| **Safari macOS App Container** | `PriceTruthChecker-Safari-1.1.1-macos-universal.dmg` |
| **Compliance Spec** | `docs/COMPLIANCE-SPEC-v1.md` |
| **Privacy Policy** | `https://qjx12388.github.io/price-truth-checker/privacy.html` (source: `docs/privacy-policy.md`) |
| **Audit Readiness** | `docs/audits/v1.0-privacy-audit-readiness.md` *(external auditor sign-off pending engagement)* |
| **Security Policy** | `SECURITY.md` + `https://qjx12388.github.io/price-truth-checker/.well-known/security.txt` |
| **Status Page** | `https://qjx12388.github.io/price-truth-checker/status/` |

> Note: Uploading `v1.1.1` archives to Chrome Web Store, Microsoft Edge Add-ons, Firefox AMO (staged rollout `10% → 50% → 100%`), and Apple App Store Connect requires maintainer store accounts and signing certificates post-release.

---

## 2. Single-Purpose Statement (Chrome / Edge / AMO Reviewers)

**EN:** Price Truth Checker has a single purpose: reading visible price, fee, tax, discount, and pricing-policy information on 8 supported shopping/travel sites so users can verify mandatory checkout drip fees, compare clean guest vs. member prices, and export redacted local proof cards.

**中文：** Price Truth Checker 具有单一用途：在 8 个受支持的购物与出行站点上以只读方式解析可见价格、附加费、税费、优惠及政策文案，帮助用户核查结账隐藏费用、对比访客与会员价格，并在本地导出脱敏证据卡。

---

## 3. Permissions & Host Justification (All 15 Explicit Patterns — Zero `<all_urls>`)

### API Permissions

| Permission | Justification |
| :--- | :--- |
| `storage` | Stores user opt-in settings, 30-day local promo-promise snapshots, temporary compare slots, and Ed25519-verified CSS selector manifest cache. |
| `activeTab` | Reads the active supported merchant tab only when inspecting prices or opening a clean compare URL. |
| `alarms` | Schedules a once-per-24h refresh of the read-only, Ed25519-signed CSS selector manifest (no user telemetry). |
| `sidePanel` *(Chrome/Edge only)* | Renders the click-to-open bilingual Side Panel with zero auto-popups or merchant page overlays. |

### Host Permissions (`15` Exact Patterns)

1. `*://*.airbnb.com/*` — Read nightly vs. cleaning/service/tax checkout breakdowns and native total-before-taxes toggle.
2. `*://airbnb.com/*` — Same (apex domain).
3. `*://*.airbnb.cn/*` — Same (China domain).
4. `*://*.instacart.com/*` — Separate delivery/service/regulatory fees from optional shopper tip.
5. `*://*.doordash.com/*` — Separate delivery/service/driver-benefits fees from tip and capture promo promises locally.
6. `*://*.ticketmaster.com/*` — Distinguish face value vs. Verified Resale, dynamic pricing, facility/service/processing fees.
7. `*://item.jd.com/*` — Read SKU price, PLUS vs. regular price, flash-sale badge, and coupon eligibility chips.
8. `*://cart.jd.com/*` — Same on JD shopping cart page.
9. `*://trade.jd.com/*` — Same on JD checkout settlement summary.
10. `*://flights.ctrip.com/*` — Separate base fare, airport/fuel tax, and pre-checked insurance/lounge add-ons; offer clean direct-airline prompt.
11. `*://*.trip.com/flights/*` — Same on Trip.com flights pages.
12. `*://*.temu.com/*` — Detect conditional free-gift/wheel threshold fine print (`PROMO_CONDITIONAL`) and shipping/tax fees.
13. `*://temu.com/*` — Same (apex domain).
14. `*://*.bestbuy.com/*` — Extract standard vs. My Best Buy Plus/Total pricing and official price-match checklist notes.
15. `*://bestbuy.com/*` — Same (apex domain).

---

## 4. Zero Remote Executable Code Attestation

- No `eval()`, no `new Function()`, no remote `<script>`, no external CDN code.
- Remote `/v1/selectors/manifest.json` delivers **strictly JSON CSS selector strings (`<= 256` chars, safety regex filtered) and boolean `enabled` kill-switches**, verified via Web Crypto Ed25519 against a pinned 2-key rotation ring with monotonic `issued_at` rejection.
- Default API base URL is configurable at build time via `VITE_PTC_API_BASE_URL` (default: `https://api.price-truth-checker.app`) and receives **0 outbound parity bytes** unless the user opts in.

---

## 5. Store Listing Copy (EN & `zh-CN`)

### English Short Description
Expose hidden checkout drip fees, conditional promos & member-vs-guest gaps locally on 8 sites. Zero popups, zero affiliates, zero PII.

### English Full Description
Price Truth Checker helps shoppers and travelers see the real all-in price before clicking Pay — with zero auto-popups, zero affiliate links, and zero personal data collection.

- **Fee X-Ray on 8 Merchants:** Airbnb, Instacart, DoorDash, Ticketmaster, JD, Ctrip / Trip.com, Temu, and Best Buy.
- **Exact Minor-Unit Math:** Isolates mandatory fees, taxes, discounts, discretionary tips, and pre-checked add-ons without rounding drift.
- **Guest vs. Member Parity:** Compare clean URLs in an Incognito window locally, or opt in to an anonymous `<24h` community baseline (`0` bytes when off).
- **1-Click Redacted Proof Cards:** Export PNG (`1200×675` / `1080×1350`) and Markdown summaries with SHA-256 digests and PII masking.
- **100% Independent:** Never injects coupons, never modifies checkout buttons, and never scrapes merchants.

### 中文简介
在 8 大平台本地只读拆解隐藏结账费用、促销限制条件与会员/访客价差。零弹窗、零返利、零个人隐私收集。

### 中文完整说明
Price Truth Checker 帮助消费者在点击付款前看清真实到手价——零自动弹窗、零返利链接、零 PII 收集：
- 支持 Airbnb、Instacart、DoorDash、Ticketmaster、京东（JD）、携程/Trip.com、Temu、Best Buy。
- 严格区分基础价、必选费用、税费、优惠、可选小费及默认勾选附加项（如航空保险）。
- 本地无痕窗口对比访客价，或自愿开启匿名 `<24h` 社区基线（默认关闭，`0` 字节外发）。
- 一键导出脱敏 PNG / Markdown 证据卡（含 SHA-256 摘要与 12315 维权模板）。

---

## 6. Screenshot Checklist (`1280×800`)

1. EN: Airbnb fee X-Ray breakdown (native total-before-taxes badge).
2. EN: DoorDash fee X-Ray with tip isolation & saved promo promise.
3. EN: Temu `PROMO_CONDITIONAL` warning & Best Buy price-match checklist.
4. `zh-CN`: JD PLUS vs. regular delta & locked coupon audit.
5. `zh-CN`: Ctrip pre-checked add-on split + clean Proof Card PNG export.

---

## 7. Reproducible Firefox AMO Source Build Instructions

```bash
# Prerequisites: Node.js >= 22.0.0, npm >= 10.0.0
npm ci
npm run build:firefox
npm run zip:firefox -w extension
# Output: extension/.output/price-truth-checkerextension-1.1.1-firefox.zip
```

## 8. Store Upload Checklists (Chrome, Edge, Firefox AMO, Apple Safari)

### Chrome Web Store & Microsoft Edge Add-ons
1. Download `price-truth-checker-1.1.1-chrome-mv3.zip` and verify against `SHA256SUMS.txt`.
2. Upload package in Chrome Web Store Developer Dashboard / Partner Center.
3. Paste the Single-Purpose Statement (Section 2), 15 host-permission justifications (Section 3), and zero-remote-code attestation (Section 4).
4. Set Privacy Policy URL to `https://qjx12388.github.io/price-truth-checker/privacy.html`.
5. Upload `1280×800` screenshots (Section 6) and submit for staged rollout (`10% → 50% → 100%`).

### Firefox AMO
1. Download `price-truth-checker-1.1.1-firefox-mv3.zip` and generate a clean source tarball (`git archive --format=zip -o source.zip v1.1.1`).
2. Confirm Gecko ID `price-truth-checker@qjx12388.github.io` and `data_collection_permissions` declarations match Section 1.
3. Submit zip + source tarball + Section 7 build commands to AMO Developer Hub.

### Apple Safari Web Extension (macOS & iOS App Store / Developer ID Notarization)
1. On macOS with Xcode installed, run `npm ci && npm run build:safari:xcode` (or use `PriceTruthChecker-Safari-1.1.1-macos-universal.dmg` for direct distribution).
2. Configure your Apple Developer Team ID, provisioning profiles, and signing identity inside Xcode for both macOS and iOS targets.
3. For direct macOS distribution outside the App Store, sign with Developer ID Application, submit via `xcrun notarytool submit --wait`, and staple via `xcrun stapler staple`.
4. For App Store submission, archive in Xcode → Upload to App Store Connect, attach Privacy Policy URL `https://qjx12388.github.io/price-truth-checker/privacy.html`, and declare App Privacy ("Data Not Collected" by default; optional anonymous aggregate notes if opt-in is disclosed).
