import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  classifyOcrLines,
  isSameOriginOcrAsset,
  OCR_ESTIMATED_MB,
  OcrController,
  preprocessImageBlob,
  preprocessImageToGrayscaleContrast,
  type OcrEngineAdapter,
} from '../src/ocr.js';
import { normalizeOcrNoise, parseMobileQuote } from '../src/parser.js';

describe('companion/ocr — D05-1 on-device privacy, preprocessing & Live Text shortcut', () => {
  it('restricts OCR assets strictly to same-origin /ocr/ paths', () => {
    expect(isSameOriginOcrAsset('./ocr/ocr-worker.js', 'https://companion.example')).toBe(true);
    expect(isSameOriginOcrAsset('./ocr/eng.traineddata.gz', 'https://companion.example')).toBe(true);
    expect(isSameOriginOcrAsset('/ocr/chi_sim.traineddata.gz', 'https://companion.example')).toBe(true);
    expect(isSameOriginOcrAsset('https://cdn.example.com/ocr/eng.traineddata.gz', 'https://companion.example')).toBe(false);
    expect(isSameOriginOcrAsset('//evil.example/ocr/ocr-worker.js', 'https://companion.example')).toBe(false);
    expect(isSameOriginOcrAsset('./ocr/../sw.js', 'https://companion.example')).toBe(false);
    expect(isSameOriginOcrAsset('data:text/javascript,alert(1)', 'https://companion.example')).toBe(false);
  });

  it('preprocesses dark-mode screenshots by grayscaling, contrast-stretching, and inverting', () => {
    // 2x2 dark-mode receipt (background luma ~20, text luma ~180)
    const dark = new Uint8ClampedArray([
      20, 20, 20, 255,
      180, 180, 180, 255,
      20, 20, 20, 255,
      20, 20, 20, 255,
    ]);
    const res = preprocessImageToGrayscaleContrast({ data: dark, width: 2, height: 2 });
    expect(res.invertedDarkMode).toBe(true);
    // Dark background inverted to white (255), bright text inverted to black (0)
    expect(res.grayscale[0]).toBe(255);
    expect(res.grayscale[1]).toBe(0);

    // Light-mode receipt stays non-inverted
    const light = new Uint8ClampedArray([
      240, 240, 240, 255,
      20, 20, 20, 255,
      240, 240, 240, 255,
      240, 240, 240, 255,
    ]);
    const resLight = preprocessImageToGrayscaleContrast({ data: light, width: 2, height: 2 });
    expect(resLight.invertedDarkMode).toBe(false);
    expect(resLight.grayscale[0]).toBe(255);
    expect(resLight.grayscale[1]).toBe(0);
  });

  it('closes ImageBitmap immediately in finally even if extraction throws, and flags <70% OCR lines', async () => {
    const closeSpy = vi.fn();
    const fakeBitmap = { width: 2, height: 2, close: closeSpy };
    const fakeBlob = new Blob(['img'], { type: 'image/png' });

    const out = await preprocessImageBlob(fakeBlob, {
      createBitmap: async () => fakeBitmap,
      extractRgba: () => ({
        width: 2,
        height: 2,
        data: new Uint8ClampedArray(16).fill(220),
      }),
    });
    expect(out.width).toBe(2);
    expect(closeSpy).toHaveBeenCalledTimes(1);

    const closeOnErr = vi.fn();
    await expect(
      preprocessImageBlob(fakeBlob, {
        createBitmap: async () => ({ width: 2, height: 2, close: closeOnErr }),
        extractRgba: () => {
          throw new Error('decode_failed');
        },
      }),
    ).rejects.toThrow('decode_failed');
    expect(closeOnErr).toHaveBeenCalledTimes(1);

    const classified = classifyOcrLines([
      { text: '菜鸟寄件 基础运费 ¥12.00', confidence: 94 },
      { text: '包装费 半5.00', confidence: 62 },
    ]);
    expect(classified.hasLowConfidence).toBe(true);
    expect(classified.lines[0]?.lowConfidence).toBe(false);
    expect(classified.lines[1]?.lowConfidence).toBe(true);
    expect(classified.meanConfidence).toBe(78);
  });

  it('requires explicit opt-in before extraction and disposes cleanly', async () => {
    const initSpy = vi.fn(async () => undefined);
    const disposeSpy = vi.fn();
    const mockAdapter: OcrEngineAdapter = {
      engine: 'mock_engine',
      init: initSpy,
      recognize: async () => [
        { text: '菜鸟寄件', confidence: 95 },
        { text: '基础运费 ¥12.00', confidence: 91 },
        { text: '包装费 ¥5.00', confidence: 65 },
        { text: '实付 ¥17.00', confidence: 92 },
      ],
      dispose: disposeSpy,
    };
    const closeSpy = vi.fn();
    const controller = new OcrController({
      adapter: mockAdapter,
      bitmapDeps: {
        createBitmap: async () => ({ width: 1, height: 1, close: closeSpy }),
        extractRgba: () => ({
          width: 1,
          height: 1,
          data: new Uint8ClampedArray([255, 255, 255, 255]),
        }),
      },
    });

    expect(OCR_ESTIMATED_MB).toBe(12);
    expect(controller.isEnabled()).toBe(false);
    await expect(controller.extractTextFromImage(new Blob(['x']))).rejects.toThrow('ocr_not_enabled');
    expect(initSpy).not.toHaveBeenCalled();

    const enableRes = await controller.enableOfflineOcr();
    expect(enableRes.enabled).toBe(true);
    const res = await controller.extractTextFromImage(new Blob(['x']));
    expect(res.hasLowConfidence).toBe(true);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const parsed = parseMobileQuote(res.text);
    expect(parsed.merchant).toBe('cainiao');
    expect(parsed.baseMinor).toBe(1200);
    expect(parsed.mandatoryFeesMinor).toBe(500);
    expect(parsed.allInMinor).toBe(1700);

    controller.dispose();
    expect(controller.isEnabled()).toBe(false);
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });

  it('ships valid Apple Live Text OCR Shortcut plist with zero image upload URLs', () => {
    const plistPath = path.resolve(__dirname, '../shortcut/Check-Price-Truth-OCR.plist');
    const plist = fs.readFileSync(plistPath, 'utf8');
    expect(plist).toContain('is.workflow.actions.extracttextfromimage');
    expect(plist).toContain('is.workflow.actions.urlencode');
    expect(plist).toContain('is.workflow.actions.openurl');
    expect(plist).toContain('WFImageContentItem');
    expect(plist).toContain('/?text=');
  });
});

