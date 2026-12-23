# `price-truth-checker` (v1.1.1)

> **语言：** [English](./README.md) · **简体中文** · [日本語](./README.ja.md) · [한국어](./README.ko.md) · [Español](./README.es.md)

一款双语（**English + `zh-CN`**）、隐私优先的价格透明度工具套件，包含 Chrome / Edge / Firefox / Safari MV3 浏览器扩展、离线移动端报价与端侧 OCR 伴侣 PWA、防差分攻击公开价格差异指数（`index-web/`）、适配器健康状态页、B2B 差旅账单审计器以及 Cloudflare Worker 匿名校验 API。在本地揭示 **结账隐藏附加费**、**条件促销细则** 与 **会员/访客价差（大数据杀熟）**——零自动弹窗、零返佣劫持、零服务端爬虫。

## 项目目的

电商、外卖、票务和在线旅游平台常通过结账加价费、默认勾选附加包、条件限制优惠券及会员/访客差异化定价隐藏真实总价。**`price-truth-checker`** 在用户浏览器或完全离线的 PWA 内完成实付拆解，生成中立且可脱敏分享的证据卡片（Proof Card），并仅在用户主动开启时汇总 `k >= 30` 的匿名统计，绝不申请 `<all_urls>` 权限，也不依赖任何返佣或服务端抓取。

## 使用场景

1. **揭示结账隐藏费用：** 在 8 个已校准平台（`airbnb`、`instacart`、`doordash`、`ticketmaster`、`jd`、`ctrip`、`temu`、`bestbuy`）上拆解基础价、必选服务/清洁/监管费、税费与可选小费/附加保险。
2. **对比会员与访客价差及促销细则：** 使用本地双槽对比，识别条件满减与限时抢购限制，并导出脱敏 Proof Card（`1200×675` 横版或 `1080×1350` 竖版）。
3. **离线核验手机端报价与截图：** 在 [`companion/`](./companion/) 中粘贴手机报价或点击启用端侧 OCR（`connect-src 'self'`，图片零上传），也可配合 Apple 实况文本快捷指令（[`companion/shortcut/`](./companion/shortcut/)）使用。
4. **浏览公开 `k >= 30` 品牌级统计指数：** 通过 [`index-web/`](./index-web/) 发布防差分攻击的周度匿名快照与 CSV（仅展示 `30-99`、`100-499`、`500+` 分档，不足 30 条完全隐藏），并在 [`status/`](./status/) 展示适配器健康度。
5. **零 PII 审计企业差旅导出账单：** 使用 `npm run b2b-audit` 规范化 SAP Concur、Navan 或通用 CSV/JSON 报表，在计算溢价差异前自动剔除姓名、邮箱、电话、护照与卡号后四位。

## 截图

| 公开价格差异指数（`index-web/`，`k >= 30` 防差分分档） | 离线伴侣 PWA（`companion/`，携程报价 vs. 官方直连对比） |
| :---: | :---: |
| ![公开价格差异指数截图](docs/screenshots/index-web.png) | ![离线伴侣 PWA 价格拆解截图](docs/screenshots/companion-pwa.png) |

| 适配器健康状态页（`status/`，8 个已校准平台 + 离线 PWA） |
| :---: |
| ![适配器健康状态页截图](docs/screenshots/status-page.png) |

## 使用示例

### 1. 运行完整 `v1.1.1` 发布校验
```bash
npm install
npm run release:check    # 类型检查、构建、90 项 Vitest、SW 启动检查、PII 扫描、体积/CSP/权限与 Ed25519 演练
```

### 2. 构建并本地加载浏览器扩展
```bash
npm run build:chrome         # 在 chrome://extensions 加载 extension/.output/chrome-mv3/
npm run build:firefox        # 在 about:debugging 加载 extension/.output/firefox-mv3/manifest.json
npm run build:safari         # 输出 Safari MV3 弹窗版至 extension/.output/safari-mv3/
npm run build:safari:xcode   # 在 safari/ 生成 macOS + iOS/iPadOS 通用 Xcode 容器工程
```

> **Safari 说明：** 本地调试可通过 Xcode 与 **Safari → 设置 → 开发者 → 允许未签名的扩展** 免费运行；公开发布（Mac/iOS App Store 或 Developer ID 公证）需使用 Apple Developer 账号进行签名。

## 预编译多平台发布（`v1.1.1`）

前往 [GitHub Releases](https://github.com/qjx12388/price-truth-checker/releases) 下载 `SHA256SUMS.txt` 与全部平台包：Chrome/Edge/Firefox/Safari MV3 扩展压缩包、`PriceTruthChecker-Safari-1.1.1-macos-universal.dmg`（`arm64` + `x86_64`）、iOS/macOS Xcode 工程包、Companion PWA、Index Web、Status Page、B2B CLI 与 Worker 包。

### 3. 本地预览伴侣 PWA、公开指数与状态页
```bash
npm run build:companion
python3 -m http.server 8080 -d companion/dist    # http://127.0.0.1:8080/
python3 -m http.server 8081 -d status            # http://127.0.0.1:8081/
python3 -m http.server 8082 -d index-web         # http://127.0.0.1:8082/
```

### 4. 企业账单审计、样本脱敏扫描与离线支持者令牌
```bash
# B2B 账单审计（严格列白名单自动剔除 PII）
npm run b2b-audit -- --provider concur --input bookings.csv --out-dir ./out --format both

# 扫描 HTML 回归样本中的个人隐私信息
node --experimental-strip-types scripts/scrub-fixture.ts --scan fixtures

# 评估 Day-60 覆盖率指标（只读 SQLite）
node --experimental-strip-types worker/scripts/day60-report.ts --db <readonly-sqlite> --days 30

# 签发不可关联的离线 Ed25519 支持者令牌（私钥仅通过环境变量/文件传入，严禁提交）
node --experimental-strip-types scripts/issue-supporter-token.ts --exp 202712 --private-key-env SUPPORTER_SIGNING_PRIVATE_KEY
```

## 相关文档与合规承诺

- 冻结规范：[`docs/COMPLIANCE-SPEC-v1.md`](docs/COMPLIANCE-SPEC-v1.md) · [`docs/API-CONTRACT-v1.md`](docs/API-CONTRACT-v1.md) · [`SECURITY.md`](SECURITY.md) · [`docs/key-rotation.md`](docs/key-rotation.md)
- 审计与决策记录：[`docs/audits/v1.0-privacy-audit-readiness.md`](docs/audits/v1.0-privacy-audit-readiness.md) · [`docs/day60-decision-dossier.md`](docs/day60-decision-dossier.md) · [`docs/privacy-policy.md`](docs/privacy-policy.md)
- 隐私底线：严格限制 **15** 个明确域名权限（零 `<all_urls>`）；扩展内零 OCR WASM、零支付 SDK、零 `eval` / 远程脚本；默认关闭上报时外发流量严格为 `0` 字节。
