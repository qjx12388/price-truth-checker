import { formatMoneyMinor } from './money.js';
import type { ProofCardData } from './types.js';

export type ProofCardLayout = 'landscape' | 'portrait';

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
): ProofCardRenderPlan {
  const isZh = card.locale === 'zh-CN';
  const { width, height } = getLayoutDimensions(layout);
  const pad = layout === 'portrait' ? 64 : 56;
  const colMid = Math.floor(width / 2);

  const ops: ProofDrawOp[] = [
    {
      text: isZh ? '价格真相核查卡 · Price Truth Checker' : 'Price Truth Proof Card',
      x: pad,
      y: pad + 32,
      size: layout === 'portrait' ? 36 : 30,
      weight: 'bold',
      color: '#F8FAFC',
    },
    {
      text: `${card.merchantDisplayName}  |  ${card.sourceLabel}`,
      x: pad,
      y: pad + 72,
      size: 20,
      color: '#94A3B8',
    },
    {
      text: card.itemLabel.slice(0, 64),
      x: pad,
      y: pad + 118,
      size: 24,
      weight: 'bold',
      color: '#E2E8F0',
    },
    {
      text: `${isZh ? '标的' : 'ID'}: ${card.skuOrRouteDisplay}   ${isZh ? '日期' : 'Date'}: ${card.dateDisplay}   ${isZh ? '区域' : 'Region'}: ${card.regionDisplay}`,
      x: pad,
      y: pad + 154,
      size: 17,
      color: '#94A3B8',
    },
    {
      text: card.baseline.label,
      x: pad + 24,
      y: pad + 224,
      size: 22,
      weight: 'bold',
      color: '#CBD5E1',
    },
    {
      text: formatMoneyMinor(card.baseline.allInMinor, card.currency),
      x: pad + 24,
      y: pad + 278,
      size: 44,
      weight: 'bold',
      color: '#34D399',
    },
    {
      text: `${isZh ? '基础价' : 'Base'}: ${formatMoneyMinor(card.baseline.baseMinor, card.currency)}`,
      x: pad + 24,
      y: pad + 322,
      size: 18,
      color: '#CBD5E1',
    },
    {
      text: `${isZh ? '必选费' : 'Fees'}: ${formatMoneyMinor(card.baseline.mandatoryFeesMinor, card.currency)}`,
      x: pad + 24,
      y: pad + 354,
      size: 18,
      color: '#CBD5E1',
    },
    {
      text: `${isZh ? '税费' : 'Tax'}: ${formatMoneyMinor(card.baseline.taxMinor, card.currency)}`,
      x: pad + 24,
      y: pad + 386,
      size: 18,
      color: '#CBD5E1',
    },
    {
      text: card.current.label,
      x: colMid + 24,
      y: pad + 224,
      size: 22,
      weight: 'bold',
      color: '#CBD5E1',
    },
    {
      text: formatMoneyMinor(card.current.allInMinor, card.currency),
      x: colMid + 24,
      y: pad + 278,
      size: 44,
      weight: 'bold',
      color: card.deltaMinor > 0 ? '#F87171' : '#34D399',
    },
    {
      text: `${isZh ? '基础价' : 'Base'}: ${formatMoneyMinor(card.current.baseMinor, card.currency)}`,
      x: colMid + 24,
      y: pad + 322,
      size: 18,
      color: '#CBD5E1',
    },
    {
      text: `${isZh ? '必选费' : 'Fees'}: ${formatMoneyMinor(card.current.mandatoryFeesMinor, card.currency)}`,
      x: colMid + 24,
      y: pad + 354,
      size: 18,
      color: '#CBD5E1',
    },
    {
      text: `${isZh ? '税费' : 'Tax'}: ${formatMoneyMinor(card.current.taxMinor, card.currency)}`,
      x: colMid + 24,
      y: pad + 386,
      size: 18,
      color: '#CBD5E1',
    },
    {
      text: `${isZh ? '差额 Delta' : 'Observed Delta'}: ${card.deltaFormatted} (${card.deltaPctFormatted})`,
      x: colMid,
      y: pad + 474,
      size: 32,
      weight: 'bold',
      color: card.deltaMinor > 0 ? '#FCA5A5' : '#6EE7B7',
      align: 'center',
    },
    {
      text: `UTC: ${card.capturedAtIso}  |  key: ${card.parityKeyPrefix}  |  v${card.extensionVersion}`,
      x: pad,
      y: height - pad - 54,
      size: 15,
      color: '#94A3B8',
    },
    {
      text: `SHA-256: ${card.sha256Digest}`,
      x: pad,
      y: height - pad - 30,
      size: 14,
      color: '#64748B',
    },
    {
      text: card.disclaimer,
      x: pad,
      y: height - pad - 6,
      size: 14,
      color: '#94A3B8',
    },
  ];

  let extraY = layout === 'portrait' ? pad + 560 : pad + 520;
  if (card.promoPromise) {
    ops.push({
      text: `${isZh ? '促销承诺' : 'Promo Promise'}: ${card.promoPromise.text.slice(0, 72)}`,
      x: pad,
      y: extraY,
      size: 18,
      color: '#FDE68A',
    });
    extraY += 28;
  }

  if (card.policyNotes && card.policyNotes.length > 0) {
    const maxNotes = layout === 'portrait' ? 6 : 2;
    for (const note of card.policyNotes.slice(0, maxNotes)) {
      if (extraY >= height - pad - 76) break;
      ops.push({
        text: `• ${note.slice(0, 88)}`,
        x: pad,
        y: extraY,
        size: 15,
        color: '#CBD5E1',
      });
      extraY += 22;
    }
  }

  return {
    width,
    height,
    background: '#0F172A',
    ops,
  };
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c ^= bytes[i] ?? 0;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    s1 = (s1 + (bytes[i] ?? 0)) % 65521;
    s2 = (s2 + s1) % 65521;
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
): Uint8Array {
  const stride = 1 + width * 3;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    const isTopBar = y < 12;
    const isCardBand = y > 180 && y < height - 160;
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 3;
      if (isTopBar) {
        raw[px] = accentRgb[0];
        raw[px + 1] = accentRgb[1];
        raw[px + 2] = accentRgb[2];
      } else if (isCardBand && x > 48 && x < width - 48) {
        raw[px] = 30;
        raw[px + 1] = 41;
        raw[px + 2] = 59;
      } else {
        raw[px] = 15;
        raw[px + 1] = 23;
        raw[px + 2] = 42;
      }
    }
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
  ctx.fillStyle = plan.background;
  ctx.fillRect(0, 0, plan.width, plan.height);

  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(0, 0, plan.width, 8);

  const pad = plan.width === 1080 ? 64 : 56;
  const gap = 24;
  const boxW = Math.floor((plan.width - pad * 2 - gap) / 2);
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(pad, pad + 186, boxW, 230);
  ctx.fillRect(pad + boxW + gap, pad + 186, boxW, 230);

  ctx.fillStyle = '#0B1220';
  ctx.fillRect(pad, pad + 432, plan.width - pad * 2, 64);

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
): Promise<{ bytes: Uint8Array; plan: ProofCardRenderPlan }> {
  const plan = buildProofCardRenderPlan(card, layout);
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

  const accent: [number, number, number] =
    card.deltaMinor > 0 ? [248, 113, 113] : [52, 211, 153];
  return { bytes: encodeSolidCardPng(width, height, accent), plan };
}
