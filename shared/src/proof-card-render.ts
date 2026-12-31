import { formatMoneyMinor } from './money.js';
import type { ProofCardData } from './types.js';

export type ProofCardLayout = 'landscape' | 'portrait';
export type ProofCardTheme = 'standard' | 'dark' | 'compact';

interface ThemePalette {
  background: string;
  boxBg: string;
  bannerBg: string;
  accentBar: string;
  titleColor: string;
  primaryText: string;
  mutedText: string;
  subtleText: string;
  baselineColor: string;
  deltaPosColor: string;
  deltaNegColor: string;
  promoColor: string;
  bgRgb: [number, number, number];
  boxRgb: [number, number, number];
  accentRgb: [number, number, number];
}

export const PROOF_CARD_THEMES: Record<ProofCardTheme, ThemePalette> = {
  standard: {
    background: '#0F172A',
    boxBg: '#1E293B',
    bannerBg: '#0B1220',
    accentBar: '#38BDF8',
    titleColor: '#F8FAFC',
    primaryText: '#E2E8F0',
    mutedText: '#CBD5E1',
    subtleText: '#94A3B8',
    baselineColor: '#34D399',
    deltaPosColor: '#F87171',
    deltaNegColor: '#34D399',
    promoColor: '#FDE68A',
    bgRgb: [15, 23, 42],
    boxRgb: [30, 41, 59],
    accentRgb: [56, 189, 248],
  },
  dark: {
    background: '#020617',
    boxBg: '#0F172A',
    bannerBg: '#090D16',
    accentBar: '#A78BFA',
    titleColor: '#F8FAFC',
    primaryText: '#E2E8F0',
    mutedText: '#CBD5E1',
    subtleText: '#94A3B8',
    baselineColor: '#2DD4BF',
    deltaPosColor: '#FB7185',
    deltaNegColor: '#2DD4BF',
    promoColor: '#FCD34D',
    bgRgb: [2, 6, 23],
    boxRgb: [15, 23, 42],
    accentRgb: [167, 139, 250],
  },
  compact: {
    background: '#111827',
    boxBg: '#1F2937',
    bannerBg: '#030712',
    accentBar: '#10B981',
    titleColor: '#F9FAFB',
    primaryText: '#F3F4F6',
    mutedText: '#D1D5DB',
    subtleText: '#9CA3AF',
    baselineColor: '#34D399',
    deltaPosColor: '#FCA5A5',
    deltaNegColor: '#6EE7B7',
    promoColor: '#FDE68A',
    bgRgb: [17, 24, 39],
    boxRgb: [31, 41, 55],
    accentRgb: [16, 185, 129],
  },
};

export interface ProofCardPreset {
  layout: ProofCardLayout;
  width: number;
  height: number;
  labelEn: string;
  labelZh: string;
  channels: string;
}

export const PROOF_CARD_PRESETS: Record<ProofCardLayout, ProofCardPreset> = {
  landscape: {
    layout: 'landscape',
    width: 1200,
    height: 675,
    labelEn: 'Landscape (1200×675)',
    labelZh: '横版 (1200×675)',
    channels: 'HN / Reddit / X / V2EX',
  },
  portrait: {
    layout: 'portrait',
    width: 1080,
    height: 1350,
    labelEn: 'Portrait (1080×1350)',
    labelZh: '竖版 (1080×1350)',
    channels: 'Xiaohongshu / Mobile',
  },
};

export interface ProofDrawOp {
  text: string;
  x: number;
  y: number;
  size: number;
  weight?: 'normal' | 'bold';
  color: string;
  align?: 'left' | 'right' | 'center';
}

export interface ProofCardRenderPlan {
  width: number;
  height: number;
  background: string;
  theme: ProofCardTheme;
  ops: ProofDrawOp[];
}

export function getLayoutDimensions(layout: ProofCardLayout): {
  width: number;
  height: number;
} {
  const preset = PROOF_CARD_PRESETS[layout];
  return { width: preset.width, height: preset.height };
}

/**
 * Build deterministic text/layout draw operations shared by extension, companion PWA, and tests.
 */
