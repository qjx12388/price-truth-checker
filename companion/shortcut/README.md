# iOS Shortcuts Setup — Price Truth Companion PWA (EN / 中文)

## English

Because iOS Safari does not implement Web Share Target, the offline Companion PWA (`v0.5.0`) ships **two** zero-upload Apple Shortcuts paired with strict same-origin CSP (`connect-src 'self'`, `worker-src 'self'` — zero external origins allowed):

1. **Text / URL Share (`Check-Price-Truth.unsigned.shortcut`)** — Share quoted text or URLs directly from Cainiao, JD App, Ctrip, or Umetrip.
2. **Screenshot Live Text OCR (`Check-Price-Truth-OCR.plist`)** — Zero extra model download! Uses Apple's native on-device **Extract Text from Image** (iOS 16+ English + Simplified Chinese) → URL Encode → opens `https://<companion-host>/?text=[OCR Text]` locally. Images never leave your iPhone.

### Generate & Sign (Maintainer, macOS)

```bash
# Text/URL shortcut
node --experimental-strip-types companion/shortcut/generate-shortcut-plist.ts \
  --host https://companion.price-truth-checker.app \
  --out companion/shortcut/Check-Price-Truth.unsigned.shortcut

# Screenshot Live Text OCR shortcut (zero-download on-device OCR)
node --experimental-strip-types companion/shortcut/generate-shortcut-plist.ts \
  --ocr \
  --host https://companion.price-truth-checker.app \
  --out companion/shortcut/Check-Price-Truth-OCR.plist

# Sign locally on macOS (requires Apple Shortcuts signing runtime):
shortcuts sign --mode anyone \
  --input companion/shortcut/Check-Price-Truth-OCR.plist \
  --output companion/shortcut/Check-Price-Truth-OCR.shortcut

shasum -a 256 companion/shortcut/Check-Price-Truth-OCR.shortcut
```

> Note: Deploying `companion/dist/` (plus optional same-origin `/ocr/` WASM traineddata packs for Android/desktop) and signing `.shortcut` files require maintainer Cloudflare / Apple credentials post-push.

### Install & Use on iPhone / iPad

1. Open your hosted Companion PWA URL in Safari → tap **Share → Add to Home Screen** (app shell precaches in `sw.js` for cold-offline reload).
2. Import **Check-Price-Truth-OCR.shortcut** (or manually create a 4-action Shortcut: **Receive Images from Share Sheet → Extract Text from Image → URL Encode → Open URL `https://<companion-host>/?text=[URL Encoded Text]`**).
3. Take a screenshot in **Cainiao (`CN-PL-056`)**, **JD App**, **Ctrip**, **Umetrip**, **Airbnb**, or **DoorDash** → tap **Share → Check Price Truth OCR**.
4. Review the extracted lines (confirm any low-confidence digits manually!), then export a redacted **1200×675 Landscape** or **1080×1350 Portrait** PNG Proof Card or **Markdown / 12315 dispute template**. Zero screenshot bytes leave the device.

### Android / Desktop Lazy-Loaded On-Device OCR

Click **"Enable Offline OCR (~12 MB)"** inside the PWA to explicitly opt in to same-origin `/ocr/` WASM + `eng`/`chi_sim` traineddata caching (never auto-downloaded on cellular data). Low-confidence (`<70%`) lines are highlighted amber and block Proof Card export until you tick confirmation.

---

## 中文说明

由于 iOS Safari 暂不支持 Web Share Target，`v0.5.0` 离线 Companion PWA 提供**两款**零上传 iOS 快捷指令（PWA 严格实施 `connect-src 'self'; worker-src 'self'` CSP，禁止任何外部域名请求）：

1. **文本 / 链接分享（`Check-Price-Truth.unsigned.shortcut`）** — 直接分享菜鸟、京东 App、携程或航旅纵横的报价文本或链接。
2. **截图实况文本 OCR（`Check-Price-Truth-OCR.plist`）** — **零额外下载**！调用 Apple 本地端侧 **从图像中提取文本**（iOS 16+ 原生支持简体中文 + 英文）→ URL 编码 → 打开本地 `https://<companion-host>/?text=[OCR 文本]`。截图全程不离机。

### 生成与签名（维护者，macOS）

```bash
# 文本/链接快捷指令
node --experimental-strip-types companion/shortcut/generate-shortcut-plist.ts \
  --host https://companion.price-truth-checker.app \
  --out companion/shortcut/Check-Price-Truth.unsigned.shortcut

# 截图实况文本 OCR 快捷指令（零下载本地识别）
node --experimental-strip-types companion/shortcut/generate-shortcut-plist.ts \
  --ocr \
  --host https://companion.price-truth-checker.app \
  --out companion/shortcut/Check-Price-Truth-OCR.plist

# 在 macOS 上签名：
shortcuts sign --mode anyone \
  --input companion/shortcut/Check-Price-Truth-OCR.plist \
  --output companion/shortcut/Check-Price-Truth-OCR.shortcut

shasum -a 256 companion/shortcut/Check-Price-Truth-OCR.shortcut
```

### iPhone / iPad 使用步骤

1. 在 Safari 中打开托管的 Companion PWA → 点击 **分享 → 添加到主屏幕**（主壳文件由 `sw.js` 自动预缓存，支持离线冷启动）。
2. 导入 **Check-Price-Truth-OCR.shortcut**（或手动创建 4 步快捷指令：**接收分享表单的图像 → 从图像中提取文本 → URL 编码 → 打开 URL `https://<companion-host>/?text=[URL 编码后的文本]`**）。
3. 在 **菜鸟寄件 (`CN-PL-056`)**、**京东 App**、**携程**、**航旅纵横**、**Airbnb** 或 **DoorDash** 中截图 → 点击 **分享 → Check Price Truth OCR**。
4. 核对提取的金额后，一键导出脱敏 **1200×675 横版** 或 **1080×1350 竖版** PNG 证据卡，或 **Markdown / 12315 维权模板**。全程零图片上传。

### Android / 桌面端按需离线 OCR

在 PWA 内手动点击 **「启用离线 OCR（约 12 MB）」** 后，仅从同源 `/ocr/` 路径加载并缓存 WASM 与 `eng`/`chi_sim` 语言包（绝不在流量环境下自动下载）。置信度 `<70%` 的识别行会以琥珀色高亮，须勾选确认后方可导出证据卡。
