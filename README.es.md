# `price-truth-checker` (v1.1.1)

> **Languages:** [English](./README.md) · [简体中文](./README.zh-CN.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md) · **Español**

Suite bilingüe (**English + `zh-CN`**) centrada en la privacidad que incluye extensión MV3 (Chrome / Edge / Firefox / Safari), PWA offline con OCR local, Índice Público de Penalización de Precios (`index-web/`), página de estado de adaptadores, auditor B2B de reservas corporativas y API de paridad en Cloudflare Worker. Revela **tarifas ocultas al pagar**, **condiciones de cupones** y **brechas de precio entre miembro e invitado** sin ventanas emergentes automáticas, sin enlaces de afiliados y sin scraping en servidor.

## Propósito

Las plataformas de viajes, delivery, entradas y comercio electrónico suelen ocultar el precio real detrás de cargos tardíos, extras premarcados, cupones con letra pequeña y precios diferenciados por perfil. **`price-truth-checker`** desglosa el precio total de forma local, genera tarjetas Proof Card anonimizables y solo agrega métricas anónimas `k >= 30` cuando el usuario lo activa explícitamente.

## Casos de uso

1. **Descubrir tarifas ocultas de checkout:** Desglosa precio base, cargos obligatorios, impuestos y propinas/seguros opcionales en 8 sitios calibrados (`airbnb`, `instacart`, `doordash`, `ticketmaster`, `jd`, `ctrip`, `temu`, `bestbuy`).
2. **Detectar brechas miembro vs. invitado:** Compara cotizaciones en ranuras locales y genera tarjetas Proof Card (`1200×675` o `1080×1350`) sin datos personales.
3. **Analizar capturas y cotizaciones móviles offline:** Usa [`companion/`](./companion/) con OCR local en el dispositivo (`connect-src 'self'`, cero subidas de imágenes) o el atajo de Apple Live Text ([`companion/shortcut/`](./companion/shortcut/)).
4. **Consultar el índice público `k >= 30`:** [`index-web/`](./index-web/) publica tramos `30-99`, `100-499` y `500+` (anti-diferenciación, ocultando `< 30`) con descarga CSV semanal; [`status/`](./status/) muestra el estado de los adaptadores.
5. **Auditar viajes corporativos sin PII:** `npm run b2b-audit` normaliza CSV/JSON de SAP Concur, Navan o genéricos eliminando nombres, correos, teléfonos, pasaportes y dígitos de tarjetas antes de calcular sobrecostes.

## Capturas de pantalla

| Índice Público de Precios (`index-web/`, tramos `k >= 30`) | Companion PWA offline (`companion/`, Ctrip vs. referencia directa) |
| :---: | :---: |
| ![Panel del Índice Público de Precios](docs/screenshots/index-web.png) | ![Desglose offline en Price Truth Companion](docs/screenshots/companion-pwa.png) |

| Estado de adaptadores (`status/`, 8 comercios + PWA offline) |
| :---: |
| ![Página de estado de adaptadores](docs/screenshots/status-page.png) |

## Ejemplos

```bash
# 1. Ejecutar toda la compuerta v1.1.1 (tipos, build, 90 tests Vitest, inicio SW, escaneo PII y Ed25519)
npm install && npm run release:check

# 2. Compilar y cargar extensiones localmente
npm run build:chrome         # cargar extension/.output/chrome-mv3/ en chrome://extensions
npm run build:firefox        # cargar extension/.output/firefox-mv3/manifest.json en about:debugging
npm run build:safari         # genera el popup MV3 para Safari en extension/.output/safari-mv3/
npm run build:safari:xcode   # genera el proyecto Xcode universal macOS + iOS/iPadOS en safari/

# 3. Previsualizar Companion PWA, índice público y página de estado
npm run build:companion
python3 -m http.server 8080 -d companion/dist
python3 -m http.server 8081 -d status
python3 -m http.server 8082 -d index-web

# 4. Auditoría B2B, escaneo de PII en fixtures y token offline de colaborador
npm run b2b-audit -- --provider concur --input bookings.csv --out-dir ./out --format both
node --experimental-strip-types scripts/scrub-fixture.ts --scan fixtures
node --experimental-strip-types worker/scripts/day60-report.ts --db <readonly-sqlite> --days 30
node --experimental-strip-types scripts/issue-supporter-token.ts --exp 202712 --private-key-env SUPPORTER_SIGNING_PRIVATE_KEY
```

## Documentación y garantías de privacidad

- Especificaciones congeladas: [`docs/COMPLIANCE-SPEC-v1.md`](docs/COMPLIANCE-SPEC-v1.md) · [`docs/API-CONTRACT-v1.md`](docs/API-CONTRACT-v1.md) · [`SECURITY.md`](SECURITY.md) · [`docs/key-rotation.md`](docs/key-rotation.md)
- Auditoría y decisiones: [`docs/audits/v1.0-privacy-audit-readiness.md`](docs/audits/v1.0-privacy-audit-readiness.md) · [`docs/day60-decision-dossier.md`](docs/day60-decision-dossier.md) · [`docs/privacy-policy.md`](docs/privacy-policy.md)
- Garantías: exactamente **15** permisos de host explícitos (cero `<all_urls>`), cero OCR WASM / SDKs de pago / `eval` en la extensión y exactamente `0` bytes salientes cuando el usuario no activa la compartición.
- Nota de Safari: las pruebas locales funcionan gratis en modo desarrollador (extensiones sin firmar); la distribución pública (App Store / notarización Developer ID) requiere firma de Apple Developer Program.
- Descargas (`v1.1.1`): obtén Chrome/Firefox/Safari MV3, `.dmg` universal de Safari para macOS, proyecto Xcode, Companion PWA, Index Web, Status, CLI B2B, Worker y `SHA256SUMS.txt` en [GitHub Releases](https://github.com/qjx12388/price-truth-checker/releases).