export function buildProofCardRenderPlan(
  card: ProofCardData,
  layout: ProofCardLayout = 'landscape',
  theme: ProofCardTheme = 'standard',
): ProofCardRenderPlan {
  const isZh = card.locale === 'zh-CN';
  const { width, height } = getLayoutDimensions(layout);
  const palette = PROOF_CARD_THEMES[theme];
  const isCompact = theme === 'compact';
  const pad = isCompact ? 36 : layout === 'portrait' ? 64 : 56;
  const colMid = Math.floor(width / 2);
  const scale = isCompact ? 0.88 : 1;
  const sz = (n: number) => Math.max(12, Math.round(n * scale));

  const ops: ProofDrawOp[] = [
    {
      text: isZh ? '价格真相核查卡 · Price Truth Checker' : 'Price Truth Proof Card',
      x: pad,
      y: pad + (isCompact ? 26 : 32),
      size: sz(layout === 'portrait' ? 36 : 30),
      weight: 'bold',
      color: palette.titleColor,
    },
    {
      text: `${card.merchantDisplayName}  |  ${card.sourceLabel}${theme !== 'standard' ? `  ·  ${theme.toUpperCase()}` : ''}`,
      x: pad,
      y: pad + (isCompact ? 58 : 72),
      size: sz(20),
      color: palette.subtleText,
    },
    {
      text: card.itemLabel.slice(0, isCompact ? 76 : 64),
      x: pad,
      y: pad + (isCompact ? 94 : 118),
      size: sz(24),
      weight: 'bold',
      color: palette.primaryText,
    },
    {
      text: `${isZh ? '标的' : 'ID'}: ${card.skuOrRouteDisplay}   ${isZh ? '日期' : 'Date'}: ${card.dateDisplay}   ${isZh ? '区域' : 'Region'}: ${card.regionDisplay}`,
      x: pad,
      y: pad + (isCompact ? 124 : 154),
      size: sz(17),
      color: palette.subtleText,
    },
    {
      text: card.baseline.label,
      x: pad + 24,
      y: pad + (isCompact ? 182 : 224),
      size: sz(22),
      weight: 'bold',
      color: palette.mutedText,
    },
    {
      text: formatMoneyMinor(card.baseline.allInMinor, card.currency),
      x: pad + 24,
      y: pad + (isCompact ? 228 : 278),
      size: sz(44),
      weight: 'bold',
      color: palette.baselineColor,
    },
    {
      text: `${isZh ? '基础价' : 'Base'}: ${formatMoneyMinor(card.baseline.baseMinor, card.currency)}`,
      x: pad + 24,
      y: pad + (isCompact ? 264 : 322),
      size: sz(18),
      color: palette.mutedText,
    },
    {
      text: `${isZh ? '必选费' : 'Fees'}: ${formatMoneyMinor(card.baseline.mandatoryFeesMinor, card.currency)}`,
      x: pad + 24,
      y: pad + (isCompact ? 290 : 354),
      size: sz(18),
      color: palette.mutedText,
    },
    {
      text: `${isZh ? '税费' : 'Tax'}: ${formatMoneyMinor(card.baseline.taxMinor, card.currency)}`,
      x: pad + 24,
      y: pad + (isCompact ? 316 : 386),
      size: sz(18),
      color: palette.mutedText,
    },
    {
      text: card.current.label,
      x: colMid + 24,
      y: pad + (isCompact ? 182 : 224),
      size: sz(22),
      weight: 'bold',
      color: palette.mutedText,
    },
    {
      text: formatMoneyMinor(card.current.allInMinor, card.currency),
      x: colMid + 24,
      y: pad + (isCompact ? 228 : 278),
      size: sz(44),
      weight: 'bold',
      color: card.deltaMinor > 0 ? palette.deltaPosColor : palette.deltaNegColor,
    },
    {
      text: `${isZh ? '基础价' : 'Base'}: ${formatMoneyMinor(card.current.baseMinor, card.currency)}`,
      x: colMid + 24,
      y: pad + (isCompact ? 264 : 322),
      size: sz(18),
      color: palette.mutedText,
    },
    {
      text: `${isZh ? '必选费' : 'Fees'}: ${formatMoneyMinor(card.current.mandatoryFeesMinor, card.currency)}`,
      x: colMid + 24,
      y: pad + (isCompact ? 290 : 354),
      size: sz(18),
      color: palette.mutedText,
    },
    {
      text: `${isZh ? '税费' : 'Tax'}: ${formatMoneyMinor(card.current.taxMinor, card.currency)}`,
      x: colMid + 24,
      y: pad + (isCompact ? 316 : 386),
      size: sz(18),
      color: palette.mutedText,
    },
    {
      text: `${isZh ? '差额 Delta' : 'Observed Delta'}: ${card.deltaFormatted} (${card.deltaPctFormatted})`,
      x: colMid,
      y: pad + (isCompact ? 390 : 474),
      size: sz(32),
      weight: 'bold',
      color: card.deltaMinor > 0 ? '#FCA5A5' : '#6EE7B7',
      align: 'center',
    },
    {
      text: `UTC: ${card.capturedAtIso}  |  key: ${card.parityKeyPrefix}  |  v${card.extensionVersion}`,
      x: pad,
      y: height - pad - 54,
      size: sz(15),
      color: palette.subtleText,
    },
    {
      text: `SHA-256: ${card.sha256Digest}`,
      x: pad,
      y: height - pad - 30,
      size: sz(14),
      color: '#64748B',
    },
    {
      text: card.disclaimer,
      x: pad,
      y: height - pad - 6,
      size: sz(14),
      color: palette.subtleText,
    },
  ];

  let extraY = isCompact
    ? pad + 440
    : layout === 'portrait'
      ? pad + 560
      : pad + 520;
  if (card.promoPromise) {
    ops.push({
      text: `${isZh ? '促销承诺' : 'Promo Promise'}: ${card.promoPromise.text.slice(0, isCompact ? 96 : 72)}`,
      x: pad,
      y: extraY,
      size: sz(18),
      color: palette.promoColor,
    });
    extraY += isCompact ? 22 : 28;
  }

  if (card.policyNotes && card.policyNotes.length > 0) {
    const maxNotes = isCompact
      ? layout === 'portrait'
        ? 10
        : 4
      : layout === 'portrait'
        ? 6
        : 2;
    for (const note of card.policyNotes.slice(0, maxNotes)) {
      if (extraY >= height - pad - 76) break;
      ops.push({
        text: `• ${note.slice(0, isCompact ? 110 : 88)}`,
        x: pad,
        y: extraY,
        size: sz(15),
        color: palette.mutedText,
      });
      extraY += isCompact ? 19 : 22;
    }
  }

  return {
    width,
    height,
    background: palette.background,
    theme,
    ops,
  };
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

const ADLER_MOD = 65521;
const ADLER_NMAX = 5552;

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = (CRC32_TABLE[(c ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  let i = 0;
  const len = bytes.length;
  while (i < len) {
    const end = Math.min(i + ADLER_NMAX, len);
    for (; i < end; i += 1) {
      s1 += bytes[i] ?? 0;
      s2 += s1;
    }
    s1 %= ADLER_MOD;
    s2 %= ADLER_MOD;
  }
  return ((s2 << 16) | s1) >>> 0;
}

function writeU32BE(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = (value >>> 24) & 0xff;
  buf[offset + 1] = (value >>> 16) & 0xff;
  buf[offset + 2] = (value >>> 8) & 0xff;
  buf[offset + 3] = value & 0xff;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeU32BE(chunk, 0, data.length);
  for (let i = 0; i < 4; i += 1) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crcInput = chunk.subarray(4, 8 + data.length);
  writeU32BE(chunk, 8 + data.length, crc32(crcInput));
  return chunk;
}

/**
 * Pure TypeScript PNG encoder (stored DEFLATE blocks, zero native dependencies).
 * Used as fallback when OffscreenCanvas / HTMLCanvasElement is unavailable (e.g. Node 22 tests).
 */
export function encodeSolidCardPng(
  width: number,
  height: number,
  accentRgb: [number, number, number] = [248, 113, 113],
  bgRgb: [number, number, number] = [15, 23, 42],
  boxRgb: [number, number, number] = [30, 41, 59],
): Uint8Array {
  const stride = 1 + width * 3;
  const raw = new Uint8Array(stride * height);
  const topBarRow = new Uint8Array(stride);
  const bgRow = new Uint8Array(stride);
  const cardBandRow = new Uint8Array(stride);
  for (let x = 0; x < width; x += 1) {
    const px = 1 + x * 3;
    topBarRow[px] = accentRgb[0];
    topBarRow[px + 1] = accentRgb[1];
    topBarRow[px + 2] = accentRgb[2];
    bgRow[px] = bgRgb[0];
    bgRow[px + 1] = bgRgb[1];
    bgRow[px + 2] = bgRgb[2];
    const rgb = x > 48 && x < width - 48 ? boxRgb : bgRgb;
    cardBandRow[px] = rgb[0];
    cardBandRow[px + 1] = rgb[1];
    cardBandRow[px + 2] = rgb[2];
  }
  for (let y = 0; y < height; y += 1) {
    const template =
      y < 12 ? topBarRow : y > 180 && y < height - 160 ? cardBandRow : bgRow;
    raw.set(template, y * stride);
  }

  const maxBlock = 65535;
  const numBlocks = Math.ceil(raw.length / maxBlock);
  const zlibParts: Uint8Array[] = [new Uint8Array([0x78, 0x01])];
  for (let i = 0; i < numBlocks; i += 1) {
    const start = i * maxBlock;
    const end = Math.min(raw.length, start + maxBlock);
    const len = end - start;
    const bfinal = i === numBlocks - 1 ? 1 : 0;
    const header = new Uint8Array(5);
    header[0] = bfinal;
    header[1] = len & 0xff;
    header[2] = (len >>> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    header[3] = nlen & 0xff;
    header[4] = (nlen >>> 8) & 0xff;
    zlibParts.push(header);
    zlibParts.push(raw.subarray(start, end));
  }
  const adlerBytes = new Uint8Array(4);
  writeU32BE(adlerBytes, 0, adler32(raw));
  zlibParts.push(adlerBytes);

  const zlibLen = zlibParts.reduce((s, p) => s + p.length, 0);
  const idatData = new Uint8Array(zlibLen);
  let pos = 0;
  for (const part of zlibParts) {
    idatData.set(part, pos);
    pos += part.length;
  }

  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, width);
  writeU32BE(ihdr, 4, height);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makePngChunk('IHDR', ihdr);
  const idatChunk = makePngChunk('IDAT', idatData);
  const iendChunk = makePngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let outPos = 0;
  for (const part of [signature, ihdrChunk, idatChunk, iendChunk]) {
    out.set(part, outPos);
    outPos += part.length;
  }
  return out;
}

const FONT_STACK =
  '"Inter", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif';

interface Canvas2DLike {
  fillStyle: string;
  font: string;
  textAlign: 'left' | 'right' | 'center';
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
}

function drawPlanToContext(ctx: Canvas2DLike, plan: ProofCardRenderPlan): void {
  const palette = PROOF_CARD_THEMES[plan.theme];
  const isCompact = plan.theme === 'compact';
  ctx.fillStyle = plan.background;
  ctx.fillRect(0, 0, plan.width, plan.height);

  ctx.fillStyle = palette.accentBar;
  ctx.fillRect(0, 0, plan.width, 8);

  const pad = isCompact ? 36 : plan.width === 1080 ? 64 : 56;
  const gap = isCompact ? 16 : 24;
  const boxW = Math.floor((plan.width - pad * 2 - gap) / 2);
  ctx.fillStyle = palette.boxBg;
  ctx.fillRect(pad, pad + (isCompact ? 150 : 186), boxW, isCompact ? 190 : 230);
  ctx.fillRect(
    pad + boxW + gap,
    pad + (isCompact ? 150 : 186),
    boxW,
    isCompact ? 190 : 230,
  );

  ctx.fillStyle = palette.bannerBg;
  ctx.fillRect(pad, pad + (isCompact ? 356 : 432), plan.width - pad * 2, isCompact ? 52 : 64);

  for (const op of plan.ops) {
    ctx.font = `${op.weight === 'bold' ? '700' : '400'} ${op.size}px ${FONT_STACK}`;
    ctx.fillStyle = op.color;
    ctx.textAlign = op.align ?? 'left';
    ctx.fillText(op.text, op.x, op.y);
  }
}

export async function renderProofCardPng(
  card: ProofCardData,
  layout: ProofCardLayout = 'landscape',
  theme: ProofCardTheme = 'standard',
): Promise<{ bytes: Uint8Array; plan: ProofCardRenderPlan }> {
  const plan = buildProofCardRenderPlan(card, layout, theme);
  const { width, height } = plan;

  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawPlanToContext(ctx as unknown as Canvas2DLike, plan);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const buf = new Uint8Array(await blob.arrayBuffer());
      return { bytes: buf, plan };
    }
  }

  if (
    typeof document !== 'undefined' &&
    typeof document.createElement === 'function'
  ) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawPlanToContext(ctx as unknown as Canvas2DLike, plan);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
      );
      if (blob) {
        return { bytes: new Uint8Array(await blob.arrayBuffer()), plan };
      }
    }
  }

  const palette = PROOF_CARD_THEMES[theme];
  const accent: [number, number, number] =
    theme === 'standard'
      ? card.deltaMinor > 0
        ? [248, 113, 113]
        : [52, 211, 153]
      : palette.accentRgb;
  return {
    bytes: encodeSolidCardPng(width, height, accent, palette.bgRgb, palette.boxRgb),
    plan,
  };
}
