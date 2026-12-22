import { sha256Hex } from './canonicalizer.js';
import {
  computeDeltaBps,
  formatMoneyMinor,
  formatPctFromBps,
  formatSignedMoneyMinor,
} from './money.js';
import type {
  LocaleCode,
  ProofCardData,
  ProofCardInput,
  ProofMerchantId,
  ProofSourceKind,
} from './types.js';

const MERCHANT_DISPLAY_EN: Record<ProofMerchantId, string> = {
  airbnb: 'Airbnb',
  instacart: 'Instacart',
  doordash: 'DoorDash',
  ticketmaster: 'Ticketmaster',
  jd: 'JD.com (京东)',
  ctrip: 'Ctrip / Trip.com (携程)',
  temu: 'Temu',
  bestbuy: 'Best Buy',
  cainiao: 'Cainiao (菜鸟寄件)',
};

const MERCHANT_DISPLAY_ZH: Record<ProofMerchantId, string> = {
  airbnb: 'Airbnb 爱彼迎',
  instacart: 'Instacart',
  doordash: 'DoorDash',
  ticketmaster: 'Ticketmaster',
  jd: '京东 JD',
  ctrip: '携程 / Trip.com',
  temu: 'Temu',
  bestbuy: 'Best Buy 百思买',
  cainiao: '菜鸟寄件 (Cainiao)',
};

function getSourceLabel(
  kind: ProofSourceKind,
  locale: LocaleCode,
  sampleCount?: number,
): string {
  const n = sampleCount ?? 0;
  if (locale === 'zh-CN') {
    switch (kind) {
      case 'local_guest_snapshot':
        return '本地访客快照对比';
      case 'community_baseline':
        return `匿名社区基线 (n=${n}, <24h)`;
      case 'saved_promo_promise':
        return '已保存促销承诺快照';
      case 'drip_fee_xray':
        return '页面隐藏费用透视';
    }
  }
  switch (kind) {
    case 'local_guest_snapshot':
      return 'Local Guest Snapshot';
    case 'community_baseline':
      return `Community Baseline (n=${n}, <24h)`;
    case 'saved_promo_promise':
      return 'Saved Promo Promise';
    case 'drip_fee_xray':
      return 'Drip-Fee X-Ray Breakdown';
  }
}

function getDisclaimer(locale: LocaleCode): string {
  if (locale === 'zh-CN') {
    return '客户端本地自采观察记录 — 不构成法律意见；申诉前请核对日期、库存、券规则及条款。';
  }
  return 'Self-captured client-side observation — not legal advice. Verify dates, coupons, and stock before disputing.';
}

export function maskSkuIdentifier(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '****';
  if (trimmed.length <= 4) return '****';
  return `****${trimmed.slice(-4)}`;
}

export function maskDateOrRouteText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '****';
  return trimmed
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '****-**-**')
    .replace(/\b([A-Z]{2})\d{2,4}\b/g, '$1****')
    .replace(/\b([A-Z]{3})\s*(?:->|→|-)\s*([A-Z]{3})\b/g, '***→***');
}

function formatLocalIso(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number): string => String(n).padStart(2, '0');
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absOff = Math.abs(offsetMin);
  const offH = pad(Math.floor(absOff / 60));
  const offM = pad(absOff % 60);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${offH}:${offM}`;
}

export function buildDisputeTemplate(data: Omit<ProofCardData, 'disputeTemplate'>): string {
  if (data.locale === 'zh-CN') {
    const lines = [
      '### 消费者价格差异 / 费用核查说明模板（12315 / 客服沟通）',
      '',
      `- 平台 / 商户：${data.merchantDisplayName}`,
      `- 商品 / 行程：${data.itemLabel} (${data.skuOrRouteDisplay})`,
      `- 日期 / 区域：${data.dateDisplay} | ${data.regionDisplay}`,
      `- 对比来源：${data.sourceLabel}`,
      `- 基线价格（${data.baseline.label}）：${formatMoneyMinor(data.baseline.allInMinor, data.currency)}`,
      `- 当前报价（${data.current.label}）：${formatMoneyMinor(data.current.allInMinor, data.currency)}`,
      `- 价格差异：${data.deltaFormatted} (${data.deltaPctFormatted})`,
      `- 采集时间：${data.capturedAtIso} (${data.capturedAtLocal})`,
      `- 校验摘要 (SHA-256)：\`${data.sha256Digest}\``,
      '',
      '本人于上述时间在正常浏览会话中观察到上述价格/费用差异。请平台核查是否存在未充分披露的附加费用、会员差异化定价或未兑现的促销承诺，并给出书面说明与处理方案。',
      '',
      `> 注：${data.disclaimer}`,
    ];
    if (data.promoPromise) {
      lines.splice(
        10,
        0,
        `- 促销承诺快照：${data.promoPromise.text} (${data.promoPromise.capturedAtIso})`,
      );
    }
    return lines.join('\n');
  }

  const lines = [
    '### Support / Dispute Reference Summary (Self-Captured)',
    '',
    `- Platform / Merchant: ${data.merchantDisplayName}`,
    `- Item / Route: ${data.itemLabel} (${data.skuOrRouteDisplay})`,
    `- Date / Region: ${data.dateDisplay} | ${data.regionDisplay}`,
    `- Evidence Source: ${data.sourceLabel}`,
    `- Baseline (${data.baseline.label}): ${formatMoneyMinor(data.baseline.allInMinor, data.currency)}`,
    `- Quoted (${data.current.label}): ${formatMoneyMinor(data.current.allInMinor, data.currency)}`,
    `- Observed Delta: ${data.deltaFormatted} (${data.deltaPctFormatted})`,
    `- Captured At: ${data.capturedAtIso} (${data.capturedAtLocal})`,
    `- Integrity Digest (SHA-256): \`${data.sha256Digest}\``,
    '',
    'At the timestamp above, I observed the listed fee/price difference during a normal browser session. Please review whether undisclosed fees, tier-based pricing differences, or unfulfilled promo credits apply and provide a written explanation or adjustment.',
    '',
    `> Note: ${data.disclaimer}`,
  ];
  if (data.promoPromise) {
    lines.splice(
      10,
      0,
      `- Saved Promo Promise: ${data.promoPromise.text} (${data.promoPromise.capturedAtIso})`,
    );
  }
  return lines.join('\n');
}

