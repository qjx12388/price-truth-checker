# iOS Shortcut Setup — Price Truth Companion PWA (EN / 中文)

## English

Because iOS Safari does not implement Web Share Target, the offline Companion PWA pairs with an importable Apple Shortcut that URL-encodes shared quotes and opens your hosted PWA locally (`connect-src 'none'`).

### Generate & Sign (Maintainer, macOS)

```bash
node --experimental-strip-types companion/shortcut/generate-shortcut-plist.ts \
  --host https://companion.price-truth-checker.app \
  --out companion/shortcut/Check-Price-Truth.unsigned.shortcut

# Sign locally on macOS (requires user Apple Shortcuts signing runtime):
shortcuts sign --mode anyone \
  --input companion/shortcut/Check-Price-Truth.unsigned.shortcut \
  --output companion/shortcut/Check-Price-Truth.shortcut

shasum -a 256 companion/shortcut/Check-Price-Truth.shortcut
```

> Note: Uploading the hosted `companion/dist/` bundle to Cloudflare Pages and publishing the signed `.shortcut` file require user Cloudflare / Apple credentials post-push.

### Install & Use on iPhone / iPad

1. Open your hosted Companion PWA URL in Safari → tap **Share → Add to Home Screen** (assets precache automatically in `sw.js` for cold-offline reload).
2. Import `Check-Price-Truth.shortcut` (or manually build a 3-action Shortcut: **Receive Text & URLs from Share Sheet → URL Encode → Open URL `https://<companion-host>/?text=[URL Encoded Text]`**).
3. Copy or share a quote from **Cainiao (`CN-PL-056` / 菜鸟寄件)**, **JD App (京东)**, **Ctrip (携程)**, or **Umetrip (航旅纵横)** → tap **Share → Check Price Truth**.
4. Inspect drip fees or compare two quotes offline, then export a redacted **PNG Proof Card** or **Markdown / 12315 dispute template**. Zero bytes leave the device (`connect-src 'none'`).

---

## 中文说明

由于 iOS Safari 暂不支持 Web Share Target，离线版 Companion PWA 通过可导入的 **iOS 快捷指令**接收分享内容、进行 URL 编码，并在本地打开托管的 PWA（CSP 强制 `connect-src 'none'`，零数据外发）。

### 生成与签名（维护者，macOS）

```bash
node --experimental-strip-types companion/shortcut/generate-shortcut-plist.ts \
  --host https://companion.price-truth-checker.app \
  --out companion/shortcut/Check-Price-Truth.unsigned.shortcut

# 在 macOS 上签名：
shortcuts sign --mode anyone \
  --input companion/shortcut/Check-Price-Truth.unsigned.shortcut \
  --output companion/shortcut/Check-Price-Truth.shortcut

shasum -a 256 companion/shortcut/Check-Price-Truth.shortcut
```

### iPhone / iPad 使用步骤

1. 在 Safari 中打开托管的 Companion PWA 地址 → 点击 **分享 → 添加到主屏幕**（构建时已将所有带哈希 JS/CSS 注入 `sw.js`，支持飞行模式冷启动）。
2. 导入 `Check-Price-Truth.shortcut`（或手动创建 3 步快捷指令：**接收分享表单的文本/URL → URL 编码 → 打开 URL `https://<companion-host>/?text=[URL 编码后的文本]`**）。
3. 在 **菜鸟寄件 (`CN-PL-056`)**、**京东 App**、**携程** 或 **航旅纵横** 中复制或分享报价 → 点击 **分享 → Check Price Truth**。
4. 离线查看隐藏加价明细或对比两份报价，一键导出脱敏 **PNG 证据卡** 或 **Markdown / 12315 维权模板**。全程零联网请求。
