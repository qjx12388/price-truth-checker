# `price-truth-checker` (v1.1.1)

> **Languages:** [English](./README.md) · [简体中文](./README.zh-CN.md) · **日本語** · [한국어](./README.ko.md) · [Español](./README.es.md)

**隠れたチェックアウト追加料金**、**条件付きプロモーションの細則**、**会員とゲストの価格差（大数据杀熟）** をローカルで可視化する、プライバシー重視のツール群（Chrome / Edge / Firefox / Safari MV3 拡張機能、オフライン見積・端末内 OCR コンパニオン PWA、差分攻撃対策済みの公開指数 `index-web/`、アダプタ稼働状況ページ、B2B 法人予約データ監査 CLI、Cloudflare Worker API）です。自動ポップアップなし・アフィリエイトなし・サーバー側スクレイピングなし。

## 目的

旅行・デリバリー・チケット・EC サイトでは、最終支払額が必須手数料・事前選択オプション・条件付きクーポン・会員別価格の背後に隠れがちです。**`price-truth-checker`** はブラウザ内または完全オフライン PWA で総額を分解し、匿名化可能な Proof Card を生成するとともに、オプトイン時のみ `k >= 30` の統計を集計します。

## ユースケース

1. **隠れたチェックアウト手数料の可視化：** 8 サイト（`airbnb`、`instacart`、`doordash`、`ticketmaster`、`jd`、`ctrip`、`temu`、`bestbuy`）で本体価格・必須手数料・税金・任意チップ/保険を分離表示。
2. **会員価格とゲスト価格の差や条件付きクーポンの確認：** ローカル比較スロットとマスク済み Proof Card（`1200×675` / `1080×1350`）を生成。
3. **スマホ画面の見積・スクリーンショットをオフライン解析：** [`companion/`](./companion/) の端末内 OCR（`connect-src 'self'`、画像アップロードゼロ）および Apple Live Text ショートカット（[`companion/shortcut/`](./companion/shortcut/)）を活用。
4. **公開 `k >= 30` ブランド別統計の参照：** [`index-web/`](./index-web/) で `30-99` / `100-499` / `500+` の粗い区分と週次 CSV を公開し、[`status/`](./status/) でアダプタ状態を確認。
5. **PII を排除した法人出張データの監査：** `npm run b2b-audit` で SAP Concur / Navan / 汎用 CSV を正規化し、氏名・メール・電話・パスポート・カード番号を自動除去して差額を集計。

## スクリーンショット

| 公開価格差指数（`index-web/`、`k >= 30` 区分表示） | オフラインコンパニオン PWA（`companion/`、Ctrip と直販基準の比較） |
| :---: | :---: |
| ![公開価格差指数ダッシュボード](docs/screenshots/index-web.png) | ![Price Truth Companion オフライン内訳](docs/screenshots/companion-pwa.png) |

| アダプタ稼働状況ページ（`status/`、8 サイト + オフライン PWA） |
| :---: |
| ![アダプタ稼働状況ページ](docs/screenshots/status-page.png) |

## 使用例

```bash
# 1. v1.1.1 総合検証ゲートを実行（型検査・ビルド・90件Vitest・SW起動・PII検査・Ed25519演習）
npm install && npm run release:check

# 2. 拡張機能をビルドしてローカル読み込み
npm run build:chrome         # chrome://extensions で extension/.output/chrome-mv3/ を読み込み
npm run build:firefox        # about:debugging で extension/.output/firefox-mv3/manifest.json を読み込み
npm run build:safari         # extension/.output/safari-mv3/ に Safari MV3 ポップアップ版を出力
npm run build:safari:xcode   # safari/ に macOS + iOS/iPadOS 向け Xcode コンテナを生成

# 3. コンパニオン PWA・公開指数・ステータスページをプレビュー
npm run build:companion
python3 -m http.server 8080 -d companion/dist
python3 -m http.server 8081 -d status
python3 -m http.server 8082 -d index-web

# 4. B2B 監査・フィクスチャ PII 検査・オフラインサポータートークン発行
npm run b2b-audit -- --provider concur --input bookings.csv --out-dir ./out --format both
node --experimental-strip-types scripts/scrub-fixture.ts --scan fixtures
node --experimental-strip-types worker/scripts/day60-report.ts --db <readonly-sqlite> --days 30
node --experimental-strip-types scripts/issue-supporter-token.ts --exp 202712 --private-key-env SUPPORTER_SIGNING_PRIVATE_KEY
```

## ドキュメントとプライバシー保証

- 凍結仕様：[`docs/COMPLIANCE-SPEC-v1.md`](docs/COMPLIANCE-SPEC-v1.md) · [`docs/API-CONTRACT-v1.md`](docs/API-CONTRACT-v1.md) · [`SECURITY.md`](SECURITY.md) · [`docs/key-rotation.md`](docs/key-rotation.md)
- 監査準備・決定記録：[`docs/audits/v1.0-privacy-audit-readiness.md`](docs/audits/v1.0-privacy-audit-readiness.md) · [`docs/day60-decision-dossier.md`](docs/day60-decision-dossier.md) · [`docs/privacy-policy.md`](docs/privacy-policy.md)
- 保証事項：明示的 **15** ホスト権限のみ（`<all_urls>` なし）、拡張機能内の OCR WASM / 決済 SDK / `eval` ゼロ、オプトアウト時は外部送信厳密に `0` バイト。
- Safari 配布注記：ローカル検証は Developer Mode（未署名拡張の許可）で無料。App Store 配布・公証には Apple Developer Program 署名が必要です。
- 配布物（`v1.1.1`）：[GitHub Releases](https://github.com/qjx12388/price-truth-checker/releases) から Chrome / Firefox / Safari MV3、macOS ユニバーサル Safari `.dmg`、Xcode プロジェクト、Companion PWA、Index Web、Status、B2B CLI、Worker および `SHA256SUMS.txt` を取得できます。