export function renderProofCardMarkdown(card: ProofCardData): string {
  const isZh = card.locale === 'zh-CN';
  const lines = [
    `# ${isZh ? '价格真相核查卡 · Price Truth Proof Card' : 'Price Truth Proof Card'}`,
    '',
    `| ${isZh ? '字段' : 'Field'} | ${isZh ? '内容' : 'Value'} |`,
    '| :--- | :--- |',
    `| ${isZh ? '平台' : 'Merchant'} | ${card.merchantDisplayName} |`,
    `| ${isZh ? '标的' : 'Item / Route'} | ${card.itemLabel} (${card.skuOrRouteDisplay}) |`,
    `| ${isZh ? '日期' : 'Date'} | ${card.dateDisplay} |`,
    `| ${isZh ? '区域桶' : 'Region Bucket'} | ${card.regionDisplay} |`,
    `| ${isZh ? '对比来源' : 'Source'} | ${card.sourceLabel} |`,
    `| ${isZh ? '采集时间 (UTC)' : 'Captured (UTC)'} | ${card.capturedAtIso} |`,
    `| ${isZh ? '采集时间 (本地)' : 'Captured (Local)'} | ${card.capturedAtLocal} |`,
    `| ${isZh ? 'Parity Key 前缀' : 'Parity Key Prefix'} | \`${card.parityKeyPrefix}\` |`,
    '',
    `| ${isZh ? '明细项目' : 'Line Item'} | ${card.baseline.label} | ${card.current.label} |`,
    '| :--- | ---: | ---: |',
    `| ${isZh ? '基础价' : 'Base Price'} | ${formatMoneyMinor(card.baseline.baseMinor, card.currency)} | ${formatMoneyMinor(card.current.baseMinor, card.currency)} |`,
    `| ${isZh ? '必选费用' : 'Mandatory Fees'} | ${formatMoneyMinor(card.baseline.mandatoryFeesMinor, card.currency)} | ${formatMoneyMinor(card.current.mandatoryFeesMinor, card.currency)} |`,
    `| ${isZh ? '税费' : 'Taxes'} | ${formatMoneyMinor(card.baseline.taxMinor, card.currency)} | ${formatMoneyMinor(card.current.taxMinor, card.currency)} |`,
    `| ${isZh ? '优惠减免' : 'Discounts'} | -${formatMoneyMinor(card.baseline.discountMinor, card.currency)} | -${formatMoneyMinor(card.current.discountMinor, card.currency)} |`,
    `| **${isZh ? '实付总计' : 'All-In Total'}** | **${formatMoneyMinor(card.baseline.allInMinor, card.currency)}** | **${formatMoneyMinor(card.current.allInMinor, card.currency)}** |`,
    '',
    `**${isZh ? '差额 (Delta)' : 'Delta'}:** ${card.deltaFormatted} (${card.deltaPctFormatted})`,
  ];

  if (card.promoPromise) {
    lines.push(
      '',
      `**${isZh ? '促销承诺快照' : 'Saved Promo Promise'}:** ${card.promoPromise.text}`,
    );
    if (card.promoPromise.finePrint) {
      lines.push(`_${card.promoPromise.finePrint}_`);
    }
  }

  if (card.policyNotes && card.policyNotes.length > 0) {
    lines.push(
      '',
      `**${isZh ? '政策 / 资格核查清单' : 'Policy & Eligibility Notes'}:**`,
      ...card.policyNotes.map((note) => `- ${note}`),
    );
  }

  lines.push(
    '',
    `\`SHA-256: ${card.sha256Digest}\` · v${card.extensionVersion}`,
    '',
    `> ${card.disclaimer}`,
    '',
    card.disputeTemplate,
  );
  return lines.join('\n');
}

