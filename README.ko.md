# `price-truth-checker` (v1.1.1)

> **Languages:** [English](./README.md) · [简体中文](./README.zh-CN.md) · [日本語](./README.ja.md) · **한국어** · [Español](./README.es.md)

**숨겨진 결제 수수료(드립 피)**, **조건부 프로모션 약관**, **회원/비회원 가격 차이(大数据杀熟)** 를 로컬에서 투명하게 분석하는 개인정보 보호 중심 도구 모음입니다. Chrome/Edge/Firefox/Safari MV3 확장 프로그램, 오프라인 견적·온디바이스 OCR 컴패니언 PWA, 차분 공격 방지 공개 지수(`index-web/`), 어댑터 상태 페이지, B2B 법인 출장 감사 CLI, Cloudflare Worker API를 포함하며 자동 팝업·제휴 태그·서버 스크래핑이 전혀 없습니다.

## 목적

여행·배달·티켓·쇼핑 플랫폼은 필수 수수료, 사전 체크된 부가 옵션, 조건부 쿠폰, 회원 등급별 가격으로 실제 총액을 가리는 경우가 많습니다. **`price-truth-checker`** 는 브라우저와 오프라인 PWA 내부에서 총액을 항목별로 분해하고 마스킹 가능한 Proof Card를 생성하며, 옵트인 시에만 `k >= 30` 익명 통계를 제공합니다.

## 사용 사례

1. **숨겨진 결제 수수료 확인:** 8개 보정 사이트(`airbnb`, `instacart`, `doordash`, `ticketmaster`, `jd`, `ctrip`, `temu`, `bestbuy`)에서 기본가, 필수 수수료, 세금, 선택형 팁/보험을 분리 표시.
2. **회원 vs 비회원 가격 격차 및 쿠폰 조건 탐지:** 로컬 비교 슬롯과 비식별 Proof Card(`1200×675` / `1080×1350`) 생성.
3. **모바일 앱 견적·스크린샷 오프라인 분석:** [`companion/`](./companion/)의 온디바이스 OCR(`connect-src 'self'`, 이미지 업로드 없음)과 Apple Live Text 단축어([`companion/shortcut/`](./companion/shortcut/)) 지원.
4. **공개 `k >= 30` 브랜드별 통계 지수 확인:** [`index-web/`](./index-web/)에서 `30-99`/`100-499`/`500+` 구간과 주간 익명 CSV를 제공하고 [`status/`](./status/)에서 어댑터 상태를 확인.
5. **PII 없는 법인 여행 정산 감사:** `npm run b2b-audit`로 SAP Concur, Navan, 일반 CSV/JSON을 정규화하며 이름·이메일·전화번호·여권·카드 번호를 자동 제거.

## 스크린샷

| 공개 가격 격차 지수(`index-web/`, `k >= 30` 구간) | 오프라인 컴패니언 PWA(`companion/`, Ctrip vs 직판 기준 비교) |
| :---: | :---: |
| ![공개 가격 격차 지수 대시보드](docs/screenshots/index-web.png) | ![Price Truth Companion 오프라인 분석](docs/screenshots/companion-pwa.png) |

| 어댑터 상태 페이지(`status/`, 8개 상점 + 오프라인 PWA) |
| :---: |
| ![어댑터 상태 페이지](docs/screenshots/status-page.png) |

## 예제

```bash
# 1. 전체 v1.1.1 검증 게이트 실행 (타입체크, 빌드, 90개 Vitest, SW 부팅, PII 검사, Ed25519 드릴)
npm install && npm run release:check

# 2. 브라우저 확장 빌드 및 로컬 로드
npm run build:chrome         # chrome://extensions 에서 extension/.output/chrome-mv3/ 로드
npm run build:firefox        # about:debugging 에서 extension/.output/firefox-mv3/manifest.json 로드
npm run build:safari         # extension/.output/safari-mv3/ 로 Safari MV3 팝업 빌드 생성
npm run build:safari:xcode   # safari/ 에 macOS + iOS/iPadOS용 Xcode 컨테이너 생성

# 3. 컴패니언 PWA, 공개 지수, 상태 페이지 미리보기
npm run build:companion
python3 -m http.server 8080 -d companion/dist
python3 -m http.server 8081 -d status
python3 -m http.server 8082 -d index-web

# 4. B2B 감사, 픽스처 PII 스캔, 오프라인 서포터 토큰 발급
npm run b2b-audit -- --provider concur --input bookings.csv --out-dir ./out --format both
node --experimental-strip-types scripts/scrub-fixture.ts --scan fixtures
node --experimental-strip-types worker/scripts/day60-report.ts --db <readonly-sqlite> --days 30
node --experimental-strip-types scripts/issue-supporter-token.ts --exp 202712 --private-key-env SUPPORTER_SIGNING_PRIVATE_KEY
```

## 문서 및 개인정보 보장

- 동결 명세: [`docs/COMPLIANCE-SPEC-v1.md`](docs/COMPLIANCE-SPEC-v1.md) · [`docs/API-CONTRACT-v1.md`](docs/API-CONTRACT-v1.md) · [`SECURITY.md`](SECURITY.md) · [`docs/key-rotation.md`](docs/key-rotation.md)
- 감사 준비/의사결정 기록: [`docs/audits/v1.0-privacy-audit-readiness.md`](docs/audits/v1.0-privacy-audit-readiness.md) · [`docs/day60-decision-dossier.md`](docs/day60-decision-dossier.md) · [`docs/privacy-policy.md`](docs/privacy-policy.md)
- 핵심 보장: 명시적 **15개** 호스트 권한(`<all_urls>` 없음), 확장 내 OCR WASM·결제 SDK·`eval` 제로, 옵트아웃 시 외부 전송 엄격히 `0`바이트.
- Safari 참고: 로컬 테스트는 Safari 개발자 모드의 서명되지 않은 확장 허용으로 무료 실행되며, App Store 배포·공증에는 Apple Developer Program 서명이 필요합니다.
- 사전 빌드 배포(`v1.1.1`): [GitHub Releases](https://github.com/qjx12388/price-truth-checker/releases)에서 Chrome/Firefox/Safari MV3, macOS 유니버설 Safari `.dmg`, Xcode 프로젝트, Companion PWA, Index Web, Status, B2B CLI, Worker 및 `SHA256SUMS.txt`를 받을 수 있습니다.
