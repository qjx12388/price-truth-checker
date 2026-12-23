import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { scanHtmlForPii } from './scrub-fixture.ts';
import { signSelectorManifest } from './sign-manifest.ts';
import { signSupporterToken } from './issue-supporter-token.ts';
import {
  createDefaultManifest,
  getCurrentYearMonth,
  verifySelectorManifestWithKeyRing,
  verifySupporterToken,
} from '../shared/dist/index.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const PKG_VERSION = (
  JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    version: string;
  }
).version;
const ESCAPED_PKG_VERSION = PKG_VERSION.replace(/\./g, '\\.');
const MAX_MV3_BYTES = 2.5 * 1024 * 1024; // 2.5 MB cap
const TARGET_EXTENSION_BYTES = 300 * 1024; // 300 KiB target (zero OCR WASM in extension)
const MAX_STATUS_BYTES = 25 * 1024; // 25 KiB cap
const MAX_INDEX_WEB_BYTES = 35 * 1024; // 35 KiB cap

interface CheckRow {
  name: string;
  ok: boolean;
  detail: string;
}

const results: CheckRow[] = [];

function record(name: string, ok: boolean, detail: string): void {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name} — ${detail}`);
}

function runNpm(args: string[], label: string): void {
  const npmExecPath = process.env.npm_execpath;
  if (npmExecPath) {
    execFileSync(process.execPath, [npmExecPath, ...args], {
      cwd: ROOT,
      stdio: 'inherit',
    });
  } else {
    execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
      cwd: ROOT,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
  }
  record(label, true, `npm ${args.join(' ')}`);
}

function getDirBytes(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += getDirBytes(full);
    } else if (entry.isFile()) {
      total += fs.statSync(full).size;
    }
  }
  return total;
}

function collectFiles(dir: string, extRe: RegExp): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, extRe));
    } else if (extRe.test(entry.name)) {
      out.push(full);
    }
  }
  return out.sort();
}

function scanBuiltOutputs(): void {
  const dirs = [
    path.join(ROOT, 'extension/.output/chrome-mv3'),
    path.join(ROOT, 'extension/.output/firefox-mv3'),
    path.join(ROOT, 'extension/.output/safari-mv3'),
    path.join(ROOT, 'companion/dist'),
    path.join(ROOT, 'worker/dist'),
  ];

  // Note: canonicalizer.ts intentionally contains a read-only param-removal Set
  // listing names like `utm_source`, `aff_id`, `union_id`. For built bundles we
  // flag any affiliate/tracking URL assignment or forbidden dynamic eval/all_urls.
  const hardBanned: ReadonlyArray<{ label: string; re: RegExp }> = [
    { label: 'eval()', re: /\beval\s*\(/ },
    { label: 'new Function', re: /\bnew\s+Function\b/ },
    { label: '<all_urls>', re: /<all_urls>/ },
    { label: 'affiliate query injection', re: /[?&](?:aff_id|utm_source|union_id)=/ },
  ];

  const hits: string[] = [];
  let scanned = 0;
  for (const dir of dirs) {
    const files = collectFiles(dir, /\.(js|mjs|json|html)$/);
    for (const file of files) {
      scanned += 1;
      const content = fs.readFileSync(file, 'utf8');
      for (const rule of hardBanned) {
        if (rule.re.test(content)) {
          hits.push(`${rule.label} in ${path.relative(ROOT, file)}`);
        }
      }
    }
  }

  // Also ensure zero affiliate param names exist outside canonicalizer.ts source
  const sourceDirs = [
    path.join(ROOT, 'shared/src'),
    path.join(ROOT, 'extension/src'),
    path.join(ROOT, 'extension/entrypoints'),
    path.join(ROOT, 'worker/src'),
    path.join(ROOT, 'companion/src'),
  ];
  const srcParamRe = /\b(?:aff_id|utm_source|union_id)\b/;
  for (const dir of sourceDirs) {
    for (const file of collectFiles(dir, /\.(ts|tsx|js)$/)) {
      if (file.endsWith(path.join('shared', 'src', 'canonicalizer.ts'))) continue;
      const content = fs.readFileSync(file, 'utf8');
      if (srcParamRe.test(content)) {
        hits.push(`affiliate param literal in ${path.relative(ROOT, file)}`);
      }
    }
  }

  record(
    'bundle-security-scan',
    hits.length === 0,
    hits.length === 0
      ? `0 banned hits across ${scanned} built files`
      : hits.join('; '),
  );
}

function checkLocaleParity(): void {
  const en = JSON.parse(
    fs.readFileSync(
      path.join(ROOT, 'extension/public/_locales/en/messages.json'),
      'utf8',
    ),
  ) as Record<string, { message: string }>;
  const zh = JSON.parse(
    fs.readFileSync(
      path.join(ROOT, 'extension/public/_locales/zh_CN/messages.json'),
      'utf8',
    ),
  ) as Record<string, { message: string }>;

  const enKeys = Object.keys(en).sort();
  const zhKeys = Object.keys(zh).sort();
  const same =
    enKeys.length === zhKeys.length && enKeys.every((k, i) => k === zhKeys[i]);
  const allNonEmpty = enKeys.every(
    (k) => en[k]?.message.trim() && zh[k]?.message.trim(),
  );

  // Check companion catalogs
  const companionI18n = fs.readFileSync(
    path.join(ROOT, 'companion/src/i18n.ts'),
    'utf8',
  );
  const enMatch = companionI18n.match(/export const EN_CATALOG = \{([\s\S]*?)\} as const;/);
  const zhMatch = companionI18n.match(/export const ZH_CATALOG[^=]*= \{([\s\S]*?)\};/);
  const extractKeys = (block: string) =>
    [...block.matchAll(/^\s*([a-zA-Z0-9_]+):/gm)].map((m) => m[1]!).sort();
  const cEn = enMatch ? extractKeys(enMatch[1]!) : [];
  const cZh = zhMatch ? extractKeys(zhMatch[1]!) : [];
  const companionSame =
    cEn.length > 0 && cEn.length === cZh.length && cEn.every((k, i) => k === cZh[i]);

  record(
    'i18n-parity',
    same && allNonEmpty && companionSame,
    `extension ${enKeys.length}/${zhKeys.length}, companion ${cEn.length}/${cZh.length}`,
  );
}

function checkFixturesPii(): void {
  const fixturesDir = path.join(ROOT, 'fixtures');
  const htmlFiles = collectFiles(fixturesDir, /\.html$/);
  const flagged: string[] = [];
  for (const file of htmlFiles) {
    const findings = scanHtmlForPii(fs.readFileSync(file, 'utf8'));
    if (findings.length > 0) {
      flagged.push(`${path.relative(ROOT, file)} (${findings.map((f) => f.rule).join(',')})`);
    }
  }
  record(
    'fixture-pii-scan',
    htmlFiles.length >= 32 && flagged.length === 0,
    `${htmlFiles.length} fixtures scanned, ${flagged.length} flagged`,
  );
}

function checkBundleSizes(): void {
  const chromeDir = path.join(ROOT, 'extension/.output/chrome-mv3');
  const firefoxDir = path.join(ROOT, 'extension/.output/firefox-mv3');
  const safariDir = path.join(ROOT, 'extension/.output/safari-mv3');
  const companionDist = path.join(ROOT, 'companion/dist');
  const workerDist = path.join(ROOT, 'worker/dist');
  const statusDir = path.join(ROOT, 'status');

  const outDir = path.join(ROOT, 'extension/.output');
  const zips = fs
    .readdirSync(outDir)
    .filter((f) => f.endsWith('.zip'))
    .sort();
  const chromeZip = zips.find((f) => f.includes(PKG_VERSION) && f.includes('chrome'));
  const firefoxZip = zips.find((f) => f.includes(PKG_VERSION) && f.includes('firefox'));
  const safariZip = zips.find((f) => f.includes(PKG_VERSION) && f.includes('safari'));

  const checks: Array<[string, number, number]> = [
    ['chrome-mv3-dir', getDirBytes(chromeDir), MAX_MV3_BYTES],
    ['firefox-mv3-dir', getDirBytes(firefoxDir), MAX_MV3_BYTES],
    ['safari-mv3-dir', getDirBytes(safariDir), MAX_MV3_BYTES],
    ['companion-dist', getDirBytes(companionDist), MAX_MV3_BYTES],
    ['worker-dist', getDirBytes(workerDist), MAX_MV3_BYTES],
    ['status-page', getDirBytes(statusDir), MAX_STATUS_BYTES],
  ];
  if (chromeZip) {
    checks.push([
      'chrome-zip',
      fs.statSync(path.join(outDir, chromeZip)).size,
      MAX_MV3_BYTES,
    ]);
  }
  if (firefoxZip) {
    checks.push([
      'firefox-zip',
      fs.statSync(path.join(outDir, firefoxZip)).size,
      MAX_MV3_BYTES,
    ]);
  }
  if (safariZip) {
    checks.push([
      'safari-zip',
      fs.statSync(path.join(outDir, safariZip)).size,
      MAX_MV3_BYTES,
    ]);
  }

  for (const [label, size, cap] of checks) {
    record(
      `size:${label}`,
      size > 0 && size < cap,
      `${(size / 1024).toFixed(1)} KiB (cap ${(cap / 1024).toFixed(0)} KiB)`,
    );
  }
  record(
    'zips-generated',
    Boolean(chromeZip && firefoxZip && safariZip),
    `chrome=${chromeZip ?? 'missing'}, firefox=${firefoxZip ?? 'missing'}, safari=${safariZip ?? 'missing'}`,
  );
}

function checkCompanionSwPrecache(): void {
  const distDir = path.join(ROOT, 'companion/dist');
  const swPath = path.join(distDir, 'sw.js');
  const headersPath = path.join(distDir, '_headers');
  const sw = fs.readFileSync(swPath, 'utf8');
  const headers = fs.existsSync(headersPath) ? fs.readFileSync(headersPath, 'utf8') : '';
  const assets = collectFiles(path.join(distDir, 'assets'), /\.(js|css)$/).map(
    (f) => `./${path.relative(distDir, f).replace(/\\/g, '/')}`,
  );
  const allAssetsListed = assets.length > 0 && assets.every((a) => sw.includes(a));
  const hasHashedCacheName = new RegExp(
    `CACHE_NAME = 'price-truth-companion-v${ESCAPED_PKG_VERSION}-[a-f0-9]{8}'`,
  ).test(sw);
  const hasSameOriginCsp =
    headers.includes("connect-src 'self'") &&
    headers.includes("worker-src 'self'") &&
    !/connect-src[^;]*https?:/i.test(headers);
  const ocrPlistExists = fs.existsSync(
    path.join(ROOT, 'companion/shortcut/Check-Price-Truth-OCR.plist'),
  );
  record(
    'companion-offline-csp-ocr',
    allAssetsListed && hasHashedCacheName && hasSameOriginCsp && ocrPlistExists,
    `assets=${assets.length}, hashedCache=${hasHashedCacheName}, cspConnectSelf=${hasSameOriginCsp}, ocrPlist=${ocrPlistExists}`,
  );
}

function checkNoOcrWasmInExtension(): void {
  const dirs = [
    path.join(ROOT, 'extension/.output/chrome-mv3'),
    path.join(ROOT, 'extension/.output/firefox-mv3'),
    path.join(ROOT, 'extension/.output/safari-mv3'),
  ];
  const badFiles: string[] = [];
  for (const dir of dirs) {
    for (const file of collectFiles(dir, /\.(wasm|traineddata|gz)$/i)) {
      badFiles.push(path.relative(ROOT, file));
    }
  }
  const chromeBytes = getDirBytes(dirs[0]!);
  const firefoxBytes = getDirBytes(dirs[1]!);
  const safariBytes = getDirBytes(dirs[2]!);
  const underTarget =
    chromeBytes > 0 &&
    chromeBytes <= TARGET_EXTENSION_BYTES &&
    firefoxBytes > 0 &&
    firefoxBytes <= TARGET_EXTENSION_BYTES &&
    safariBytes > 0 &&
    safariBytes <= TARGET_EXTENSION_BYTES;
  record(
    'extension-no-ocr-wasm',
    badFiles.length === 0 && underTarget,
    `wasmHits=${badFiles.length}, chrome=${(chromeBytes / 1024).toFixed(1)}KiB, firefox=${(firefoxBytes / 1024).toFixed(1)}KiB, safari=${(safariBytes / 1024).toFixed(1)}KiB (target <=300KiB)`,
  );
}

function checkIndexWeb(): void {
  const dir = path.join(ROOT, 'index-web');
  const required = ['index.html', 'index.js', 'styles.css', '_headers'];
  const missing = required.filter((f) => !fs.existsSync(path.join(dir, f)));
  const bytes = getDirBytes(dir);
  const headers = fs.existsSync(path.join(dir, '_headers'))
    ? fs.readFileSync(path.join(dir, '_headers'), 'utf8')
    : '';
  const js = fs.existsSync(path.join(dir, 'index.js'))
    ? fs.readFileSync(path.join(dir, 'index.js'), 'utf8')
    : '';
  const html = fs.existsSync(path.join(dir, 'index.html'))
    ? fs.readFileSync(path.join(dir, 'index.html'), 'utf8')
    : '';
  const combined = `${headers}\n${html}\n${js}`;

  const strictCsp =
    headers.includes("script-src 'self'") &&
    headers.includes("style-src 'self'") &&
    headers.includes("connect-src 'self'") &&
    !headers.includes("'unsafe-inline'");
  const hasBilingual =
    js.includes('Public Price-Penalty Index') &&
    js.includes('公开价格差异指数') &&
    js.includes('30-99') &&
    js.includes('100-499') &&
    js.includes('500+');
  const bannedHits = [
    /eval\s*\(/,
    /new\s+Function\b/,
    /<all_urls>/,
    /fonts\.googleapis\.com/i,
    /cdn\.jsdelivr\.net/i,
    /unpkg\.com/i,
    /n=12\b/i,
  ].filter((re) => re.test(combined));
  const ok =
    missing.length === 0 &&
    bytes > 0 &&
    bytes <= MAX_INDEX_WEB_BYTES &&
    strictCsp &&
    hasBilingual &&
    bannedHits.length === 0;
  record(
    'index-web-check',
    ok,
    `${(bytes / 1024).toFixed(1)} KiB (cap 35 KiB), missing=${missing.length}, strictCsp=${strictCsp}, bilingual=${hasBilingual}, banned=${bannedHits.length}`,
  );
}

function checkRequiredDocsAndMigrations(): void {
  const requiredDocs = [
    'docs/COMPLIANCE-SPEC-v1.md',
    'docs/API-CONTRACT-v1.md',
    'SECURITY.md',
    'docs/key-rotation.md',
    'docs/audits/v1.0-privacy-audit-readiness.md',
    'status/.well-known/security.txt',
  ];
  const missingDocs = requiredDocs.filter((rel) => {
    const full = path.join(ROOT, rel);
    return !fs.existsSync(full) || fs.statSync(full).size === 0;
  });

  const expectedMigrations = [
    '0001_init.sql',
    '0002_v02_merchants.sql',
    '0003_v03_system_health.sql',
    '0004_v05_health_counters.sql',
  ];
  const migrationsDir = path.join(ROOT, 'worker/migrations');
  const actualMigrations = fs.existsSync(migrationsDir)
    ? fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
    : [];
  const migrationsExact =
    expectedMigrations.length === actualMigrations.length &&
    expectedMigrations.every((f, i) => f === actualMigrations[i]);

  record(
    'required-v1-docs-migrations',
    missingDocs.length === 0 && migrationsExact,
    `missingDocs=${missingDocs.length}${missingDocs.length ? ` (${missingDocs.join(',')})` : ''}, migrations=${actualMigrations.join(',')}`,
  );
}

function checkHostPermissions15(): void {
  const targets = [
    path.join(ROOT, 'extension/.output/chrome-mv3/manifest.json'),
    path.join(ROOT, 'extension/.output/firefox-mv3/manifest.json'),
    path.join(ROOT, 'extension/.output/safari-mv3/manifest.json'),
  ];
  const details: string[] = [];
  let allOk = true;
  for (const manifestPath of targets) {
    if (!fs.existsSync(manifestPath)) {
      allOk = false;
      details.push(`${path.basename(path.dirname(manifestPath))}=missing`);
      continue;
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      host_permissions?: string[];
      version?: string;
    };
    const hosts = manifest.host_permissions ?? [];
    const hasWildcard = hosts.some(
      (h) => h.includes('<all_urls>') || h === '*://*/*' || h === 'http://*/*' || h === 'https://*/*',
    );
    const ok = hosts.length === 15 && !hasWildcard && manifest.version === PKG_VERSION;
    if (!ok) allOk = false;
    details.push(
      `${path.basename(path.dirname(manifestPath))}=${hosts.length}hosts,v${manifest.version ?? '?'},wildcard=${hasWildcard}`,
    );
  }
  record('host-permissions-15', allOk, details.join('; '));
}

function checkSafariManifest(): void {
  const manifestPath = path.join(ROOT, 'extension/.output/safari-mv3/manifest.json');
  if (!fs.existsSync(manifestPath)) {
    record('safari-manifest-check', false, 'safari-mv3/manifest.json missing');
    return;
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    manifest_version?: number;
    permissions?: string[];
    side_panel?: unknown;
    action?: { default_popup?: string };
  };
  const perms = manifest.permissions ?? [];
  const ok =
    manifest.manifest_version === 3 &&
    manifest.action?.default_popup === 'popup.html' &&
    manifest.side_panel === undefined &&
    !perms.includes('sidePanel');
  record(
    'safari-manifest-check',
    ok,
    `mv=${manifest.manifest_version ?? '?'}, popup=${manifest.action?.default_popup ?? 'missing'}, side_panel=${manifest.side_panel === undefined ? 'none' : 'present'}, sidePanelPerm=${perms.includes('sidePanel')}`,
  );
}

function checkBackgroundServiceWorkerBoot(): void {
  const targets = ['chrome-mv3', 'firefox-mv3', 'safari-mv3'];
  const details: string[] = [];
  let allOk = true;
  for (const target of targets) {
    const bgPath = path.join(ROOT, `extension/.output/${target}/background.js`);
    if (!fs.existsSync(bgPath)) {
      allOk = false;
      details.push(`${target}=missing`);
      continue;
    }
    const code = fs.readFileSync(bgPath, 'utf8');
    if (code.includes('document.baseURI')) {
      allOk = false;
      details.push(`${target}=has_document_baseURI`);
      continue;
    }
    let onMessageRegistered = false;
    try {
      const sandbox: Record<string, unknown> = {
        console,
        setTimeout,
        clearTimeout,
        TextEncoder,
        TextDecoder,
        URL,
        crypto: globalThis.crypto,
        fetch: () => Promise.resolve({ ok: false }),
        chrome: {
          sidePanel: { setPanelBehavior: () => Promise.resolve() },
          alarms: { create: () => {}, onAlarm: { addListener: () => {} } },
          storage: {
            local: { get: () => Promise.resolve({}), set: () => Promise.resolve() },
            session: {
              get: () => Promise.resolve({}),
              set: () => Promise.resolve(),
              remove: () => Promise.resolve(),
            },
          },
          action: { setBadgeText: () => {}, setBadgeBackgroundColor: () => {} },
          tabs: {
            query: () => Promise.resolve([]),
            onActivated: { addListener: () => {} },
            onRemoved: { addListener: () => {} },
          },
          runtime: {
            onInstalled: { addListener: () => {} },
            onStartup: { addListener: () => {} },
            onMessage: {
              addListener: () => {
                onMessageRegistered = true;
              },
            },
          },
        },
      };
      sandbox.globalThis = sandbox;
      sandbox.self = sandbox;
      vm.runInNewContext(code, sandbox);
      if (!onMessageRegistered) {
        allOk = false;
        details.push(`${target}=no_onMessage`);
      } else {
        details.push(`${target}=ok`);
      }
    } catch (err) {
      allOk = false;
      details.push(`${target}=crash(${err instanceof Error ? err.message : String(err)})`);
    }
  }
  record('background-sw-boot', allOk, details.join('; '));
}

function checkZeroPaymentSdks(): void {
  const scanDirs = [
    path.join(ROOT, 'extension/.output/chrome-mv3'),
    path.join(ROOT, 'extension/.output/firefox-mv3'),
    path.join(ROOT, 'extension/.output/safari-mv3'),
    path.join(ROOT, 'companion/dist'),
    path.join(ROOT, 'worker/dist'),
    path.join(ROOT, 'index-web'),
  ];
  const sdkRe =
    /\b(?:stripe-js|@stripe\/|checkout\.stripe\.com|js\.stripe\.com|paypal-sdk|@paypal\/|adyen-web|braintree-web|wxpay|alipay-sdk)\b/i;
  const hits: string[] = [];
  for (const dir of scanDirs) {
    for (const file of collectFiles(dir, /\.(js|mjs|html|json)$/)) {
      const content = fs.readFileSync(file, 'utf8');
      if (sdkRe.test(content)) {
        hits.push(path.relative(ROOT, file));
      }
    }
  }
  const pkgPaths = [
    'package.json',
    'shared/package.json',
    'extension/package.json',
    'worker/package.json',
    'companion/package.json',
  ];
  for (const rel of pkgPaths) {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = Object.keys({
      ...(pkg.dependencies ?? {}),
      ...(pkg.devDependencies ?? {}),
    });
    for (const dep of deps) {
      if (/(?:stripe|paypal|adyen|braintree|wxpay|alipay)/i.test(dep)) {
        hits.push(`${rel}:${dep}`);
      }
    }
  }
  record(
    'zero-payment-sdks',
    hits.length === 0,
    hits.length === 0 ? '0 payment SDK references' : hits.join(', '),
  );
}

async function runSupporterTokenDrill(): Promise<void> {
  // Ephemeral runtime keypairs only — ZERO private keys ever written to disk
  const keyA = crypto.generateKeyPairSync('ed25519');
  const keyB = crypto.generateKeyPairSync('ed25519');
  const pubA = keyA.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const pubB = keyB.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const ring: [string, string] = [pubA, pubB];
  const now = new Date('2026-12-22T00:00:00Z');
  const currentYm = getCurrentYearMonth(now);
  const futureYm = currentYm + 100; // Dec 2027
  const pastYm = currentYm - 100; // Dec 2025

  const tA = await signSupporterToken({ tier: 'supporter', exp_yyyymm: futureYm }, keyA.privateKey, now);
  const okA = await verifySupporterToken(tA.token, ring, now);

  const tB = await signSupporterToken({ tier: 'supporter', exp_yyyymm: futureYm }, keyB.privateKey, now);
  const okB = await verifySupporterToken(tB.token, ring, now);

  const tExp = await signSupporterToken({ tier: 'supporter', exp_yyyymm: pastYm }, keyA.privateKey);
  const badExp = await verifySupporterToken(tExp.token, ring, now);

  // Tamper signature (flip first char to mutate an actual signature byte)
  const parts = tB.token.split('.');
  const flippedFirst = parts[2]![0] === 'A' ? 'B' : 'A';
  const tamperedToken = `${parts[0]}.${parts[1]}.${flippedFirst}${parts[2]!.slice(1)}`;
  const badTamper = await verifySupporterToken(tamperedToken, ring, now);

  // Inject extra PII field (unsigned payload craft)
  const piiPayload = Buffer.from(
    JSON.stringify({ tier: 'supporter', exp_yyyymm: futureYm, email: 'a@b.com' }),
    'utf8',
  ).toString('base64url');
  const piiToken = `PTS1.${piiPayload}.${parts[2]}`;
  const badPii = await verifySupporterToken(piiToken, ring, now);

  const ok =
    okA.ok &&
    okA.matchedKeyIndex === 0 &&
    okB.ok &&
    okB.matchedKeyIndex === 1 &&
    !badExp.ok &&
    badExp.reason === 'expired' &&
    !badTamper.ok &&
    badTamper.reason === 'invalid_signature' &&
    !badPii.ok &&
    badPii.reason === 'pii_field_rejected';

  record(
    'ed25519-supporter-token-drill',
    ok,
    `keyA=${okA.ok ? okA.matchedKeyIndex : 'err'}, keyB=${okB.ok ? okB.matchedKeyIndex : 'err'}, exp=${badExp.ok ? 'allowed' : badExp.reason}, tamper=${badTamper.ok ? 'allowed' : badTamper.reason}, pii=${badPii.ok ? 'allowed' : badPii.reason}`,
  );
}

async function runManifestCryptoDrill(): Promise<void> {
  // Ephemeral runtime keypairs only — ZERO private keys ever written to disk
  const keyA = crypto.generateKeyPairSync('ed25519');
  const keyB = crypto.generateKeyPairSync('ed25519');
  const pubA = keyA.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const pubB = keyB.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const ring: [string, string] = [pubA, pubB];

  const v1 = createDefaultManifest('2026-12-22T01:00:00Z');
  const signedV1 = await signSelectorManifest(v1, keyA.privateKey);
  const okV1 = await verifySelectorManifestWithKeyRing(signedV1.signed, ring);

  // Rotation key B signs newer manifest v2
  const v2 = createDefaultManifest('2026-12-22T02:00:00Z');
  v2.merchants.jd!.enabled = false; // kill-switch test
  const signedV2 = await signSelectorManifest(v2, keyB.privateKey);
  const okV2 = await verifySelectorManifestWithKeyRing(signedV2.signed, ring, {
    minIssuedAt: signedV1.signed.issued_at,
  });

  // Downgrade v1 rejected against v2
  const downgrade = await verifySelectorManifestWithKeyRing(signedV1.signed, ring, {
    minIssuedAt: signedV2.signed.issued_at,
  });

  // Tampered manifest rejected
  const tampered = structuredClone(signedV2.signed);
  tampered.merchants.airbnb!.selectors['subtotal'] = '.evil';
  const badTamper = await verifySelectorManifestWithKeyRing(tampered, ring);

  const ok =
    okV1.ok &&
    okV1.matchedKeyIndex === 0 &&
    okV2.ok &&
    okV2.matchedKeyIndex === 1 &&
    okV2.manifest.merchants.jd?.enabled === false &&
    !downgrade.ok &&
    downgrade.reason === 'downgrade_rejected' &&
    !badTamper.ok &&
    badTamper.reason === 'invalid_signature';

  record(
    'ed25519-manifest-drill',
    ok,
    `v1Key=${okV1.ok ? okV1.matchedKeyIndex : 'err'}, v2Key=${okV2.ok ? okV2.matchedKeyIndex : 'err'}, downgrade=${downgrade.ok ? 'allowed' : downgrade.reason}, tamper=${badTamper.ok ? 'allowed' : badTamper.reason}`,
  );
}

async function main(): Promise<void> {
  runNpm(['run', 'typecheck'], 'typecheck');
  runNpm(['run', 'build'], 'build');
  runNpm(['test'], 'test');
  runNpm(['run', 'zip:chrome', '-w', 'extension'], 'zip:chrome');
  runNpm(['run', 'zip:firefox', '-w', 'extension'], 'zip:firefox');
  runNpm(['run', 'zip:safari', '-w', 'extension'], 'zip:safari');

  checkBundleSizes();
  scanBuiltOutputs();
  checkLocaleParity();
  checkFixturesPii();
  checkCompanionSwPrecache();
  checkNoOcrWasmInExtension();
  checkIndexWeb();
  checkRequiredDocsAndMigrations();
  checkHostPermissions15();
  checkSafariManifest();
  checkBackgroundServiceWorkerBoot();
  checkZeroPaymentSdks();
  await runManifestCryptoDrill();
  await runSupporterTokenDrill();

  const failed = results.filter((r) => !r.ok);
  console.log('\n=== v1.0 Release Check Summary ===');
  console.log(`Passed: ${results.length - failed.length}/${results.length}`);
  if (failed.length > 0) {
    for (const f of failed) {
      console.error(`  - ${f.name}: ${f.detail}`);
    }
    process.exit(1);
  }
  console.log('RELEASE CHECK: PASS');
}

void main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