export async function buildProofCardData(
  input: ProofCardInput,
): Promise<ProofCardData> {
  const merchantDisplayName =
    input.locale === 'zh-CN'
      ? MERCHANT_DISPLAY_ZH[input.merchant]
      : MERCHANT_DISPLAY_EN[input.merchant];

  let itemLabel = input.itemLabel;
  if (input.redactions.maskStoreName) {
    itemLabel =
      input.locale === 'zh-CN' ? '已脱敏商户 / 商品' : 'Redacted merchant / item';
  } else if (input.redactions.maskDateAndRoute) {
    itemLabel = maskDateOrRouteText(itemLabel);
  }
  if (input.redactions.maskSku && input.skuOrRouteHint) {
    itemLabel = itemLabel.replaceAll(
      input.skuOrRouteHint,
      maskSkuIdentifier(input.skuOrRouteHint),
    );
  }

  const skuOrRouteDisplay = input.redactions.maskSku
    ? maskSkuIdentifier(input.skuOrRouteHint ?? '')
    : input.redactions.maskDateAndRoute
      ? maskDateOrRouteText(input.skuOrRouteHint ?? 'N/A')
      : input.skuOrRouteHint?.trim() || 'N/A';

  const dateDisplay = input.redactions.maskDateAndRoute
    ? '****-**-**'
    : input.travelOrCheckDate?.trim() || '—';

  const regionDisplay = input.redactions.maskRegion
    ? 'REDACTED'
    : input.regionBucket?.trim() || 'GLOBAL';

  const deltaMinor = input.current.allInMinor - input.baseline.allInMinor;
  const deltaBps = computeDeltaBps(
    input.baseline.allInMinor,
    input.current.allInMinor,
  );
  const deltaFormatted = formatSignedMoneyMinor(deltaMinor, input.currency);
  const deltaPctFormatted = formatPctFromBps(deltaBps, true);

  const capturedAtLocal = formatLocalIso(input.capturedAtIso);
  const sourceLabel = getSourceLabel(
    input.sourceKind,
    input.locale,
    input.sampleCount,
  );
  const disclaimer = getDisclaimer(input.locale);

  const digestObj: Record<string, unknown> = {
    v: 1,
    locale: input.locale,
    merchant: input.merchant,
    itemLabel,
    skuOrRouteDisplay,
    dateDisplay,
    regionDisplay,
    currency: input.currency,
    parityKeyPrefix: input.parityKeyPrefix,
    extensionVersion: input.extensionVersion,
    capturedAtIso: input.capturedAtIso,
    sourceKind: input.sourceKind,
    sampleCount: input.sampleCount ?? 0,
    baseline: input.baseline,
    current: input.current,
    deltaMinor,
    deltaBps,
    promoPromise: input.promoPromise ?? null,
    redactions: input.redactions,
  };
  if (input.policyNotes && input.policyNotes.length > 0) {
    digestObj['policyNotes'] = input.policyNotes;
  }
  const sha256Digest = await sha256Hex(JSON.stringify(digestObj));

  const partial: Omit<ProofCardData, 'disputeTemplate'> = {
    locale: input.locale,
    merchant: input.merchant,
    merchantDisplayName,
    itemLabel,
    skuOrRouteDisplay,
    dateDisplay,
    regionDisplay,
    currency: input.currency,
    parityKeyPrefix: input.parityKeyPrefix,
    extensionVersion: input.extensionVersion,
    capturedAtIso: input.capturedAtIso,
    capturedAtLocal,
    sourceKind: input.sourceKind,
    sourceLabel,
    sampleCount: input.sampleCount,
    baseline: input.baseline,
    current: input.current,
    deltaMinor,
    deltaBps,
    deltaFormatted,
    deltaPctFormatted,
    promoPromise: input.promoPromise,
    policyNotes:
      input.policyNotes && input.policyNotes.length > 0
        ? [...input.policyNotes]
        : undefined,
    redactions: input.redactions,
    disclaimer,
    sha256Digest,
  };

  return {
    ...partial,
    disputeTemplate: buildDisputeTemplate(partial),
  };
}
