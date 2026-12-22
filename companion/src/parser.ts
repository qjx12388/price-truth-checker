import {
  computeFeeBreakdown,
  computeRatioBps,
  parseMoneyToMinor,
  sha256Hex,
  stripTrackingParams,
  type LocaleCode,
  type ProofCardColumn,
  type ProofCardInput,
  type ProofCardRedactions,
  type ProofMerchantId,
  type TierFlag,
} from '@price-truth-checker/shared';

export interface ParsedFeeLine {
  kind: 'base' | 'packaging' | 'insurance' | 'overweight' | 'surcharge' | 'delivery' | 'service' | 'regulatory' | 'cleaning' | 'tax' | 'discount' | 'tip' | 'addon';
  label: string;
  amountMinor: number;
  mandatory: boolean;
}

export interface ParsedMobileQuote {
  merchant: ProofMerchantId;
  tierFlag: TierFlag;
  currency: string;
  cleanUrls: string[];
  skuOrRouteHint: string;
  dateHint?: string;
  baseMinor: number;
  mandatoryFeesMinor: number;
  taxMinor: number;
  discountMinor: number;
  optionalTipMinor: number;
  optionalAddonMinor: number;
  allInMinor: number;
  feeRatioBps: number;
  lines: ParsedFeeLine[];
  promoCues: string[];
  hasPricing: boolean;
}

