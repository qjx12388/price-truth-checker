import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MVP_HOST_PERMISSIONS } from '../wxt.config.js';

const ROOT = path.resolve(__dirname, '../..');

function collectSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('i18n key parity & static compliance ban-list', () => {
  it('en and zh_CN _locales/messages.json have 100% identical non-empty key sets', () => {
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
    expect(zhKeys).toEqual(enKeys);

    for (const key of enKeys) {
      expect(en[key]?.message.trim().length).toBeGreaterThan(0);
      expect(zh[key]?.message.trim().length).toBeGreaterThan(0);
    }

    // Verify all t(locale, '...') keys used in App.tsx exist in locale catalog
    const appSrc = fs.readFileSync(
      path.join(ROOT, 'extension/entrypoints/sidepanel/App.tsx'),
      'utf8',
    );
    const matches = [...appSrc.matchAll(/t\(locale,\s*'([^']+)'\)/g)];
    expect(matches.length).toBeGreaterThan(20);
    for (const m of matches) {
      expect(en[m[1]!]).toBeDefined();
    }
  });

  it('contains zero banned anti-patterns in runtime source and restricts host_permissions', () => {
    const bannedPatterns = [
      /eval\s*\(/,
      /new\s+Function\b/,
      /<all_urls>/,
      /\baff_id\b/,
      /\butm_source\b/,
      /\bunion_id\b/,
      /\bpuppeteer\b/i,
      /\bplaywright\b/i,
    ];

    const files = [
      ...collectSourceFiles(path.join(ROOT, 'shared/src')),
      ...collectSourceFiles(path.join(ROOT, 'extension/src')),
      ...collectSourceFiles(path.join(ROOT, 'extension/entrypoints')),
      ...collectSourceFiles(path.join(ROOT, 'worker/src')),
      ...collectSourceFiles(path.join(ROOT, 'companion/src')),
    ];
    expect(files.length).toBeGreaterThan(10);

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const isCanonicalizer = file.endsWith(
        path.join('shared', 'src', 'canonicalizer.ts'),
      );
      // Strip ONLY the explicit read-only param-removal denylist when auditing canonicalizer.ts
      const auditedContent = isCanonicalizer
        ? content.replace(
            /const TRACKING_PARAM_EXACT = new Set\(\[[\s\S]*?\]\);/,
            '',
          )
        : content;
      for (const re of bannedPatterns) {
        expect(
          re.test(auditedContent),
          `Banned pattern ${re} matched in ${file}`,
        ).toBe(false);
      }
    }

    expect(MVP_HOST_PERMISSIONS.some((p) => p.includes('all_urls'))).toBe(false);
    expect(MVP_HOST_PERMISSIONS).toContain('*://*.airbnb.com/*');
    expect(MVP_HOST_PERMISSIONS).toContain('*://*.instacart.com/*');
    expect(MVP_HOST_PERMISSIONS).toContain('*://*.doordash.com/*');
    expect(MVP_HOST_PERMISSIONS).toContain('*://*.ticketmaster.com/*');
    expect(MVP_HOST_PERMISSIONS).toContain('*://item.jd.com/*');
    expect(MVP_HOST_PERMISSIONS).toContain('*://flights.ctrip.com/*');
    expect(MVP_HOST_PERMISSIONS).toContain('*://*.temu.com/*');
    expect(MVP_HOST_PERMISSIONS).toContain('*://*.bestbuy.com/*');
  });
});
