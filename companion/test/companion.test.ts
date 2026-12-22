import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildProofCardData,
  renderProofCardMarkdown,
  renderProofCardPng,
} from '@price-truth-checker/shared';
import { EN_CATALOG, ZH_CATALOG } from '../src/i18n.js';
import {
  buildCompanionProofCardInput,
  parseMobileQuote,
  parseShareTargetSearch,
} from '../src/parser.js';

describe('companion — FR-09 offline mobile-flow parser & proof card', () => {
  it('EN and zh-CN catalogs have 100% key parity and non-empty strings', () => {
    const enKeys = Object.keys(EN_CATALOG).sort();
    const zhKeys = Object.keys(ZH_CATALOG).sort();
    expect(zhKeys).toEqual(enKeys);
    for (const key of enKeys) {
      expect(EN_CATALOG[key as keyof typeof EN_CATALOG].trim().length).toBeGreaterThan(0);
      expect(ZH_CATALOG[key as keyof typeof ZH_CATALOG].trim().length).toBeGreaterThan(0);
    }
  });

  it('manifest.webmanifest declares share_target and stays offline/self-contained', () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.resolve(__dirname, '../public/manifest.webmanifest'),
        'utf8',
      ),
    ) as {
      display: string;
      share_target: { action: string; method: string; params: Record<string, string> };
    };
    expect(manifest.display).toBe('standalone');
    expect(manifest.share_target.method).toBe('GET');
    expect(manifest.share_target.params).toEqual({
      title: 'title',
      text: 'text',
      url: 'url',
    });

    const headers = fs.readFileSync(
      path.resolve(__dirname, '../public/_headers'),
      'utf8',
    );
    expect(headers).toContain("connect-src 'self'");
    expect(headers).toContain("worker-src 'self'");
    expect(headers).toContain("default-src 'self'");
    expect(headers).not.toMatch(/connect-src[^;]*https?:/i);
  });

  it('parses Cainiao (CN-PL-056) base freight vs packaging/insurance/overweight surcharges accurately', async () => {
    const text =
      '菜鸟寄件 首重基础运费 ¥12.00 包装费 ¥5.00 保价费 ¥3.00 续重费 ¥4.00 实付 ¥24.00 下载App新客立减';
    const parsed = parseMobileQuote(text);

    expect(parsed.merchant).toBe('cainiao');
    expect(parsed.currency).toBe('CNY');
    expect(parsed.baseMinor).toBe(1200);
    expect(parsed.mandatoryFeesMinor).toBe(1200); // 500 + 300 + 400 (no double-count of base freight!)
    expect(parsed.allInMinor).toBe(2400);
    expect(parsed.feeRatioBps).toBe(10000); // 100.0%
    expect(parsed.promoCues.length).toBeGreaterThan(0);

    const input = await buildCompanionProofCardInput({
      locale: 'zh-CN',
      primary: parsed,
      itemLabel: '菜鸟寄件包裹',
      regionBucket: 'CN-SH',
      redactions: {
        maskSku: true,
        maskDateAndRoute: false,
        maskStoreName: false,
        maskRegion: false,
      },
      capturedAtIso: '2026-12-22T06:00:00.000Z',
    });
    const card = await buildProofCardData(input);
    expect(card.merchantDisplayName).toContain('菜鸟');
    const md = renderProofCardMarkdown(card);
    expect(md).toContain('+¥12.00');
    expect(md).toContain('12315');
    const png = await renderProofCardPng(card, 'landscape');
    expect(Array.from(png.bytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });

  it('parses Ctrip vs Umetrip quotes, JD App URLs with tracking stripped, Airbnb & DoorDash tips', async () => {
    const share = parseShareTargetSearch(
      '?title=JD+Order&text=PLUS+%E4%BC%9A%E5%91%98+%C2%A5352.00&url=https%3A%2F%2Fitem.jd.com%2F10008899.html%3Futm_source%3Dapp%26union_id%3D99',
    );
    expect(share.cleanUrl).toBe('https://item.jd.com/10008899.html');
    const jdParsed = parseMobileQuote(share.combinedText);
    expect(jdParsed.merchant).toBe('jd');
    expect(jdParsed.tierFlag).toBe('member_paid');
    expect(jdParsed.allInMinor).toBe(35200);
    expect(jdParsed.skuOrRouteHint).toBe('10008899');

    const ctripA = parseMobileQuote(
      '携程机票 CA1234 SHA→PEK 2026-12-24 票价 ¥720.00 机建燃油 ¥100.00 航空意外险 ¥40.00 实付 ¥860.00',
    );
    const umetripB = parseMobileQuote(
      '航旅纵横 官方直连 CA1234 SHA→PEK 2026-12-24 票价 ¥500.00 机建燃油 ¥100.00 合计 ¥600.00',
    );
    expect(ctripA.optionalAddonMinor).toBe(4000);
    expect(ctripA.allInMinor).toBe(82000); // ¥860 - ¥40 optional insurance
    expect(umetripB.allInMinor).toBe(60000);
    expect(ctripA.allInMinor - umetripB.allInMinor).toBe(22000);

    const dd = parseMobileQuote(
      'DoorDash Subtotal $25.00 Delivery fee $2.99 Service fee $3.75 Regulatory fee $2.50 Tax $2.26 Tip $5.00 Total $41.50',
    );
    expect(dd.merchant).toBe('doordash');
    expect(dd.optionalTipMinor).toBe(500);
    expect(dd.mandatoryFeesMinor).toBe(924); // 299 + 375 + 250
    expect(dd.allInMinor).toBe(3650); // $41.50 - $5.00 tip

    const abnb = parseMobileQuote(
      'Airbnb nightly $248.00 cleaning fee $165.00 service fee $62.00 tax $40.00 total $515.00',
    );
    expect(abnb.merchant).toBe('airbnb');
    expect(abnb.allInMinor).toBe(51500);
    expect(abnb.mandatoryFeesMinor).toBe(22700);
  });
});