const URL_RE = /https?:\/\/[^\s<>")]+/gi;

export function extractAndCleanUrls(rawText: string): string[] {
  const matches = rawText.match(URL_RE) ?? [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const match of matches) {
    try {
      const cleaned = stripTrackingParams(new URL(match));
      if (!seen.has(cleaned)) {
        seen.add(cleaned);
        out.push(cleaned);
      }
    } catch {
      // Ignore malformed URLs in pasted text
    }
  }
  return out;
}

export function detectMobileMerchant(
  rawText: string,
  cleanUrls: readonly string[],
): ProofMerchantId {
  const combined = `${rawText} ${cleanUrls.join(' ')}`.toLowerCase();
  if (/(?:菜鸟|cainiao|寄件|首重|续重|纸箱费|包装费)/.test(combined)) {
    return 'cainiao';
  }
  if (/(?:携程|ctrip|trip\.com|航旅纵横|umetrip|机建|燃油|[a-z]{2}\d{3,4}\s+[a-z]{3}(?:→|->|-)[a-z]{3})/.test(combined)) {
    return 'ctrip';
  }
  if (/(?:京东|item\.jd\.com|\bjd\b|plus\s*(?:会员|价))/.test(combined)) {
    return 'jd';
  }
  if (/(?:airbnb|爱彼迎|cleaning\s+fee)/.test(combined)) {
    return 'airbnb';
  }
  if (/(?:doordash|dashpass|regulatory\s+fee)/.test(combined)) {
    return 'doordash';
  }
  if (/(?:instacart)/.test(combined)) {
    return 'instacart';
  }
  if (/(?:temu|free\s+gift|spin\s+the\s+wheel)/.test(combined)) {
    return 'temu';
  }
  if (/(?:best\s*buy|bestbuy|my\s+best\s+buy)/.test(combined)) {
    return 'bestbuy';
  }
  return 'cainiao';
}

function detectCurrency(rawText: string, merchant: ProofMerchantId): string {
  if (/(?:US\$|USD|\$)/i.test(rawText) && !/(?:¥|￥|RMB|CNY|元)/.test(rawText)) {
    return 'USD';
  }
  if (/(?:€|EUR)/i.test(rawText)) return 'EUR';
  if (/(?:£|GBP)/i.test(rawText)) return 'GBP';
  if (/(?:¥|￥|RMB|CNY|元|寄件|携程|航旅|京东)/.test(rawText)) return 'CNY';
  if (merchant === 'cainiao' || merchant === 'jd' || merchant === 'ctrip') {
    return 'CNY';
  }
  return 'USD';
}

const AMOUNT_CAPTURE =
  '([-−]?\\s*(?:US\\$|CN¥|JP¥|[¥￥$€£]|USD|CNY|RMB|EUR)?\\s*\\d[\\d.,]*\\s*(?:元)?)';

const OCR_LABEL_ONLY_LINE_RE =
  /^(?:基础运费|首重运费?|基础价|票价|机票价|房费|小计|包装费|纸箱费|打包费|耗材费|保价费|保价|续重费?|超重费?|体积重|上门取件费?|偏远(?:地区)?附加费?|附加费|配送费|运费|服务费|清洁费|机建(?:燃油)?(?:税|费)?|燃油费|税费|优惠券?|立减|抵扣|折扣|小费|航空意外险|航意险|保险|贵宾厅|接送机|实付(?:总计)?|应付|合计|总计|总价|base\s*(?:price|fare|shipping)|subtotal|nightly|packaging(?:\s*fee)?|insured?\s*fee|overweight\s*fee|surcharge|delivery\s*fee|shipping\s*fee|service\s*fee|regulatory(?:\s*response)?\s*fee|cleaning\s*fee|taxes?|tax|discount|promo\s*credit|tip|add-?on|bundle|total|all-?in)[:：\s]*$/i;

const OCR_AMOUNT_ONLY_LINE_RE =
  /^[-−]?\s*(?:US\$|CN¥|JP¥|[¥￥$€£]|USD|CNY|RMB|EUR)?\s*\d[\d.,]*\s*(?:元)?$/i;

/**
 * Normalize common on-device OCR / Apple Live Text noise without altering
 * valid flight numbers, SKUs, or non-monetary tokens.
 */
export function normalizeOcrNoise(rawText: string): string {
  if (!rawText) return '';

  // 1. Full-width ASCII digits & punctuation -> ASCII
  let text = rawText
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/．/g, '.')
    .replace(/，/g, ',')
    .replace(/：/g, ':')
    .replace(/￥/g, '¥')
    .replace(/[\u00A0\u2000-\u200B]/g, ' ');

  // 2. OCR currency symbol confusions right next to monetary amounts
  //    e.g., "Y12.00", "半24.00", "羊 100.00", "半 5,00" -> "¥12.00" etc.
  //    (Requires whitespace/start/colon before token and decimal/price pattern after so flight codes like CA1234 stay untouched.)
  text = text.replace(
    /(^|[\s:：])[Y羊半]\s*(\d{1,6}(?:[.,]\d{1,2})?(?:\s*元)?)(?=$|[\s,;/，。]|元)/gm,
    '$1¥$2',
  );
  //    USD 'S' misread before decimal price (e.g. "Service fee S3.75" -> "Service fee $3.75")
  text = text.replace(
    /(^|[\s:：])S\s*(\d{1,5}[.,]\d{2})(?=$|[\s,;/])/gm,
    '$1$$$2',
  );

  // 3. Fix broken spaces around decimal points inside currency amounts ("¥ 12 . 00" -> "¥12.00")
  text = text.replace(/([¥$€£])\s+(\d)/g, '$1$2');
  text = text.replace(/(\d)\s+\.\s*(\d{1,2})\b/g, '$1.$2');

  // 4. Fix broken decimal comma in price tokens ("¥12,00" -> "¥12.00", "$25,99" -> "$25.99")
  //    Preserves thousands separators like "1,234.56" or "1,299" (3 digits after comma).
  text = text.replace(
    /([¥$€£]\s*\d{1,6}),(\d{2})(?!\d|\.\d)/g,
    '$1.$2',
  );
  text = text.replace(
    /(\d{1,6}),(\d{2})(\s*元)/g,
    '$1.$2$3',
  );

  // 5. Join split label/amount lines produced by receipt tables (e.g. "包装费\n¥5.00" -> "包装费 ¥5.00")
  const rawLines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const joined: string[] = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    const cur = rawLines[i]!;
    const next = rawLines[i + 1];
    if (
      next &&
      OCR_LABEL_ONLY_LINE_RE.test(cur) &&
      OCR_AMOUNT_ONLY_LINE_RE.test(next)
    ) {
      joined.push(`${cur} ${next}`);
      i += 1;
    } else {
      joined.push(cur);
    }
  }

  return joined.join('\n');
}

