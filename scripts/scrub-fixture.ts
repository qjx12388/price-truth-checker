import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export interface PiiFinding {
  rule: string;
  match: string;
}

const PII_RULES: ReadonlyArray<{ name: string; pattern: RegExp; replacement: string }> = [
  {
    name: 'script_tag',
    pattern: /<script\b[^>]*>[\s\S]*?<\/script>/gi,
    replacement: '',
  },
  {
    name: 'email',
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[redacted-email]',
  },
  {
    name: 'phone_us_cn',
    pattern: /(?<!\d)(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}(?!\d)|(?<!\d)(?:\+?86[-.\s]?)?1[3-9]\d{9}(?!\d)/g,
    replacement: '[redacted-phone]',
  },
  {
    name: 'jwt_token',
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    replacement: '[redacted-jwt]',
  },
  {
    name: 'bearer_token',
    pattern: /\bBearer\s+[A-Za-z0-9._-]{16,}\b/gi,
    replacement: 'Bearer [redacted-token]',
  },
  {
    name: 'cookie_header',
    pattern: /\b(?:set-cookie|cookie)\s*[:=]\s*[^\r\n;"'<]+/gi,
    replacement: '[redacted-cookie]',
  },
  {
    name: 'csrf_or_session_attr',
    pattern: /\b(?:csrf[-_]?token|session[-_]?id|xsrf[-_]?token|auth[-_]?token)\s*[:=]\s*["']?[A-Za-z0-9._-]{8,}["']?/gi,
    replacement: '[redacted-session-token]',
  },
  {
    name: 'order_id',
    pattern: /\b(?:order[-_\s]?(?:id|no|number)|订单号)\s*[:#：]?\s*[A-Z0-9-]{8,}\b/gi,
    replacement: '[redacted-order-id]',
  },
];

export function scanHtmlForPii(html: string): PiiFinding[] {
  const findings: PiiFinding[] = [];
  for (const rule of PII_RULES) {
    const flags = rule.pattern.flags.includes('g')
      ? rule.pattern.flags
      : `${rule.pattern.flags}g`;
    const re = new RegExp(rule.pattern.source, flags);
    let match: RegExpExecArray | null;
    while ((match = re.exec(html)) !== null) {
      findings.push({ rule: rule.name, match: match[0].slice(0, 64) });
    }
  }
  return findings;
}

export function scrubFixtureHtml(html: string): string {
  let cleaned = html.replace(/<!--[\s\S]*?-->/g, '');
  for (const rule of PII_RULES) {
    cleaned = cleaned.replace(rule.pattern, rule.replacement);
  }
  // Strip tracking query params inside href/src attributes
  cleaned = cleaned.replace(
    /((?:href|src)=["']https?:\/\/[^"'?#]+)\?[^"']*(["'])/gi,
    '$1$2',
  );
  return cleaned;
}

function collectHtmlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectHtmlFiles(full));
    } else if (entry.name.endsWith('.html')) {
      out.push(full);
    }
  }
  return out.sort();
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(
      'Usage:\n  node --experimental-strip-types scripts/scrub-fixture.ts --scan [fixtures_dir]\n  node --experimental-strip-types scripts/scrub-fixture.ts <input.html> [output.html]',
    );
    process.exit(0);
  }
  if (args.includes('--scan')) {
    const fixturesDir = path.resolve(
      args[args.indexOf('--scan') + 1] || 'fixtures',
    );
    const files = collectHtmlFiles(fixturesDir);
    let failed = 0;
    for (const file of files) {
      const html = fs.readFileSync(file, 'utf8');
      const findings = scanHtmlForPii(html);
      if (findings.length > 0) {
        failed += 1;
        console.error(`PII FINDING in ${path.relative(process.cwd(), file)}:`, findings);
      }
    }
    if (failed > 0) {
      console.error(`Fixture PII scan FAILED: ${failed}/${files.length} files flagged.`);
      process.exit(1);
    }
    console.log(`Fixture PII scan PASS: ${files.length}/${files.length} clean.`);
    return;
  }

  const inputPath = args[0];
  const outputPath = args[1];
  if (!inputPath) {
    console.error(
      'Usage:\n  node --experimental-strip-types scripts/scrub-fixture.ts --scan [fixtures_dir]\n  node --experimental-strip-types scripts/scrub-fixture.ts <input.html> [output.html]',
    );
    process.exit(1);
  }
  const raw = fs.readFileSync(path.resolve(inputPath), 'utf8');
  const scrubbed = scrubFixtureHtml(raw);
  const remaining = scanHtmlForPii(scrubbed);
  if (remaining.length > 0) {
    console.error('Refusing output — unresolved findings remain:', remaining);
    process.exit(1);
  }
  if (outputPath) {
    fs.writeFileSync(path.resolve(outputPath), scrubbed, 'utf8');
  } else {
    process.stdout.write(scrubbed);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}