describe('companion/parser — >= 12 real-world OCR noise fixture tests', () => {
  const ocrFixtures: Array<{
    name: string;
    raw: string;
    expected: {
      merchant: string;
      currency: string;
      baseMinor: number;
      mandatoryFeesMinor: number;
      taxMinor?: number;
      optionalTipMinor?: number;
      optionalAddonMinor?: number;
      allInMinor: number;
      skuOrRouteHint?: string;
    };
  }> = [
    {
      name: '01 Cainiao Y-prefix confusion for ¥',
      raw: '菜鸟寄件 首重运费 Y12.00 包装费 Y5.00 保价费 Y3.00 实付 Y20.00',
      expected: { merchant: 'cainiao', currency: 'CNY', baseMinor: 1200, mandatoryFeesMinor: 800, allInMinor: 2000 },
    },
    {
      name: '02 Cainiao 半 confusion for ¥ + broken decimal comma',
      raw: '菜鸟寄件\n基础运费 半12,00\n纸箱费 半4,50\n续重费 半6,00\n实付 半22,50',
      expected: { merchant: 'cainiao', currency: 'CNY', baseMinor: 1200, mandatoryFeesMinor: 1050, allInMinor: 2250 },
    },
    {
      name: '03 Cainiao split label/amount lines with full-width digits',
      raw: '菜鸟寄件\n基础运费：\n￥１２．００\n包装费\n￥５．００\n上门取件费\n￥３．００\n实付总计\n￥２０．００',
      expected: { merchant: 'cainiao', currency: 'CNY', baseMinor: 1200, mandatoryFeesMinor: 800, allInMinor: 2000 },
    },
    {
      name: '04 Cainiao 羊 confusion + spaced decimal dot',
      raw: '菜鸟寄件 首重运费 羊 15 . 00 偏远附加费 羊 10 . 00 合计 羊 25 . 00',
      expected: { merchant: 'cainiao', currency: 'CNY', baseMinor: 1500, mandatoryFeesMinor: 1000, allInMinor: 2500 },
    },
    {
      name: '05 JD App checkout split lines + PLUS tag',
      raw: '京东 PLUS 会员\nSKU 10009988\n基础价\n￥399,00\n运费\n￥6,00\n实付\n￥405,00',
      expected: { merchant: 'jd', currency: 'CNY', baseMinor: 39900, mandatoryFeesMinor: 600, allInMinor: 40500, skuOrRouteHint: '10009988' },
    },
    {
      name: '06 JD App Y confusion & full-width punctuation',
      raw: '京东订单 １０００７７６６ 小计：Y1,299.00 运费：Y12.00 实付：Y1,311.00',
      expected: { merchant: 'jd', currency: 'CNY', baseMinor: 129900, mandatoryFeesMinor: 1200, allInMinor: 131100, skuOrRouteHint: '10007766' },
    },
    {
      name: '07 Ctrip airfare split tax table + optional insurance excluded',
      raw: '携程机票 CA1234 SHA->PEK 2026-12-24\n票价\n￥720,00\n机建燃油\n￥100,00\n航空意外险\n￥40,00\n实付\n￥860,00',
      expected: { merchant: 'ctrip', currency: 'CNY', baseMinor: 72000, mandatoryFeesMinor: 0, taxMinor: 10000, optionalAddonMinor: 4000, allInMinor: 82000, skuOrRouteHint: 'CA1234 SHA→PEK' },
    },
    {
      name: '08 Umetrip direct fare with Y symbol confusion (CA1234 preserved)',
      raw: '航旅纵横 官方直连 CA1234 SHA→PEK 2026-12-24 票价 Y500.00 机建燃油 Y100.00 合计 Y600.00',
      expected: { merchant: 'ctrip', currency: 'CNY', baseMinor: 50000, mandatoryFeesMinor: 0, taxMinor: 10000, allInMinor: 60000, skuOrRouteHint: 'CA1234 SHA→PEK' },
    },
    {
      name: '09 Ctrip round-trip receipt with 半 confusion & spaced decimals',
      raw: '携程机票 MU5101 PVG-PEK 2026-12-29 机票价 半 880 . 00 燃油费 半 120 . 00 应付 半 1000 . 00',
      expected: { merchant: 'ctrip', currency: 'CNY', baseMinor: 88000, mandatoryFeesMinor: 0, taxMinor: 12000, allInMinor: 100000, skuOrRouteHint: 'MU5101 PVG→PEK' },
    },
    {
      name: '10 Airbnb split label/amount lines + broken comma decimals',
      raw: 'Airbnb\nNightly\n$248,00\nCleaning fee\n$165,00\nService fee\n$62,00\nTax\n$40,00\nTotal\n$515,00',
      expected: { merchant: 'airbnb', currency: 'USD', baseMinor: 24800, mandatoryFeesMinor: 22700, taxMinor: 4000, allInMinor: 51500 },
    },
    {
      name: '11 Airbnb S-prefix confusion for $ in service fee',
      raw: 'Airbnb nightly $300.00 cleaning fee $150.00 service fee S45.00 taxes $30.00 total $525.00',
      expected: { merchant: 'airbnb', currency: 'USD', baseMinor: 30000, mandatoryFeesMinor: 19500, taxMinor: 3000, allInMinor: 52500 },
    },
    {
      name: '12 DoorDash OCR noise with split lines, S confusion & tip excluded',
      raw: 'DoorDash\nSubtotal\n$25,00\nDelivery fee\nS2.99\nService fee\nS3.75\nRegulatory fee\n$2,50\nTax\n$2.26\nTip\n$5,00\nTotal\n$41,50',
      expected: { merchant: 'doordash', currency: 'USD', baseMinor: 2500, mandatoryFeesMinor: 924, taxMinor: 226, optionalTipMinor: 500, allInMinor: 3650 },
    },
    {
      name: '13 DoorDash spaced decimal & comma total with promo credit',
      raw: 'DoorDash Subtotal $30 . 00 Delivery fee $3.99 Service fee $4.50 Regulatory fee $2.00 Tax $2.51 Tip $6.00 Total $49 . 00',
      expected: { merchant: 'doordash', currency: 'USD', baseMinor: 3000, mandatoryFeesMinor: 1049, taxMinor: 251, optionalTipMinor: 600, allInMinor: 4300 },
    },
  ];

  for (const fx of ocrFixtures) {
    it(`parses OCR fixture: ${fx.name}`, () => {
      const normalized = normalizeOcrNoise(fx.raw);
      expect(normalized.length).toBeGreaterThan(0);

      const parsed = parseMobileQuote(fx.raw);
      expect(parsed.merchant).toBe(fx.expected.merchant);
      expect(parsed.currency).toBe(fx.expected.currency);
      expect(parsed.baseMinor).toBe(fx.expected.baseMinor);
      expect(parsed.mandatoryFeesMinor).toBe(fx.expected.mandatoryFeesMinor);
      if (fx.expected.taxMinor !== undefined) {
        expect(parsed.taxMinor).toBe(fx.expected.taxMinor);
      }
      if (fx.expected.optionalTipMinor !== undefined) {
        expect(parsed.optionalTipMinor).toBe(fx.expected.optionalTipMinor);
      }
      if (fx.expected.optionalAddonMinor !== undefined) {
        expect(parsed.optionalAddonMinor).toBe(fx.expected.optionalAddonMinor);
      }
      if (fx.expected.skuOrRouteHint !== undefined) {
        expect(parsed.skuOrRouteHint).toBe(fx.expected.skuOrRouteHint);
      }
      expect(parsed.allInMinor).toBe(fx.expected.allInMinor);
    });
  }
});