function matchFirstAmount(
  text: string,
  pattern: RegExp,
  currency: string,
): number | null {
  const m = text.match(pattern);
  if (!m?.[1]) return null;
  const parsed = parseMoneyToMinor(m[1], currency);
  return parsed ? parsed.amountMinor : null;
}

function extractHint(rawText: string, cleanUrls: readonly string[]): {
  skuOrRouteHint: string;
  dateHint?: string;
} {
  const flightMatch = rawText.match(/\b([A-Z]{2}\d{3,4})\b/);
  const routeMatch = rawText.match(/\b([A-Z]{3})\s*(?:→|->|-)\s*([A-Z]{3})\b/);
  const dateMatch = rawText.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const jdSkuFromUrl = cleanUrls
    .map((u) => u.match(/\/(\d{6,14})\.html/)?.[1])
    .find(Boolean);
  const skuMatch =
    jdSkuFromUrl ?? rawText.match(/(?:SKU|单号|订单|运单|goods_id)[:：\s#]*([A-Za-z0-9]{5,})/i)?.[1];

  if (routeMatch && flightMatch) {
    return {
      skuOrRouteHint: `${flightMatch[1]} ${routeMatch[1]}→${routeMatch[2]}`,
      dateHint: dateMatch?.[1],
    };
  }
  if (routeMatch) {
    return {
      skuOrRouteHint: `${routeMatch[1]}→${routeMatch[2]}`,
      dateHint: dateMatch?.[1],
    };
  }
  if (flightMatch) {
    return { skuOrRouteHint: flightMatch[1]!, dateHint: dateMatch?.[1] };
  }
  if (skuMatch) {
    return { skuOrRouteHint: skuMatch, dateHint: dateMatch?.[1] };
  }
  return { skuOrRouteHint: '', dateHint: dateMatch?.[1] };
}

function extractPromoCues(rawText: string): string[] {
  const cues: string[] = [];
  const patterns: Array<[RegExp, string]> = [
    [/(?:下载\s*app|新客专享|首单免费|首单立减|app-download|new\s+user\s+only)/i, 'App-download / new-user promo condition'],
    [/(?:free\s+gift|spin\s+the\s+wheel|min(?:imum)?\s+spend|免费领|大转盘)/i, 'Conditional gamified promo'],
    [/(?:不可领取|擦肩而过|plus\s*会员价高|拒绝补差|不予退差)/i, 'Price-gap / locked-coupon cue'],
  ];
  for (const [re, label] of patterns) {
    if (re.test(rawText)) cues.push(label);
  }
  return cues;
}

export function parseMobileQuote(rawText: string): ParsedMobileQuote {
  const normalizedText = normalizeOcrNoise(rawText);
  const cleanUrls = extractAndCleanUrls(normalizedText);
  const merchant = detectMobileMerchant(normalizedText, cleanUrls);
  const currency = detectCurrency(normalizedText, merchant);
  const { skuOrRouteHint, dateHint } = extractHint(normalizedText, cleanUrls);
  const promoCues = extractPromoCues(normalizedText);

  const tierFlag: TierFlag = /(?:官方直连|航司官网|航旅纵横|umetrip|direct)/i.test(normalizedText)
    ? 'direct_official'
    : /(?:plus|会员|member|dashpass|vip)/i.test(normalizedText)
      ? 'member_paid'
      : /(?:新人|新客|new\s+user)/i.test(normalizedText)
        ? 'new_user'
        : 'guest';

  const lines: ParsedFeeLine[] = [];
  const addLine = (
    kind: ParsedFeeLine['kind'],
    label: string,
    amountMinor: number | null,
    mandatory = true,
  ) => {
    if (amountMinor === null || amountMinor === 0) return;
    lines.push({ kind, label, amountMinor, mandatory });
  };

  // Base price / freight
  const baseMatch =
    matchFirstAmount(
      normalizedText,
      new RegExp(`(?:基础运费|首重运费?|基础价|票价|机票价|房费|小计|base\\s*(?:price|fare|shipping)|subtotal|nightly)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
      currency,
    );

  // Cainiao & parcel surcharges (CN-PL-056)
  addLine(
    'packaging',
    'Packaging / box fee (包装费)',
    matchFirstAmount(
      normalizedText,
      new RegExp(`(?:包装费|纸箱费|打包费|耗材费|packaging(?:\\s*fee)?)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
      currency,
    ),
  );
  addLine(
    'insurance',
    'Insurance fee (保价费)',
    matchFirstAmount(
      normalizedText,
      new RegExp(`(?:保价费|保价|insured?\\s*fee)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
      currency,
    ),
  );
  addLine(
    'overweight',
    'Overweight / extra weight (续重/超重费)',
    matchFirstAmount(
      normalizedText,
      new RegExp(`(?:续重费?|超重费?|体积重|overweight\\s*fee)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
      currency,
    ),
  );
  addLine(
    'surcharge',
    'Pickup / remote surcharge (取件/偏远附加费)',
    matchFirstAmount(
      normalizedText,
      new RegExp(`(?:上门取件费?|偏远(?:地区)?附加费?|附加费|surcharge)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
      currency,
    ),
  );

  // Delivery / Airbnb / DoorDash mandatory fees (avoid double-counting base/first-weight freight)
  addLine(
    'delivery',
    'Delivery / shipping fee (配送/运费)',
    matchFirstAmount(
      normalizedText,
      new RegExp(`(?:配送费|(?<!基础)(?<!首重)运费|delivery\\s*fee|shipping\\s*fee)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
      currency,
    ),
  );
  addLine(
    'service',
    'Service fee (服务费)',
    matchFirstAmount(
      normalizedText,
      new RegExp(`(?:服务费|service\\s*fee)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
      currency,
    ),
  );
  addLine(
    'regulatory',
    'Regulatory fee (监管附加费)',
    matchFirstAmount(
      normalizedText,
      new RegExp(`(?:regulatory(?:\\s*response)?\\s*fee)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
      currency,
    ),
  );
  addLine(
    'cleaning',
    'Cleaning fee (清洁费)',
    matchFirstAmount(
      normalizedText,
      new RegExp(`(?:清洁费|cleaning\\s*fee)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
      currency,
    ),
  );

  // Taxes
  addLine(
    'tax',
    'Taxes / airport & fuel (税费/机建燃油)',
    matchFirstAmount(
      normalizedText,
      new RegExp(`(?:机建(?:燃油)?(?:税|费)?|燃油费|税费|taxes?|tax)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
      currency,
    ),
  );

  // Discounts
  const discountVal = matchFirstAmount(
    normalizedText,
    new RegExp(`(?:优惠券?|立减|抵扣|折扣|discount|promo\\s*credit)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
    currency,
  );
  if (discountVal !== null && discountVal !== 0) {
    lines.push({
      kind: 'discount',
      label: 'Discount / credit (优惠)',
      amountMinor: -Math.abs(discountVal),
      mandatory: true,
    });
  }

  // Optional tip / add-on (strictly excluded from mandatory fee %)
  const tipVal = matchFirstAmount(
    normalizedText,
    new RegExp(`(?:小费|tip)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
    currency,
  );
  if (tipVal !== null && tipVal > 0) {
    lines.push({
      kind: 'tip',
      label: 'Tip (optional)',
      amountMinor: tipVal,
      mandatory: false,
    });
  }

  const addonVal = matchFirstAmount(
    normalizedText,
    new RegExp(`(?:航空意外险|航意险|保险|贵宾厅|接送机|add-?on|bundle)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
    currency,
  );
  if (addonVal !== null && addonVal > 0) {
    lines.push({
      kind: 'addon',
      label: 'Optional add-on / insurance (附加包)',
      amountMinor: addonVal,
      mandatory: false,
    });
  }

  const totalMatch = matchFirstAmount(
    normalizedText,
    new RegExp(`(?:实付(?:总计)?|应付|合计|总计|总价|(?<![a-z])total|all-?in)[:：\\s]*${AMOUNT_CAPTURE}`, 'i'),
    currency,
  );

  // Standalone fallback amount (e.g. "JD App ¥352.00")
  const fallbackAny =
    baseMatch === null && totalMatch === null
      ? matchFirstAmount(
          normalizedText,
          new RegExp(`([¥￥$€£]\\s*\\d[\\d.,]*|\\d[\\d.,]*\\s*(?:元|USD|CNY|RMB))`, 'i'),
          currency,
        )
      : null;

  const mandatoryFeesMinor = lines
    .filter((l) => l.mandatory && l.kind !== 'tax' && l.kind !== 'discount')
    .reduce((sum, l) => sum + l.amountMinor, 0);
  const taxMinor = lines
    .filter((l) => l.kind === 'tax')
    .reduce((sum, l) => sum + l.amountMinor, 0);
  const discountMinor = lines
    .filter((l) => l.kind === 'discount')
    .reduce((sum, l) => sum + Math.abs(l.amountMinor), 0);
  const optionalTipMinor = lines
    .filter((l) => l.kind === 'tip')
    .reduce((sum, l) => sum + l.amountMinor, 0);
  const optionalAddonMinor = lines
    .filter((l) => l.kind === 'addon')
    .reduce((sum, l) => sum + l.amountMinor, 0);

  let baseMinor = baseMatch ?? 0;
  let allInMinor = 0;

  if (totalMatch !== null && totalMatch > 0) {
    // Strip optional tip/add-on from total when both appear so mandatory total stays apples-to-apples
    const netFromTotal = Math.max(
      1,
      totalMatch - optionalTipMinor - optionalAddonMinor,
    );
    allInMinor = netFromTotal;
    if (baseMinor <= 0) {
      const derivedBase = totalMatch - mandatoryFeesMinor - taxMinor + discountMinor - optionalTipMinor - optionalAddonMinor;
      baseMinor = derivedBase > 0 ? derivedBase : netFromTotal;
    }
  } else if (baseMinor > 0) {
    const breakdown = computeFeeBreakdown(
      baseMinor,
      baseMinor + mandatoryFeesMinor + taxMinor - discountMinor,
      lines.map((l) => ({
        code:
          l.kind === 'tax'
            ? 'tax'
            : l.kind === 'discount'
              ? 'discount'
              : l.kind === 'tip'
                ? 'tip'
                : l.kind === 'addon'
                  ? 'addon_bundle'
                  : 'other',
        labelKey: l.label,
        amountMinor: l.amountMinor,
        mandatory: l.mandatory,
      })),
    );
    allInMinor = Math.max(1, breakdown.computedAllInMinor);
  } else if (fallbackAny !== null && fallbackAny > 0) {
    baseMinor = fallbackAny;
    allInMinor = fallbackAny;
  }

  const feeRatioBps = computeRatioBps(
    mandatoryFeesMinor + taxMinor - discountMinor,
    baseMinor,
  );

  return {
    merchant,
    tierFlag,
    currency,
    cleanUrls,
    skuOrRouteHint,
    dateHint,
    baseMinor,
    mandatoryFeesMinor,
    taxMinor,
    discountMinor,
    optionalTipMinor,
    optionalAddonMinor,
    allInMinor,
    feeRatioBps,
    lines,
    promoCues,
    hasPricing: baseMinor > 0 && allInMinor > 0,
  };
}

export interface ShareTargetPayload {
  title: string;
  text: string;
  rawUrl: string;
  cleanUrl: string | null;
  combinedText: string;
}

export function parseShareTargetSearch(search: string): ShareTargetPayload {
  const params = new URLSearchParams(search);
  const title = params.get('title')?.trim() ?? '';
  const text = params.get('text')?.trim() ?? '';
  const rawUrl = params.get('url')?.trim() ?? '';
  let cleanUrl: string | null = null;
  if (rawUrl) {
    try {
      cleanUrl = stripTrackingParams(new URL(rawUrl));
    } catch {
      cleanUrl = null;
    }
  }
  const combinedText = [title, text, cleanUrl ?? ''].filter(Boolean).join('\n');
  return { title, text, rawUrl, cleanUrl, combinedText };
}

export async function buildCompanionProofCardInput(args: {
  locale: LocaleCode;
  primary: ParsedMobileQuote;
  baseline?: ParsedMobileQuote | null;
  itemLabel: string;
  regionBucket: string;
  redactions: ProofCardRedactions;
  capturedAtIso?: string;
}): Promise<ProofCardInput> {
  const { locale, primary, baseline, itemLabel, regionBucket, redactions } = args;
  const capturedAtIso = args.capturedAtIso ?? new Date().toISOString();
  const hasBaseline = Boolean(baseline && baseline.hasPricing);

  const baselineCol: ProofCardColumn = hasBaseline && baseline
    ? {
        label: locale === 'zh-CN' ? '访客 / 官方直连' : 'Guest / Direct Baseline',
        tierLabel: baseline.tierFlag,
        baseMinor: baseline.baseMinor,
        mandatoryFeesMinor: baseline.mandatoryFeesMinor,
        taxMinor: baseline.taxMinor,
        discountMinor: baseline.discountMinor,
        optionalTipMinor: baseline.optionalTipMinor,
        optionalAddonMinor: baseline.optionalAddonMinor,
        allInMinor: baseline.allInMinor,
      }
    : {
        label: locale === 'zh-CN' ? '基础报价' : 'Base Quote',
        tierLabel: 'guest',
        baseMinor: primary.baseMinor,
        mandatoryFeesMinor: 0,
        taxMinor: 0,
        discountMinor: 0,
        optionalTipMinor: 0,
        optionalAddonMinor: 0,
        allInMinor: primary.baseMinor,
      };

  const currentCol: ProofCardColumn = {
    label: hasBaseline
      ? locale === 'zh-CN'
        ? '手机端实付报价'
        : 'Mobile Quoted Total'
      : locale === 'zh-CN'
        ? '含附加费总计'
        : 'All-In Total (Excl. Optional)',
    tierLabel: primary.tierFlag,
    baseMinor: primary.baseMinor,
    mandatoryFeesMinor: primary.mandatoryFeesMinor,
    taxMinor: primary.taxMinor,
    discountMinor: primary.discountMinor,
    optionalTipMinor: primary.optionalTipMinor,
    optionalAddonMinor: primary.optionalAddonMinor,
    allInMinor: primary.allInMinor,
  };

  const parityPrefix = (
    await sha256Hex(`${primary.merchant}|${primary.skuOrRouteHint}|${regionBucket}|${primary.currency}`)
  ).slice(0, 12);

  return {
    locale,
    merchant: primary.merchant,
    itemLabel: itemLabel.trim() || `${primary.merchant} quote`,
    skuOrRouteHint: primary.skuOrRouteHint || undefined,
    travelOrCheckDate: primary.dateHint,
    regionBucket: regionBucket || 'GLOBAL',
    currency: primary.currency,
    parityKeyPrefix: parityPrefix,
    extensionVersion: '1.0.0-companion',
    capturedAtIso,
    sourceKind: hasBaseline ? 'local_guest_snapshot' : 'drip_fee_xray',
    baseline: baselineCol,
    current: currentCol,
    policyNotes: primary.promoCues.length > 0 ? primary.promoCues : undefined,
    redactions,
    includeDisputeTemplate: true,
  };
}
