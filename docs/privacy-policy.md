# Privacy Policy — Price Truth Checker (`v1.0.0`)

**Effective Date:** 2026-12-22  
**Project:** `https://github.com/qjx12388/price-truth-checker`  
**Contact / Gecko ID:** `price-truth-checker@qjx12388.github.io`

---

## English

### 1. Summary

Price Truth Checker is built **local-first** and **privacy-preserving**:
- **Zero personally identifiable information (PII)** is collected, stored, or sold.
- **Zero outbound price-parity network bytes** are transmitted when Community Baseline mode is off (the default).
- **Zero server-side scraping, zero affiliate tags, zero remote executable code, zero tracking cookies, zero analytics SDKs.**

### 2. Local Processing (Always On-Device)

The browser extension reads visible price, fee, tax, discount, and policy DOM text strictly on the 15 explicitly listed merchant URL patterns (`airbnb.com`, `airbnb.cn`, `instacart.com`, `doordash.com`, `ticketmaster.com`, `item/cart/trade.jd.com`, `flights.ctrip.com`, `*.trip.com/flights/*`, `temu.com`, `bestbuy.com`). It never mutates merchant checkout controls and never requests `<all_urls>`.

Local-only data kept in your browser storage:
- `ptc_parity_settings_v1`: your opt-in toggles, region bucket, and API base URL.
- `ptc_verified_manifest_v1` / `ptc_manifest_last_check_ms_v1`: Ed25519-verified read-only CSS selector manifest cache.
- Temporary Slot A/B price snapshots (session storage, cleared when the browser closes).
- Saved Promo Promises (local storage, auto-expiring after 30 days).

### 3. Optional Anonymous Community Baseline (Opt-In Only)

If and only if you explicitly enable **Community lookup** (and separately **Also contribute anonymous price points**):
- Requests use `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`.
- Uploaded payloads are strictly restricted to a 12-field allow-list: `parity_key` (32-char SHA-256 prefix), `merchant`, `region_bucket` (coarse e.g. `US-CA-SFO` / `CN-SH`), `currency`, `tier_flag`, `promo_flag`, `base_price_minor`, `mandatory_fees_minor`, `tax_minor`, `discount_minor`, `all_in_price_minor`, and `adapter_version`.
- Unknown fields (cookies, emails, user IDs, order IDs, raw URLs) are rejected with HTTP `400`.
- Timestamps are rounded to 5-minute (`300s`) buckets and **permanently purged after 24 hours** via both read-time filtering and hourly cron cleanup.
- Raw IP addresses, `User-Agent`, `Referer`, and request bodies are **never persisted or logged**. Rate limiting uses ephemeral rotating SHA-256 keys.
- Public brand summaries (`GET /v1/index/summary`) enforce a strict `k >= 30` minimum sample threshold. Weekly CSV exports (`?format=csv`, `/v1/index/weekly.csv`) and `index-web/` further apply anti-differencing tiers (`30-99`, `100-499`, `500+`) and `0.1%` rounding.
- Optional **adapter health status** (`shareAdapterHealth: false` default) sends strictly 4 allow-listed fields (`merchant`, `adapter_version`, `status`, `error_code`), deduplicated 6h client-side, and purged after 30 days.
- Optional **offline Supporter token** (`PTS1...`) contains only `{ tier: 'supporter', exp_yyyymm }` — zero emails, zero payment SDKs, zero account calls, verified locally via Ed25519. Local encrypted archives use AES-GCM-256 + PBKDF2-SHA256 in your browser only.

### 4. Signed Selector Manifest Sync

Once every 24 hours (and on install/startup), the extension may fetch `/v1/selectors/manifest.json` using `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`. The manifest contains **only read-only CSS selector strings and boolean kill-switches** verified via Web Crypto Ed25519 against a pinned 2-key rotation ring with monotonic `issued_at` downgrade protection. No executable JavaScript is ever downloaded or executed.

### 5. Offline Companion PWA & Public Index Dashboard

The hosted `companion/` PWA serves a strict same-origin `Content-Security-Policy` containing `connect-src 'self'; worker-src 'self'` (zero external origins, zero image uploads for optional local OCR). All quote parsing, fee math, and PNG/Markdown Proof Card rendering happen 100% offline on your device. `index-web/` uses zero third-party CDNs or fonts and displays only `k >= 30` aggregate tiers.

### 6. Data Rights & Retention

Because we collect no accounts, emails, or persistent identifiers, there is no personal profile to delete. Disable opt-in toggles or uninstall the extension at any time to clear all local storage immediately; any previously contributed anonymous price tuple expires automatically within 24 hours.

---

## 中文隐私政策

### 1. 核心承诺

Price Truth Checker（价格真相核查）坚持**本地优先、隐私保护**：
- **零个人身份信息（PII）**收集、存储或出售。
- 默认关闭社区基线时，**外发比价流量严格为 `0` 字节**。
- **零服务端爬虫、零返利标签、零远程可执行代码、零追踪 Cookie、零第三方统计 SDK。**

### 2. 本地解析（仅在设备端运行）

浏览器扩展仅在 15 条显式授权的商户 URL 规则内以只读方式读取可见价格、费用、税费、优惠与规则文案，绝不申请 `<all_urls>`，绝不修改结账按钮。所有 Slot A/B 对比快照保存在会话存储中，促销承诺仅保留 30 天（本地）。

### 3. 可选匿名社区基线（默认关闭）

仅当用户主动开启**社区基线查询**（及单独开启**匿名贡献价格点**）后：
- 所有请求携带 `credentials: 'omit'` 与 `referrerPolicy: 'no-referrer'`。
- 上报字段严格限定为 12 个白名单字段（SHA-256 `parity_key` 前缀、商户、粗粒度地区桶、币种、层级与促销枚举、整数最小货币单位金额及适配器版本）。
- 任何多余字段（Cookie、邮箱、订单号、原始 URL）会被 Worker 直接以 `400` 拒绝。
- 时间戳按 300 秒取整，**24 小时后自动失效并由每小时定时任务彻底清理**。
- 公开指数接口强制执行 **`k >= 30`** 最小样本量门槛；每周 CSV 快照（`?format=csv`、`/v1/index/weekly.csv`）及 `index-web/` 仅展示防差分分档（`30-99`、`100-499`、`500+`）与 `0.1%` 精度数值。
- 可选**适配器健康状态**（默认关闭）仅发送 4 个白名单字段（`merchant`、`adapter_version`、`status`、`error_code`），6 小时去重、30 天自动清理。
- 可选**离线支持者令牌**（`PTS1...`）仅含 `{ tier: 'supporter', exp_yyyymm }`，零邮箱、零支付 SDK、零网络请求；本地加密归档使用浏览器 Web Crypto AES-GCM-256 + PBKDF2-SHA256。

### 4. 离线 Companion PWA 与公开指数页

Companion PWA 通过 HTTP 响应头强制启用 `connect-src 'self'; worker-src 'self'` CSP（零外部域名、零截图上传），所有报价解析与 PNG/Markdown 证据卡导出均 100% 离线完成。`index-web/` 零第三方 CDN/字体，仅展示 `k >= 30` 聚合分档。

### 5. 签名选择器清单同步

扩展最多每 24 小时无凭证拉取一次只读 `/v1/selectors/manifest.json`（仅含 CSS 选择器字符串与熔断开关），通过 Web Crypto Ed25519 双公钥轮换环校验签名并拒绝 `issued_at` 回滚，永不下载或执行远程脚本。
