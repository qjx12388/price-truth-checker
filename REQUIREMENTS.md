# `price-truth-checker` — Product & Engineering Requirements Specification

> **Status:** Draft v0.1 (MVP Spec) | **Date:** 2026-12-22 | **Source Cluster:** `OPP-13` (Rank #9, Score `72.4/100`)  
> **Primary Evidence:** [`data/negative_reviews.json`](../../data/negative_reviews.json) (`11` verified reviews: `EN=7`, `CN=4`, avg severity `3.73/5.00`) | [`reports/negative_reviews_innovation_report.md`](../../reports/negative_reviews_innovation_report.md)  
> **Scope Boundary:** Requirements document only — zero source code or scaffolding included.

---

## 1. Executive Summary & Positioning

**`price-truth-checker`** is a bilingual (**English + `zh-CN`**), privacy-preserving browser extension and verifiable proof-card generator that exposes **hidden checkout drip fees** and **member-vs-guest price discrimination (大数据杀熟)** directly inside a user's own browser session.

Unlike legacy shopping extensions (Honey-style coupon popups, affiliate link hijackers) or server-side price scrapers that hit anti-bot walls, `price-truth-checker` is built on three non-negotiable invariants:

1. **Zero Server-Side Scraping / Zero Bypass:** All price, fee, and promo extraction executes **100% client-side in the user's active tab**, triggered by normal browsing and explicit user action. No headless browsers, proxies, CAPTCHA solvers, credential replay, or anti-bot evasion are ever operated by the project.
2. **PII-Free Crowdsourced Parity:** Optional community baseline comparisons transmit only coarse, anonymized tuples—`(merchant, sku_or_route_hash, region_bucket, currency, tier_flag, observed_price_minor, fee_breakdown_minor)`—with a strict **24-hour TTL** in Cloudflare D1. Cookies, account IDs, order numbers, exact URLs with query tokens, and user identities never leave the browser.
3. **Calm, Conflict-Free UX:** Zero auto-popups, zero DOM injections that alter checkout buttons, zero affiliate kickbacks, and zero ads. Results live in a **toolbar badge + click-to-open side panel**, backed by a **1-click redacted PNG/Markdown Proof Card** ready for social sharing, merchant support escalation, **12315 (CN)** filings, or card-dispute packets.

| Attribute | Positioning |
| :--- | :--- |
| **MVP Target Surfaces (v0.1)** | EN: **Airbnb**, **Instacart / DoorDash**, **Ticketmaster** · CN: **JD (京东)**, **Ctrip / Trip.com (携程)** |
| **Tech Stack** | TypeScript (strict) + **WXT (Manifest V3)** (Chrome / Edge / Firefox) + **Cloudflare Workers + D1 (SQLite)** |
| **Core Wedge** | Side-by-side proof of hidden fee deltas and VIP-vs-guest gaps in `<2` clicks with zero sign-up required |
| **Business Model** | Free core (no ads, no affiliate kickbacks) → optional `$2/mo` (`¥15/mo`) Supporter tier → **B2B Corporate Travel & Procurement Direct-Fare Audit SaaS** pivot path |
| **Anti-Positioning** | *Not* a coupon-injector, *not* a price-history warehouse, *not* an automated chargeback filer, *not* a scraping SaaS |

---

## 2. Evidence Grounding (`OPP-13`)

### 2.1 Quantitative Cluster Profile

All metrics below are computed verbatim from `data/negative_reviews.json` (`opportunity_cluster_id == "OPP-13"`):

- **Evidence count:** `11` verified reviews (`EN=7`, `CN=4`; `10` in *Everyday Services & E-Commerce Experience*, `1` in *Mobile Apps & Digital Services*).
- **Severity:** Mean `3.73/5.00` (`41 / 11`): **8 reviews at Severity 4** (`72.7%`), **3 reviews at Severity 3** (`27.3%`).
- **Priority Score (from Report Section 5):** `((0.30 × 3) + (0.30 × 41/11) + (0.20 × 5) + (0.20 × 3)) × 20 = 72.4 / 100`.
- **Pain Category split:** *Quality Mismatch & Misleading Marketing* (`6`), *Pricing, Subscriptions & Paywall Lock-in* (`5`).
- **Source platforms:** Apple App Store US (`4`), V2EX (`2`), Apple App Store China (`2`), Lemmy (`2`), Hacker News (`1`).

### 2.2 Complete Verified Review Table (11/11 Reviews)

| Review ID | Lang | Platform | Product / Service | Sev | Date | Pain Signal | Source |
| :--- | :---: | :--- | :--- | :---: | :---: | :--- | :--- |
| `EN-EA-035` | `en` | Apple App Store US | DoorDash: Food, Grocery, More | 4 | 2026-12-20 | Unfulfilled advertised promo credits and dismissive scripted support chats requiring escalation threats | [Link](https://itunes.apple.com/us/review?id=719972451&type=Purple%20Software) |
| `EN-EA-053` | `en` | Apple App Store US | Temu: Shop Like a Billionaire | 4 | 2026-12-20 | Deceptive gamified 'free gift' checkout promotions failing to deliver advertised items | [Link](https://itunes.apple.com/us/review?id=1641486558&type=Purple%20Software) |
| `EN-EA-055` | `en` | Apple App Store US | Instacart: Groceries & Food | 3 | 2026-12-19 | Stacking opaque regulatory surcharges atop membership, delivery, and service fees | [Link](https://itunes.apple.com/us/review?id=545599256&type=Purple%20Software) |
| `EN-EA-064` | `en` | Apple App Store US | Best Buy: Tech Deals & Savings | 4 | 2026-12-18 | Misapplied membership-gated price-match policy and lost-order re-pricing refusal | [Link](https://itunes.apple.com/us/review?id=314855255&type=Purple%20Software) |
| `CN-PL-050` | `zh` | V2EX | 京东 PLUS 会员 | 4 | 2026-01-28 | Alleged big-data price discrimination against paid PLUS members with stalled support | [Link](https://www.v2ex.com/t/1189126) |
| `CN-PL-051` | `zh` | V2EX | 京东 PLUS 会员 | 4 | 2021-05-31 | Veteran VIP account excluded from coupons freely available to secondary accounts | [Link](https://www.v2ex.com/t/780303) |
| `CN-PL-056` | `zh` | Apple App Store China | 菜鸟寄件 (Cainiao) | 3 | 2026-12-20 | Bait-and-switch app-download promo and undisclosed shipping/packaging surcharges | [Link](https://itunes.apple.com/cn/review?id=951610982&type=Purple%20Software) |
| `CN-PL-062` | `zh` | Apple App Store China | 携程机票 (Trip.com CN) | 4 | 2026-12-20 | Large airfare markup vs official app with refusal to match/refund price gap | [Link](https://itunes.apple.com/cn/review?id=379395415&type=Purple%20Software) |
| `EN-RF-056` | `en` | Hacker News | Temu | 4 | 2024-05-29 | Missing shipment refund refusal and manipulative gamified shopping UI | [Link](https://news.ycombinator.com/item?id=40507859) |
| `EN-RF-059` | `en` | Lemmy | Airbnb | 4 | 2023-09-08 | Bait-and-switch checkout pricing doubling advertised stay cost | [Link](https://lemmy.world/comment/3251559) |
| `EN-RF-060` | `en` | Lemmy | Ticketmaster | 3 | 2023-11-24 | Monopolistic junk fees driving longtime eventgoers away | [Link](https://lemmy.world/comment/5542375) |

### 2.3 Cross-Market Arbitrage & Compliance Implications (Report Sections 3 & 6)

- **EN vs. CN Arbitrage (Section 3):** *Quality Mismatch & Misleading Marketing* converges closely across markets (`EN 7.8%` vs. `CN 6.2%`, `Δ -1.6 pp`), while *Pricing, Subscriptions & Paywall Lock-in* tilts EN (`21.9%` vs. `15.6%`) with acute drip-fee and ticket/stay surcharge complaints (`$248` → `~$515` Airbnb stay in `EN-RF-059`; stacked Instacart regulatory fees in `EN-EA-055`; Ticketmaster fees in `EN-RF-060`). Conversely, CN surfaces acute **algorithmic member price penalties (大数据杀熟)** and **coupon gating** (`¥352` JD PLUS vs. `¥299` guest in `CN-PL-050`; secondary account receiving coupons withheld from a 10-year `¥300k` account in `CN-PL-051`; `¥820` Ctrip vs. `¥600` Umetrip airfare in `CN-PL-062`). **Product thesis:** Unify both patterns into a single client-side architecture—drip-fee X-Ray + guest-vs-member parity + direct-channel prompts.
- **Evidence-to-Surface Mapping:** v0.1 ships the 5 highest-impact web-extension surfaces (`Airbnb`, `Instacart/DoorDash`, `Ticketmaster`, `JD`, `Ctrip/Trip.com`) covering `7` of `11` reviews directly (`EN-EA-035`, `EN-EA-055`, `EN-RF-059`, `EN-RF-060`, `CN-PL-050`, `CN-PL-051`, `CN-PL-062`). The remaining `4` reviews—gamified promo / missing-gift checks on **Temu** (`EN-EA-053`, `EN-RF-056`), **Best Buy** price-match policy gates (`EN-EA-064`), and **Cainiao** mobile mini-program shipping surcharges (`CN-PL-056`)—are intentionally deferred to v0.2 (`FR-08` / `FR-09`) to prevent MVP scope creep.
- **Blocked-Platform Compliance Lesson (Section 6):** During dataset collection, **JD.com / Taobao** product review pages required login/anti-bot walls, **Amazon** returned HTTP 405, **Best Buy** timed out, and major review aggregators (**G2**, **Trustpilot**, **Capterra**, **Product Hunt**, **Reddit**, **Zhihu**, **Xiaohongshu**, **Baidu Tieba**) blocked unauthenticated automated scraping via HTTP 403 / Cloudflare / login gates. Consumer booking and ticketing sites targeted here (**Airbnb**, **Ticketmaster**, **DoorDash**, **Instacart**, **Ctrip/Trip.com**) enforce comparable anti-bot and ToS protections. Therefore, `price-truth-checker` **categorically rejects server-side scraping** and operates strictly on user-initiated client-side observation.

---

## 3. Target Users & Core Jobs-to-be-Done (JTBD)

| Persona | Market | Profile & Trigger Context | Core Job-to-be-Done | Primary Metric of Value |
| :--- | :---: | :--- | :--- | :--- |
| **P1: Drip-Fee-Fatigued Consumer** ("Alex") | EN (US/EU) | Books weekend stays on Airbnb, orders groceries/takeout on Instacart/DoorDash, buys concert tickets on Ticketmaster. Burned by totals jumping 30–108% at checkout (`EN-RF-059`, `EN-EA-055`, `EN-RF-060`) or missing `$10` promo credits (`EN-EA-035`). | *"When I'm browsing listings or reviewing a cart, show me the true all-in total and fee stack immediately—and let me snapshot promised promo terms before checkout—without cluttering my screen with popups."* | Time saved comparing true totals + verified promo/dispute evidence |
| **P2: Skeptical Loyalty Member** ("Lin") | CN (Mainland & Overseas) | Pays for JD PLUS and books domestic flights on Ctrip. Suspects loyal/high-LTV accounts pay higher prices (`¥352` vs `¥299`), miss coupons, or overpay vs. Umetrip (`¥820` vs `¥600`) (`CN-PL-050`, `CN-PL-051`, `CN-PL-062`). | *"When I'm logged into a VIP account about to pay, check whether an anonymous visitor or official airline channel gets a lower price—and generate a clean, redacted proof card I can send to support or 12315."* | Verified savings per order + complaint-ready evidence card |
| **P3: Corporate Travel & Procurement Manager** ("Morgan") *(v0.2 Pivot Buyer)* | EN + CN B2B | Audits employee flight, hotel, and SaaS/retail expenses booked across OTAs and consumer accounts; suspects systematic OTA markups vs. direct airline fares and invisible fee stacking. | *"When reconciling travel/procurement spend, quantify the exact delta between OTA/member-booked totals and direct-carrier/public baseline rates across routes without violating vendor ToS."* | `%` verified leakage recovered / avoided per quarter |

---

## 4. Functional Requirements — MVP (v0.1) & v0.2 Stretch

Priority levels follow MoSCoW: **P0** (MVP launch blocker), **P1** (MVP fast-follow within Week 3–4 Beta), **P2** (v0.2 Stretch).

### 4.1 MVP (v0.1) Core Requirements

#### `FR-01` — Surface Adapter Registry & Safe DOM Extraction Framework (**P0**)

- **Description:** Implement a declarative, versioned **Adapter Pattern** (`SurfaceAdapter`) isolating all merchant-specific URL matching, DOM selectors, currency parsing, and extraction logic from the core extension runtime.
- **Behavior:**
  - Extension injects a lightweight content script **only** on explicitly declared `host_permissions` matching the 5 MVP surfaces (no `<all_urls>` permission in v0.1).
  - Extraction runs strictly read-only on rendered DOM nodes via throttled `MutationObserver` (coalesced via `requestIdleCallback` / 250ms debounce) or explicit user click.
  - Supports **graceful selector-breakage fallback**: every extracted field returns a typed result `{ value, confidence: 'HIGH' | 'PARTIAL' | 'MISSING', selectorId }`. Missing/changed selectors downgrade the surface status to `DEGRADED` (amber badge `!`), display an honest *"Layout updated — partial breakdown"* notice in the side panel, and **never** throw uncaught exceptions or alter merchant page interactivity.
- **Remote Selector Config (Signed, Read-Only):** Optional versioned JSON selector manifest fetched from Cloudflare static endpoint (max once per 24h, Ed25519 signature verified locally; zero executable JS code ever downloaded — strictly CSS/attribute selector strings and regex capture templates obeying MV3 remote-code bans).
- **Edge Cases:** SPA client-side route transitions (`pushState`/`popstate`), lazy-loaded infinite scroll cards, A/B-tested DOM variants, localized currency formats (`$1,234.56`, `¥1,299.00`, `1.234,56 €`), zero-decimal currencies (`JPY`, `KRW`), and tax-exclusive vs. tax-inclusive regions.
- **Acceptance Criteria:**
  1. Given a supported page loads, zero merchant DOM elements are removed, repositioned, clicked, or mutated (except optional badge pill inside closed Shadow DOM **only** when user enables Airbnb inline card total).
  2. Given 100% of a surface's selectors are broken in a synthetic HTML fixture, `parse()` returns `status: 'DEGRADED'` in `<10ms`, logs zero uncaught errors to `console.error`, and checkout submission proceeds unaffected.
  3. No remote code (`eval`, `new Function`, remote `<script>`) exists anywhere in the build bundle.

#### `FR-02` — Local DOM Drip-Fee & Price Breakdown X-Ray Parser (**P0**)

- **Description:** Extract headline price, mandatory fees, optional tips/add-ons, regulatory surcharges, taxes, discounts, and final payable total locally on all 5 MVP surfaces, computing `feeDelta = allInTotal - basePrice` and `feeRatioPct = (feeDelta / basePrice) * 100`.
- **Per-Surface Adapter Specs (MVP v0.1 — 5 Surfaces):**

| # | Surface (Market) | Target Pages | Extracted Fields | Key Output & UX Highlight | Grounding |
| :---: | :--- | :--- | :--- | :--- | :--- |
| 1 | **Airbnb** (EN) | `/s/*` search results, `/rooms/*` listing page | Nightly rate, nights count, pre-tax subtotal, cleaning fee, Airbnb service fee, occupancy taxes, total all-in price (when rendered on card or detail drawer) | **All-in total price badge** on search cards (when total is present in DOM/ARIA label; never guesses missing cleaning fee — marks `"Est. unavailable"` if absent) + exact fee ratio (`+$267 / +108%` style breakdown) | `EN-RF-059` |
| 2 | **Instacart / DoorDash** (EN) | Storefront cart & `/checkout/*` summary screens | Item subtotal, item-markup flag (when displayed), delivery fee, service fee, regulatory/driver-benefits fee, small-order fee, priority fee, promo/credit discount, tip (isolated separately), taxes, all-in total | **True Fee & Regulatory Surcharge Breakdown** separating mandatory platform fees (delivery + service + regulatory) from optional tip and taxes; computes `truePlatformFeePct = mandatoryFees / itemSubtotal` | `EN-EA-055`, `EN-EA-035` |
| 3 | **Ticketmaster** (EN) | Event seat map, offer drawer, `/checkout` order summary | Face-value ticket price, facility charge, service/processing fee, order processing fee, dynamic/platinum flag (if labeled), taxes, all-in total per ticket & per order | **All-in vs. Face-Value Fee Delta** per ticket and total order (`+$X fee / +Y% over face value`); flags dynamic-pricing tags when shown | `EN-RF-060` |
| 4 | **JD (京东)** (CN) | `item.jd.com/*` SKU pages, `cart.jd.com`, `trade.jd.com` settlement | Displayed SKU title/spec variant, PLUS-exclusive price vs. regular displayed price, strikethrough reference price, visible coupon chips & eligibility conditions, shipping fee, final settlement payable | **PLUS vs. Regular / Guest Baseline Delta** + **Coupon Visibility Audit** flagging locked/threshold coupons or PLUS prices exceeding community/guest baseline | `CN-PL-050`, `CN-PL-051` |
| 5 | **Ctrip / Trip.com (携程)** (CN) | Flight search results & booking summary pages (`flights.ctrip.com`, `*.trip.com/flights/*`) | Flight number(s), origin/dest IATA codes, departure date, cabin class, base ticket fare, airport/fuel tax, pre-checked insurance/VIP bundle add-ons (highlighted), final payable total | **Bundled Add-On Alert** + **Direct-Airline / Umetrip Lookup Prompt** + community baseline fare delta (`OTA ¥820 vs. community baseline ¥600`) | `CN-PL-062` |

- **Edge Cases:**
  - **Airbnb:** When Airbnb's native "Display total before taxes" toggle is active, recognize total-mode DOM labels to avoid double-counting fees; never invent hidden fees not present in the DOM.
  - **Instacart / DoorDash:** Distinguish `mandatory` fees (service, delivery, regulatory/local mandates) from `discretionary` tips and `pass-through` government taxes; do not lump tips into junk-fee percentages.
  - **JD (京东):** Multi-SKU selector switches (`颜色`/`规格`) must invalidate the previous SKU observation immediately and recompute the canonical key; exclude time-limited flash-sale (`秒杀`) unless flagged with `promo_tag: 'flash_sale'` so apples-to-apples parity is preserved.
  - **Ctrip / Trip.com:** Round-trip vs. one-way fares and baggage-tier bundles (`无托运`/`含托运`) must encode distinct route hashes so a cheaper basic-economy fare is never compared unfairly against a flexible fare.
  - **Ticketmaster:** Separate resale tickets (`Verified Resale`) from primary face-value inventory (`primary` vs `resale` bucket flag).
- **Acceptance Criteria:**
  1. All 5 adapters pass recorded sanitized HTML fixture suites covering standard, discount/promo, multi-item/round-trip, and broken-selector states (exact integer minor-unit arithmetic — cents/fen — zero floating-point drift).
  2. When a Ctrip booking page displays pre-checked paid add-ons (insurance, lounge, fast-track), the side panel itemizes their exact `¥` impact separately from base airfare and displays the non-bundled fare subtotal.
  3. On Airbnb search cards containing rendered total + nightly text, total delta displays accurately; cards omitting fee totals display `"Open listing to verify"` instead of a fabricated estimate.

#### `FR-03` — Promo, Cashback, Coupon & Direct-Channel Verification Helper (**P1**)

- **Description:** Surface fine-print friction and cheaper direct alternatives **without** auto-applying coupons, injecting affiliates, or making unauthorized background requests to merchant sites.
- **Behavior:**
  - **DoorDash / Instacart Promo Snapshot (`EN-EA-035`):** When a promo/cashback banner is visible (e.g., `"$10 credit back"`), offer a 1-click **"Save Promo Promise"** local snapshot capturing merchant, displayed promo text, timestamp, cart subtotal, and expiry fine print into local `chrome.storage.local` (expires 30 days) for later proof-card comparison if credit fails to appear.
  - **JD Coupon Eligibility Flag (`CN-PL-051`):** Inventory all visible coupon labels on the SKU page (`满减`, `PLUS券`, `新人券`, `不可领取`/`擦肩而过`) and flag when a logged-in PLUS user sees higher effective unit price than the anonymous/community bucket.
  - **Ctrip Direct-Airline Lookup Prompt (`CN-PL-062`):** Generate a clean **user-initiated** lookup card showing extracted flight number, date, cabin, and route, with safe plain-text copy buttons and **non-affiliate** direct carrier URLs (airline official site or prompt to verify in **Umetrip / 航旅纵横** app). Never opens tabs automatically.
- **Edge Cases:** Expired promos; store-specific promos on DoorDash; airline codeshare flight numbers (`CA1234` vs operating carrier); non-public corporate fares.
- **Acceptance Criteria:**
  1. Clicking **"Check Direct Airline"** opens a clean non-affiliate airline/lookup destination only on explicit user click; zero query parameters contain tracking/affiliate IDs (`utm_*`, `aff_id`, `union_id`, etc.).
  2. Saving a DoorDash promo promise persists locally offline and can be exported into a Proof Card (`FR-06`) alongside the actual charged total.

#### `FR-04` — Local Canonical Key Normalization & Coarse Region Bucketing (**P0**)

- **Description:** Normalize each observed product, room, event, or flight into a deterministic, PII-free parity lookup key **locally inside the extension** before any optional network call.
- **Canonical Key Spec:**
  ```text
  parity_key = sha256_hex(
    "v1|" + merchant + "|" + sku_or_route_hash + "|" + region_bucket + "|" + currency + "|" + variant_flags
  ).slice(0, 32)
  ```
  - `merchant`: enum (`airbnb`, `instacart`, `doordash`, `ticketmaster`, `jd`, `ctrip`).
  - `sku_or_route_hash`: SHA-256 prefix (first 16 hex chars) of normalized immutable identifier:
    - Airbnb: `room_id:checkin_yyyymmdd:checkout_yyyymmdd:guests_bucket` (e.g., `123456:20261224:20261227:2`)
    - Instacart / DoorDash: `retailer_slug:item_name_norm:size_norm` (cart-level fees use `fee_profile:platform:metro_bucket`)
    - Ticketmaster: `event_id:section_norm:primary_or_resale`
    - JD: `jd_sku_id:spec_hash` (strictly numeric SKU from `/\d+\.html`, stripping all query params like `utm_`, `cu`, `refer`)
    - Ctrip: `origin_iata-dest_iata:dep_yyyymmdd:flight_no:cabin_class:trip_type:baggage_flag`
  - `region_bucket`: Coarse user-confirmed or IP-country/metro bucket (e.g., `US-CA-SFO`, `US-NY-NYC`, `CN-SH`, `CN-BJ`, `CN-GD-SZ`) — **never** ZIP+4, street address, exact city-block, or GPS coordinates.
  - `currency`: ISO 4217 uppercase (`USD`, `CNY`, `EUR`, etc.).
  - `variant_flags`: minimal bitmask/string separating incompatible offers (e.g., `flash_sale=0`, `tax_incl=1`, `resale=0`).
- **Edge Cases:** Different check-in dates, guest counts, or baggage tiers produce distinct keys to prevent false-positive discrimination claims. Missing `sku_or_route_hash` suppresses community submission completely (local-only breakdown still works).
- **Acceptance Criteria:**
  1. Unit tests verify identical SKUs visited via different tracking URLs (e.g., `?utm_source=x&ref=y` vs clean URL) produce the exact same `parity_key`.
  2. Changing any compatibility dimension (guest count, cabin class, baggage flag, currency, region bucket) produces a distinct `parity_key`.
  3. Zero raw product URLs, street addresses, or user-identifiable strings are included in the hashed API payload.

#### `FR-05` — Guest vs. Member Parity Engine (Dual-Mode, Opt-In) (**P0**)

- **Description:** Compare the user's current logged-in/member quoted price against either a clean local guest check OR `<24h` anonymized community baseline observations.
- **Mode A — Clean / Incognito Self-Check (100% Local, Zero Backend Required):**
  - User clicks **"Compare as Guest"** in the side panel.
  - The extension creates an **incognito/private window** containing the **stripped canonical URL** (all tracking params removed, no cookies copied) **if and only if** the user has enabled *"Allow in Incognito"* in browser settings (MV3 enforces explicit user opt-in per browser policy).
  - **MV3 Fallback if Incognito Permission Not Granted:** Provide a 1-click **"Copy Clean URL for Private Window"** button + clear 2-line setup instruction — never attempt cookie wiping, session theft, or hidden `fetch()` requests that bypass login/anti-bot checks.
  - Uses explicit user-triggered **Snapshot Slot A (Current/Member)** vs. **Snapshot Slot B (Guest/Clean)** persisted transiently in `chrome.storage.session` (cleared on browser restart; cross-window sync requires Chrome `"spanning"` incognito mode or manual paste-compare fallback on Firefox/`"split"` mode).
- **Mode B — Anonymized Community Parity Buckets (`<24h` TTL, Opt-In):**
  - Disabled until user confirms the concise one-screen **Privacy Opt-In** (explicitly allowing anonymous price-point submission & lookup; users can keep lookup-only or 100% offline local mode at any time).
  - Queries `GET /v1/parity/{parity_key}` returning aggregated stats (median, min, p25, max, sample count `n`, oldest/newest timestamp within last 24h) grouped by `tier_flag` (`guest`, `member_paid`, `new_user`, `direct_official`).
  - **Anti-Poisoning & Confidence Rules:**
    - Single observation (`n = 1`): labeled *"Unconfirmed (1 report)"* — never triggers a high-confidence red alert.
    - `n >= 2` within `<24h`: labeled *"Low confidence"* (`2 <= n < 5`) or *"Verified community baseline"* (`n >= 5`).
    - Delta badge turns **amber** at `>= 5%` gap and **red** at `>= 10%` gap (or `>= ¥20` / `>= $10` absolute on flights/stays), with explicit disclaimer: *"Observed price difference — verify dates/coupons/stock before disputing."*
    - Server-side rate limiting & sanity clamping reject negative prices, `>10×` IQR outliers, or burst flooding from a single IP hash bucket (ephemeral rotating nonce, never stored raw past request window).
- **Acceptance Criteria:**
  1. In **Offline / Opt-Out** mode, zero outbound HTTP requests are fired to the parity backend (`0` bytes egress verified in automated test).
  2. In **Opt-In** mode, submitting an observation transmits **only** the allow-listed JSON schema in Section 7.3 — zero `Cookie`, `Authorization`, `Referer`, full URL, or IP-identifying header persisted in D1.
  3. Observations older than 24 hours (`expires_at <= unixepoch()`) are never returned in API responses and are purged by scheduled Worker Cron.
  4. Missing Incognito permission degrades cleanly to `"Copy Clean URL"` without throwing errors.

#### `FR-06` — 1-Click Redacted Proof Card Generator (**P0**)

- **Description:** Generate a crisp, tamper-evident-style (SHA-256 content digest footer — honest *integrity fingerprint*, not falsely claiming notarized legal proof) side-by-side comparison card in **PNG** (1200×675 or tall mobile 1080×1350) and **Markdown** formats, rendered **100% locally** via HTML5 Canvas (`OffscreenCanvas` / `<canvas>`).
- **Card Contents:**
  - Bilingual header (`en` or `zh-CN` matching active UI toggle; optional dual-language mode).
  - Merchant name, generic item/route label (editable/redactable before export, e.g., `"迈从/ATK 鼠标 (SKU ****1234)"` or `"Flight CA**** SHA→PEK"`).
  - Side-by-side comparison columns: **Baseline / Guest / Direct** vs. **Your Session / Member / Quoted**, with base price, itemized fees, coupon status, and bold **Delta** (`+$267 / +108%`, `+¥53 / +17.7%`, `+¥220 vs. direct`).
  - Evidence source label (`Local Guest Snapshot` vs. `Community Baseline (n=7, <24h)` vs. `Saved Promo Promise`).
  - Capture UTC + local ISO timestamp, extension version, `parity_key` prefix, SHA-256 digest of card payload JSON, and neutral disclaimer (*"Self-captured client-side observation — not legal advice"*).
  - Optional **12315 / Support / Card-Dispute Narrative Block** (copyable Markdown template citing exact numbers and timestamps — zero automated filing).
- **Redaction Controls:** Before download/copy, checkboxes let users mask/truncate SKU ID, exact travel date, store/restaurant name, or city bucket. **Zero** usernames, avatar URLs, email addresses, payment digits, order IDs, or cookies are ever read or embedded.
- **Acceptance Criteria:**
  1. PNG generation finishes in `<400ms` locally with zero network calls and legible CJK + Latin fonts bundled or cleanly system-resolved.
  2. Exported PNG + Markdown metadata contains zero EXIF location data, zero account identifiers, and exact integer-verified arithmetic matching the side panel.
  3. Both `en` and `zh-CN` card templates pass visual/text-overflow checks at `>= 10` character lengths including long Chinese SKU titles.

#### `FR-07` — Bilingual (`en` + `zh-CN`) Zero-Popup UI (**P0**)

- **Description:** Minimal, calm UI adhering strictly to zero-popup principles.
- **Behavior:**
  - **Toolbar Action Badge:** Displays compact delta only on supported surfaces (e.g., `+$42`, `+¥53`, `✓` when parity matches, `!` when adapter degraded, blank on unsupported sites).
  - **Click-to-Open Side Panel:** Clicking toolbar icon opens MV3 Side Panel (`chrome.sidePanel` on Chrome/Edge; `sidebar_action` on Firefox; compact popup fallback if side panel unsupported). Never auto-opens, steals focus, or covers merchant checkout buttons.
  - **Inline Airbnb Card Badge (User-Configurable, Off-by-Default Toggle or Subtle Pill):** Optional tiny read-only pill inside closed Shadow DOM showing extracted all-in total on Airbnb search cards without shifting layout height (`position: absolute` or replacing reserved badge line — CLS `0.00`).
  - **Bilingual i18n:** Full `en` and `zh-CN` localization stored in standard WXT `_locales/en/messages.json` & `_locales/zh_CN/messages.json` (zero hardcoded UI strings). Auto-selects from `navigator.language`, overridable in 1 click inside panel header (`EN | 中文`).
- **Acceptance Criteria:**
  1. Fresh install on any supported site triggers **0** modal popups, **0** toast notifications, and **0** new browser tabs.
  2. Switching `EN ↔ 中文` updates 100% of visible UI labels, tooltips, confidence badges, disclaimers, and proof-card strings instantaneously without page reload.

### 4.2 v0.2 Stretch Requirements (Post-MVP — P2)

| ID | Feature | Priority | Evidence Basis | Summary |
| :--- | :--- | :---: | :--- | :--- |
| `FR-08` | **Promo Fine-Print & Policy Scanner** (Temu + Best Buy) | P2 | `EN-EA-053`, `EN-RF-056`, `EN-EA-064` | Flags gamified "8 free gifts" / discount-wheel conditional fine print on Temu web and summarizes official price-match membership rules (e.g., Amazon match eligibility) on Best Buy product pages. |
| `FR-09` | **iOS Share Sheet & WeChat Mini-Program Companion** | P2 | `CN-PL-056`, `CN-PL-050`, `CN-PL-062` | Covers mobile-app-only flows (Cainiao shipping quotes, mobile Ctrip/Umetrip, JD App) via user-shared screenshots or copied links parsed locally via on-device OCR; zero background app hooking. |
| `FR-10` | **Public Price-Penalty Index & B2B Direct-Fare Audit Export** | P2 | `OPP-13` pivot path | Aggregated weekly brand-level anonymized index (e.g., median OTA markup %, VIP gap rate for buckets with `n >= 30`) + CSV/JSON audit export for authorized corporate travel/procurement booking feeds. |

---

## 5. Non-Functional Requirements

| Category | Requirement | Target / Hard Budget | Verification Method |
| :--- | :--- | :--- | :--- |
| **Performance** | Local DOM parse & fee calculation per page/card update | **`<50ms` p95** per page scan (`<5ms` per Airbnb card) | Automated Playwright trace on 50-card fixture |
| **Layout Stability** | Impact on merchant page Cumulative Layout Shift (CLS) | **`0.00` CLS** (zero element insertion affecting document flow) | Lighthouse / PerformanceObserver CLS check across all 5 surfaces |
| **Extension Footprint** | Built ZIP size & background worker idle memory | **`<2.5 MB` uncompressed** total JS/CSS/fonts; **`<25 MB` RAM** idle (`0%` CPU when no supported tab active) | Build size gate + Chrome Task Manager benchmark |
| **Backend Latency** | Cloudflare Worker parity API response | **`<100ms` p95** edge read; `<150ms` p95 write | Synthetic load test from US + APAC PoPs |
| **Strict Privacy (Zero PII)** | Data sent off-device | **Zero** cookies, auth tokens, account IDs, emails, phone numbers, exact URLs, order IDs, payment info, or persistent IPs | Automated HTTP proxy payload audit against JSON allow-list schema |
| **Offline Resilience** | Functionality when Worker API unreachable / user opts out | `100%` of `FR-01`..`FR-03`, `FR-04`, `FR-06` (local snapshot cards), `FR-07` work fully offline | E2E test with network blocked to API domain |
| **Compliance & ToS** | Anti-bot / access-control posture | **Zero** headless scraping, **zero** CAPTCHA bypass, **zero** login-wall bypass, **zero** credential reuse, **zero** affiliate hijacking | Codebase & architecture review gate + static grep ban list |
| **Adapter Fault Isolation** | Checkout safety & breakage containment | Per-adapter `try/catch` + circuit breaker (3 consecutive parse failures → `DEGRADED`); remote emergency kill-switch flag per merchant | Fault-injection fixture test |
| **Cross-Browser** | Manifest V3 compatibility | Chrome 120+, Edge 120+, Firefox 128+ (Gecko MV3) | Automated CI build & smoke test per target |
| **Accessibility** | Side panel & proof card readability | WCAG AA contrast (`>= 4.5:1`), full keyboard navigation, `aria-label` on badge/controls | axe-core audit on side panel |

---

## 6. Out of Scope & Banned Anti-Patterns

To protect user trust, legal compliance, and MVP delivery focus, the following are **explicitly out of scope and banned**:

1. **NO Server-Side Scraping or Anti-Bot Bypass:** Never run Playwright/Puppeteer/Scrapy fleets, residential proxies, TLS-fingerprint spoofers, CAPTCHA solvers, or automated merchant API replay against **JD**, **Taobao**, **Amazon**, **Best Buy**, **Airbnb**, **Ticketmaster**, **DoorDash**, **Instacart**, **Ctrip**, or any gated review site logged in Report Section 6.
2. **NO Honey-Style Auto-Popups or Interruptions:** Never auto-open modals, floating corner banners, pulsing icons, checkout takeover sheets, or sound alerts.
3. **NO Affiliate Kickbacks, Cookie Stuffing, or Link Hijacking:** Never append affiliate tags (`tag=`, `aff_id=`, `union_id=`, `utm_source=`), redirect clicks through commission networks, or overwrite another creator's attribution. (Core conflict-of-interest rule.)
4. **NO Automated Coupon Injection / Bruteforcing:** Never run hidden loops testing promo codes on merchant checkout forms (triggers fraud locks, violates ToS, breaks carts).
5. **NO Automated Chargeback / Regulatory Filing:** Proof cards assist user-led disputes (`12315`, FTC, card issuers, support chat); the extension never submits claims on the user's behalf or provides legal representation (UPL boundary).
6. **NO Mobile App or WeChat Mini-Program in v0.1:** Deferred to v0.2 (`FR-09`).
7. **NO Persistent Price-History Warehouse or User Accounts:** No long-term per-user browsing history, no mandatory login, and no raw observation rows retained past **24 hours**.
8. **NO Hidden Data Monetization or Merchant Pay-to-Hide:** Never sell raw telemetry to advertisers, data brokers, or merchants; never accept payment to suppress verified fee/price-gap warnings.

---

## 7. System Architecture & Tech Stack

### 7.1 High-Level Architecture Diagram

```mermaid
flowchart LR
  subgraph Browser["User Browser (Chrome / Edge / Firefox - MV3)"]
    DOM["Merchant Tab DOM (Read-Only)"]
    CS["Content Script + SurfaceAdapter (FR-01 to FR-03)"]
    SW["MV3 Background Service Worker"]
    NORM["Local Canonicalizer + SHA-256 Hasher (FR-04)"]
    STORE["chrome.storage.local (Settings, Promo Snapshots) / session (Slot A/B)"]
    PANEL["Click-to-Open Side Panel UI (EN / zh-CN, FR-07)"]
    CARD["Local Canvas Proof Card Generator (PNG / MD, FR-06)"]
    INC["Optional User-Initiated Incognito Window (Clean URL)"]

    DOM -->|"MutationObserver (Read-Only)"| CS
    CS -->|"Typed PriceObservation"| SW
    SW --> NORM
    SW --> STORE
    SW -->|"Badge Delta + State"| PANEL
    PANEL -->|"Manual Trigger"| CARD
    PANEL -->|"User Click: Compare as Guest"| INC
    INC -->|"Snapshot Slot B"| SW
  end

  subgraph Edge["Cloudflare Edge (Opt-In Parity Backend)"]
    W["Cloudflare Worker API (Strict Allow-List Validator)"]
    RL["Ephemeral Rate Limiter + Outlier Clamping"]
    D1["Cloudflare D1 SQLite (24h TTL Aggregated Buckets)"]
    CRON["Hourly Cron Trigger (Purge Expired Rows)"]
    CFG["Static Signed Selector Manifest (JSON + Ed25519)"]

    W --> RL
    RL --> D1
    CRON -->|"DELETE WHERE expires_at <= now"| D1
  end

  NORM -->|"Opt-In HTTPS POST /v1/observations (PII-Free)"| W
  NORM -->|"Opt-In HTTPS GET /v1/parity/{key}"| W
  SW -.->|"Daily Read-Only GET (No Telemetry)"| CFG
```

### 7.2 Tech Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Extension Framework** | **WXT** (`v0.20+`) + **TypeScript 5 (strict)** | Single codebase emitting compliant Manifest V3 bundles for Chrome, Edge, and Firefox with built-in `_locales` i18n and side-panel helpers. |
| **Side Panel UI** | **Preact** (or lightweight Svelte) + scoped CSS | Tiny runtime (`<10 KB` gzipped), instant open (`<100ms`), zero heavy React/Electron bloat. |
| **Proof Card Renderer** | Native HTML5 `Canvas 2D` / `OffscreenCanvas` | Zero external image-rendering server, 100% local PNG output, instant redaction toggles. |
| **Schema Validation** | `zod` (or hand-written compact guard) | Shared strict allow-list schemas between extension egress and Worker ingress. |
| **Parity API** | **Cloudflare Workers** (TypeScript) | Sub-100ms edge latency across US & CN/APAC egress, free/ultra-low-cost tier, zero server ops, native Cron Triggers. |
| **Storage (Backend)** | **Cloudflare D1 (SQLite)** | Serverless SQLite holding **only** ephemeral `<24h` anonymous price points & bucket aggregates. Zero PII tables exist. |
| **CI & Testing** | **Vitest** + **Playwright** + **Wrangler/Miniflare** | Recorded HTML fixture tests, Worker API integration tests, and network-payload zero-PII assertions. |

### 7.3 Cloudflare D1 Schema (24-Hour TTL, Zero PII)

```sql
-- Raw anonymous observations (STRICT 24h TTL; purged hourly by Cron + filtered on read)
CREATE TABLE IF NOT EXISTS price_observations (
  id                  TEXT PRIMARY KEY,        -- random UUIDv4 (no user/device link)
  parity_key          TEXT NOT NULL,           -- 32-char SHA-256 prefix (see FR-04)
  merchant            TEXT NOT NULL CHECK (merchant IN ('airbnb','instacart','doordash','ticketmaster','jd','ctrip')),
  region_bucket       TEXT NOT NULL,           -- coarse e.g. 'US-CA-SFO', 'CN-SH'
  currency            TEXT NOT NULL,           -- ISO-4217 e.g. 'USD', 'CNY'
  tier_flag           TEXT NOT NULL CHECK (tier_flag IN ('guest','member_paid','new_user','direct_official')),
  promo_flag          TEXT NOT NULL DEFAULT 'none' CHECK (promo_flag IN ('none','flash_sale','resale','bundled_addon','coupon_applied')),
  base_price_minor    INTEGER NOT NULL CHECK (base_price_minor > 0),
  mandatory_fees_minor INTEGER NOT NULL DEFAULT 0 CHECK (mandatory_fees_minor >= 0),
  tax_minor           INTEGER NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  discount_minor      INTEGER NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  all_in_price_minor  INTEGER NOT NULL CHECK (all_in_price_minor > 0),
  adapter_version     TEXT NOT NULL,
  observed_at         INTEGER NOT NULL,        -- unix seconds (rounded to 5-min bucket to resist timing correlation)
  expires_at          INTEGER NOT NULL         -- observed_at + 86400
);

CREATE INDEX IF NOT EXISTS idx_obs_lookup
  ON price_observations (parity_key, tier_flag, expires_at);

CREATE INDEX IF NOT EXISTS idx_obs_expiry
  ON price_observations (expires_at);

-- Optional pre-computed rolling stats (refreshed on write or lazily; zero user linkage)
CREATE TABLE IF NOT EXISTS parity_bucket_cache (
  parity_key          TEXT NOT NULL,
  tier_flag           TEXT NOT NULL,
  sample_count        INTEGER NOT NULL,
  min_all_in_minor    INTEGER NOT NULL,
  p25_all_in_minor    INTEGER NOT NULL,
  median_all_in_minor INTEGER NOT NULL,
  max_all_in_minor    INTEGER NOT NULL,
  median_fees_minor   INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL,
  expires_at          INTEGER NOT NULL,
  PRIMARY KEY (parity_key, tier_flag)
);

-- NOTE: Deliberately NO tables for users, emails, IP logs, cookies, order IDs, URLs, or >24h history.
```

### 7.4 Parity Bucket HTTP API Contract

| Endpoint | Method | Request / Query | Response (`200 OK` / Error) | Privacy & Abuse Controls |
| :--- | :---: | :--- | :--- | :--- |
| `/v1/parity/:parity_key` | `GET` | Path param `^[a-f0-9]{32}$`; optional `?currency=USD` | `{ parity_key, currency, ttl_remaining_sec, tiers: { guest?: BucketStats, member_paid?: BucketStats, new_user?: BucketStats, direct_official?: BucketStats }, max_delta_pct, confidence: "NONE"\|"UNCONFIRMED"\|"LOW"\|"VERIFIED" }` | Filters `expires_at > unixepoch()`; ignores all cookies/Referer; `Cache-Control: public, max-age=60`; rate limit 60 req/min per ephemeral edge token |
| `/v1/observations` | `POST` | Strict allow-list JSON: `{ parity_key, merchant, region_bucket, currency, tier_flag, promo_flag, base_price_minor, mandatory_fees_minor, tax_minor, discount_minor, all_in_price_minor, adapter_version }` — **unknown fields rejected with `400 Bad Request`** | `202 Accepted` `{ accepted: true, bucket_sample_count }` or `422` (outlier/math mismatch) / `429` (rate limit) | Validates `all_in_price_minor > 0`, `all_in_price_minor == base_price_minor + mandatory_fees_minor + tax_minor - discount_minor` (±1 minor unit rounding tolerance), integer bounds, valid enum values; rounds `observed_at` to 300s boundary; rejects `>10×` median deviation when `n >= 5`; strips `CF-Connecting-IP`, `Cookie`, `User-Agent` before D1 insert; max 20 writes/hour per ephemeral rate-limit key |
| `/v1/selectors/manifest.json` | `GET` | Static CDN asset | `{ schema_version, issued_at, merchants: { [id]: { enabled, selectors, version } }, signature_ed25519 }` | Read-only signed JSON (remote kill-switch + selector updates; zero executable code) |
| `/v1/health` | `GET` | None | `{ status: "ok", d1_ok: true }` | Zero sensitive telemetry |

### 7.5 Per-Site Adapter Interface Contract (`SurfaceAdapter`)

```ts
export type MerchantId = 'airbnb' | 'instacart' | 'doordash' | 'ticketmaster' | 'jd' | 'ctrip';
export type AdapterStatus = 'OK' | 'PARTIAL' | 'DEGRADED' | 'DISABLED';
export type TierFlag = 'guest' | 'member_paid' | 'new_user' | 'direct_official';
export type PromoFlag = 'none' | 'flash_sale' | 'resale' | 'bundled_addon' | 'coupon_applied';

export interface MoneyMinor {
  currency: string;           // ISO-4217 uppercase
  amountMinor: number;        // exact integer cents / fen
}

export interface FeeLineItem {
  code: 'cleaning' | 'service' | 'delivery' | 'regulatory' | 'facility' | 'order_processing' | 'addon_bundle' | 'tax' | 'tip' | 'discount' | 'other';
  labelKey: string;           // i18n message key
  amountMinor: number;        // negative for discounts
  mandatory: boolean;         // false for optional tip / unbundled add-ons
}

export interface PriceObservation {
  merchant: MerchantId;
  adapterVersion: string;
  status: AdapterStatus;
  pageKind: 'search_card' | 'listing' | 'cart' | 'checkout';
  displayLabel: string;       // local-only editable label for Proof Card (never sent to backend)
  skuOrRouteRaw: string;      // local-only input to SHA-256 canonicalizer (never sent to backend)
  regionHint?: string;        // coarse metro/province bucket only
  tierFlag: TierFlag;
  promoFlag: PromoFlag;
  basePrice: MoneyMinor;
  allInPrice: MoneyMinor;
  fees: FeeLineItem[];
  promoPromises: Array<{ text: string; capturedAtIso: string }>;
  directLookupPrompt?: { carrierCode?: string; flightNo?: string; depDate?: string; route?: string; officialUrl?: string };
  selectorErrors: string[];   // IDs of selectors that failed to match (for local degraded UI)
}

export interface SurfaceAdapter {
  readonly id: MerchantId;
  readonly version: string;
  readonly urlPatterns: readonly RegExp[];
  matches(url: URL): boolean;
  parse(root: Document | Element, url: URL, selectors: Record<string, string>): PriceObservation[];
  buildCleanCanonicalUrl(url: URL): string | null; // strips tracking/session query params
}
```

---

## 8. Milestones & Delivery Plan

| Phase | Timeline | Scope & Deliverables | Concrete Exit Gate |
| :--- | :--- | :--- | :--- |
| **M1: Core + First 2 Surfaces (MVP Wedge)** | Week 1–2 | WXT MV3 scaffold, `SurfaceAdapter` framework, local canonicalizer (`FR-04`), Proof Card PNG/Markdown generator (`FR-06`), bilingual side panel shell (`FR-07`), Cloudflare Worker + D1 schema + `/v1/parity` API, first 2 adapters (**Airbnb** + **JD**). | All unit tests green; zero-PII egress test passes; local PNG proof card renders EN + `zh-CN` in `<400ms`; both adapters pass recorded HTML fixture suite; `0` auto-popups. |
| **M2: Full 5-Surface Beta** | Week 3–4 | Add remaining 3 adapters (**Instacart/DoorDash**, **Ticketmaster**, **Ctrip/Trip.com**), DoorDash promo-promise snapshot (`FR-03`), Ctrip direct-airline/Umetrip lookup prompt, Incognito compare helper + fallback (`FR-05`), signed remote selector manifest & kill-switch, Chrome Web Store + Edge + Firefox AMO unlisted/beta submission. | All 5 adapters pass fixture regression suite + degraded-selector fault tests; `<50ms` p95 DOM parse & `0.00` CLS verified; privacy audit report attached; 50–100 bilingual beta testers onboarded. |
| **M3: Public Launch & 60-Day Validation** | Week 5–12 | Public store listing (EN + CN community seed via HN, V2EX, Xiaohongshu/social proof-card shares — zero spam), `$2/mo` optional Supporter checkout (Stripe/BuyMeACoffee, zero ads), public status page for adapter health. | Evaluate 60-day metrics & kill criteria (Section 10). |
| **M4: v0.2 Stretch** | Post-Day 60 (if validated) | `FR-08` (Temu promo fine-print + Best Buy price-match card), `FR-09` (**iOS Share Sheet** + **WeChat Mini-Program** OCR/URL companion for Cainiao/mobile apps), `FR-10` (Public Price-Penalty Index or B2B Corporate Travel Direct-Fare Audit SaaS pivot). | Determined by Day-60 validation gate decision. |

---

## 9. Verification & Testing Strategy

| Test Layer | Scope | Concrete Test Cases & Pass Threshold |
| :--- | :--- | :--- |
| **1. HTML Fixture Regression Tests (All 5 Surfaces)** | `Vitest` + `happy-dom`/`jsdom` against sanitized, static, PII-scrubbed HTML snapshots captured manually from real sessions (stored outside runtime bundle) | `>= 3` fixtures per surface (standard, promo/bundle/multi-tier, A/B-altered or empty/missing-fee) across Airbnb, Instacart/DoorDash, Ticketmaster, JD, and Ctrip (`>= 15` total fixtures). Assert exact integer minor-unit sums, fee classifications (`mandatory` vs `tip` vs `tax`), `parity_key` determinism across tracking-param variants, and `DEGRADED` status on broken selectors with `0` thrown exceptions. |
| **2. Privacy & Network-Payload Zero-PII Audit** | Automated Playwright test intercepting all outbound requests via request listener + Worker integration test (`Miniflare` / `vitest-pool-workers`) | (a) Opt-out mode emits **`0` requests** to backend; (b) Opt-in `POST /v1/observations` body matches strict allow-list JSON schema (`0` extra keys, `0` URLs/cookies/auth tokens/emails/order IDs/full dates-of-birth); (c) Sending any disallowed field (`cookie`, `email`, `user_id`, `raw_url`) returns `400 Bad Request`; (d) Cron purge deletes rows where `expires_at <= now` and reads exclude expired rows even prior to Cron run. |
| **3. Bilingual i18n Completeness Check** | Static script diffing `_locales/en/messages.json` vs `_locales/zh_CN/messages.json` + Playwright visual snapshots | `100%` key parity (zero missing/empty translations), zero hardcoded UI text outside locale files, verified CJK + Latin glyph rendering without clipping on Side Panel (`360px` width) and Proof Card PNG (`1200×675` & `1080×1350`). |
| **4. Performance, CLS & Checkout-Safety E2E** | Playwright against mocked local merchant fixtures + Chrome DevTools trace | DOM parse `<50ms` p95 on 50-card Airbnb fixture; `0.00` CLS before/after script injection; simulated click-through of checkout button succeeds cleanly with `0` console errors; extension uncompressed bundle `<2.5 MB`. |
| **5. Proof-Card Redaction & Integrity Test** | Unit + visual diff tests | Toggle every redaction checkbox (SKU, route/date, store, region) and verify sensitive substrings are absent from both Markdown output and rendered canvas text layer; verify SHA-256 footer digest matches serialized redacted payload deterministically. |
| **6. Anti-Pattern Static Compliance Check** | CI grep / AST check | Zero matches for `eval(`, `new Function`, `<all_urls>`, `aff_id`, `utm_source`, `union_id`, `puppeteer`, `playwright` in extension `src/` or Worker `src/`. |

---

## 10. Validation, Monetization, Risks & Kill Criteria

### 10.1 Monetization & Distribution (Conflict-Free Model)

- **Free Core Forever (v0.1+):** All 5+ adapters, drip-fee X-Ray, guest-vs-member parity checks, and redacted PNG/Markdown Proof Cards stay **100% free with zero ads and zero affiliate kickbacks**. Trust *is* the distribution moat.
- **Viral Content-Led Acquisition:** Clean side-by-side EN/CN proof cards (e.g., `$248 → $515` Airbnb drip fee, `¥352 vs ¥299` JD PLUS delta, `¥820 vs ¥600` Ctrip vs. direct airline) give consumers a credible artifact to share on Reddit, HN, V2EX, X, and consumer-protection channels (`12315` / support chats).
- **Optional Supporter Tier (`$2/mo` or `¥15/mo`):** Funds Cloudflare hosting and adapter maintenance without holding core accuracy hostage. Perks: optional dark/compact proof-card themes, local encrypted archive export, early beta adapter voting, and priority layout-fix notifications.
- **B2B Pivot / Expansion Path:** **Corporate Travel & Procurement Direct-Fare Audit SaaS** (`$99–$499/mo` per company) — ingests *authorized* corporate booking feeds / receipts to compare OTA-booked airfare & hotels against airline direct/NDC feeds, turning crowdsourced benchmarks into hard-dollar B2B ROI.

### 10.2 60-Day Validation Metrics

| Metric | Target (Day 60) | Measurement Source (Privacy-Preserving) |
| :--- | :---: | :--- |
| Total installs (Chrome + Edge + Firefox) | **`>= 10,000`** (aligned with `OPP-13` report) | Store developer dashboards (zero extension analytics SDK) |
| Weekly Active Users (WAU) / 30-day retention | **`>= 30%`** D30 retention | Aggregate store active-user stats + anonymous opted-in counter |
| Community parity coverage on top-500 searched SKUs/routes (`n >= 2` within 24h) | **`>= 50%`** | D1 aggregate query (bucket count only) |
| Proof cards exported locally (user self-reported / opt-in click counter) | **`>= 2,000`** exports | Optional privacy-preserving aggregate event counter |
| Supporter tier conversion | **`>= 1.0%`** of active users (`>= 30–100` supporters) | Payment processor count |
| Mean adapter uptime (`status == 'OK'`) across 5 surfaces | **`>= 95%`** | Weekly canary fixture health checks + degraded-rate reports |

### 10.3 Key Risks & Mitigations

| Risk | Severity | Likelihood | Mitigation |
| :--- | :---: | :---: | :--- |
| **Cold-start parity gap** (too few `<24h` observations on long-tail JD SKUs / Ctrip routes) | High | High | Lead with **deterministic single-user value** that needs zero crowd data: Airbnb all-in badge, Instacart/DoorDash fee stack, Ticketmaster face-value delta, JD coupon audit, Ctrip add-on alert + direct-airline link + local Guest Incognito compare (`FR-05` Mode A). |
| **Merchant DOM churn breaks selectors frequently** | High | High | Isolated `SurfaceAdapter` pattern + signed remote JSON selector updates (no full store review wait) + honest `DEGRADED` fallback + automated canary fixture checks. |
| **False-positive "杀熟" accusations** (coupons, dynamic inventory, dates/baggage mismatch causing defamation/trust risk) | High | Medium | Strict canonical key dimensions (dates, guest count, baggage, resale, flash-sale flags), mandatory `n >= 2` / `n >= 5` confidence labels, and neutral wording (*"Observed price difference — verify terms before disputing"*). |
| **Data poisoning / coordinated fake price reports** | Medium | Medium | Strict integer & `>10×` median outlier rejection, ephemeral per-origin rate limiting, and median/p25 reporting (resistant to single extreme spikes). |
| **Browser Store rejection** (Chrome Web Store / AMO policy on privacy or merchant interference) | Medium | Low | Strict per-site `host_permissions` (never `<all_urls>`), explicit zero-PII disclosures, zero remote executable code, zero checkout DOM modification, and opt-in community sharing. |
| **Low consumer WTP on free utility** | Medium | Medium | Keep Cloudflare Workers + D1 cost near-zero (`<$25/mo` at 10k users); preserve B2B Corporate Travel Direct-Fare Audit SaaS as primary revenue upside. |

### 10.4 Explicit Kill & Pivot Criteria (Aligned with `OPP-13`)

1. **Primary Kill / Pivot Criterion (60-Day Gate):** If crowdsourced parity coverage (`n >= 2` within `<24h`) falls **below `50%`** of the top-500 searched SKUs/routes after 60 days post-beta launch, **freeze consumer crowd-parity expansion** and pivot to **B2B Corporate Travel & Procurement Direct-Fare Audit SaaS** where booking feeds and direct-carrier comparisons are contractually authorized.
2. **Adapter Viability Criterion:** If `>= 2` of the 5 MVP merchants obfuscate DOM price nodes (e.g., Canvas-rendered prices or randomized shadow DOM) making reliable read-only parsing cost-prohibitive (`>4` manual fixes/month per adapter), replace those surfaces with user-shared receipt/screenshot parsing (`FR-09`) rather than attempting anti-obfuscation circumvention.
3. **Compliance Hard Stop:** If any proposed feature requires bypassing a CAPTCHA, login wall, anti-bot challenge, or browser security boundary, **reject the feature immediately** — zero exceptions.
