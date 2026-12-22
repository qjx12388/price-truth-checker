import {
  DEFAULT_SELECTORS,
  parseMoneyToMinor,
  stripTrackingParams,
  type FeeLineItem,
  type PriceObservation,
  type PromoPromise,
  type SurfaceAdapter,
} from '@price-truth-checker/shared';
import {
  makeDegradedObservation,
  parseInteger,
  readMoney,
  readText,
  safeQuery,
} from './helpers.js';

const TEMU_PATTERNS: readonly RegExp[] = [
  /^https?:\/\/(?:[a-z0-9-]+\.)?temu\.com\//i,
];

const CONDITIONAL_PROMO_RE =
  /(?:free\s+gift|gift\s+wheel|spin\s+(?:the\s+)?wheel|bonus\s+item|pick\s+\d+\s+free|min(?:imum)?\s+spend|orders?\s+over|claim\s+now|免费领|大转盘|砸金蛋|满\s*[\d¥$]+\s*(?:减|赠|包邮))/i;

function extractTemuGoodsId(url: URL, root: Document | Element, sel: string): string {
  const fromParam = url.searchParams.get('goods_id');
  if (fromParam && /^\d+$/.test(fromParam)) return fromParam;
  const pathMatch = url.pathname.match(/-g-(\d+)\.html/i);
  if (pathMatch?.[1]) return pathMatch[1];
  const el = safeQuery(root, sel);
  const attr =
    el?.getAttribute('data-goods-id') ?? el?.getAttribute('data-item-id');
  if (attr && /^\d+$/.test(attr)) return attr;
  return /checkout/i.test(url.pathname) ? 'checkout' : /cart/i.test(url.pathname) ? 'cart' : '';
}

function extractThresholdMinor(
  thresholdText: string | null,
  bannerText: string | null,
  finePrint: string | null,
  currency: string,
): number | undefined {
  if (thresholdText) {
    const parsed = parseMoneyToMinor(thresholdText, currency);
    if (parsed && parsed.amountMinor > 0) return parsed.amountMinor;
  }
  const combined = `${bannerText ?? ''} ${finePrint ?? ''}`;
  const match = combined.match(
    /(?:min(?:imum)?\s+spend|orders?\s+over|spend\s+at\s+least|reach|满)\s*([¥$€£]\s*\d[\d.,]*|\d[\d.,]*\s*(?:USD|CNY|EUR))/i,
  );
  if (match?.[1]) {
    const parsed = parseMoneyToMinor(match[1], currency);
    if (parsed && parsed.amountMinor > 0) return parsed.amountMinor;
  }
  return undefined;
}

function extractGiftCount(
  giftText: string | null,
  bannerText: string | null,
): number | undefined {
  const explicit = parseInteger(giftText);
  if (explicit !== null) return explicit;
  if (!bannerText) return undefined;
  const match = bannerText.match(/(\d+)\s*(?:free\s+gifts?|bonus\s+items?|件免费|个免费)/i);
  return match?.[1] ? parseInteger(match[1]) ?? undefined : undefined;
}

export const temuAdapter: SurfaceAdapter = {
  id: 'temu',
  version: '0.3.0',
  urlPatterns: TEMU_PATTERNS,

  matches(url: URL): boolean {
    const href = url.toString();
    return TEMU_PATTERNS.some((re) => re.test(href));
  },

  buildCleanCanonicalUrl(url: URL): string | null {
    if (!this.matches(url)) return null;
    return stripTrackingParams(url, ['goods_id']);
  },

  parse(
    root: Document | Element,
    url: URL,
    selectors: Record<string, string>,
  ): PriceObservation[] {
    const sel = { ...DEFAULT_SELECTORS.temu, ...selectors };
    const scope = safeQuery(root, sel['root']) ?? root;
    const fallbackCurrency = 'USD';
    const selectorErrors: string[] = [];

    const pageKind: PriceObservation['pageKind'] = /checkout/i.test(url.pathname)
      ? 'checkout'
      : /cart/i.test(url.pathname)
        ? 'cart'
        : 'listing';

    const title = readText(root, sel['itemTitle']) ?? 'Temu Order';
    const subtotal = readMoney(scope, sel['subtotal'], fallbackCurrency);
    const shipping = readMoney(scope, sel['shippingFee'], fallbackCurrency);
    const service = readMoney(scope, sel['serviceFee'], fallbackCurrency);
    const tax = readMoney(scope, sel['tax'], fallbackCurrency);
    const discount = readMoney(scope, sel['discount'], fallbackCurrency);
    const total = readMoney(scope, sel['allInTotal'], fallbackCurrency);

    const bannerText = readText(root, sel['promoBanner']);
    const finePrint = readText(root, sel['promoFinePrint']) ?? undefined;
    const thresholdRaw = readText(root, sel['promoThreshold']);
    const giftCountRaw = readText(root, sel['promoGiftCount']);

    if (!subtotal) selectorErrors.push('subtotal');
    if (!total) selectorErrors.push('allInTotal');

    if (!subtotal) {
      return [
        makeDegradedObservation(
          'temu',
          this.version,
          pageKind,
          fallbackCurrency,
          selectorErrors,
          title,
        ),
      ];
    }

    const currency = total?.currency ?? subtotal.currency;
    const fees: FeeLineItem[] = [];
    if (shipping && shipping.amountMinor > 0) {
      fees.push({
        code: 'delivery',
        labelKey: 'feeShipping',
        amountMinor: shipping.amountMinor,
        mandatory: true,
      });
    }
    if (service && service.amountMinor > 0) {
      fees.push({
        code: 'service',
        labelKey: 'feeService',
        amountMinor: service.amountMinor,
        mandatory: true,
      });
    }
    if (tax && tax.amountMinor > 0) {
      fees.push({
        code: 'tax',
        labelKey: 'feeTax',
        amountMinor: tax.amountMinor,
        mandatory: true,
      });
    }
    if (discount && discount.amountMinor !== 0) {
      fees.push({
        code: 'discount',
        labelKey: 'feeDiscount',
        amountMinor: -Math.abs(discount.amountMinor),
        mandatory: true,
      });
    }

    const feeSum = fees.reduce((acc, f) => acc + f.amountMinor, 0);
    const allInMinor = total?.amountMinor ?? Math.max(1, subtotal.amountMinor + feeSum);

    const thresholdMinor = extractThresholdMinor(
      thresholdRaw,
      bannerText,
      finePrint ?? null,
      currency,
    );
    const giftCount = extractGiftCount(giftCountRaw, bannerText);
    const combinedPromo = `${bannerText ?? ''} ${finePrint ?? ''}`.trim();
    const isConditional = Boolean(
      (bannerText && CONDITIONAL_PROMO_RE.test(combinedPromo)) ||
        thresholdMinor !== undefined ||
        giftCount !== undefined,
    );

    const promoPromises: PromoPromise[] = [];
    if (bannerText) {
      promoPromises.push({
        text: bannerText,
        capturedAtIso: new Date().toISOString(),
        finePrint,
      });
    }

    const goodsId = extractTemuGoodsId(url, root, sel['goodsId'] ?? '[data-goods-id]');
    const promoFlag: PriceObservation['promoFlag'] = isConditional
      ? 'promo_conditional'
      : discount && discount.amountMinor !== 0
        ? 'coupon_applied'
        : 'none';

    return [
      {
        merchant: 'temu',
        adapterVersion: this.version,
        status: selectorErrors.length > 0 ? 'PARTIAL' : 'OK',
        pageKind,
        displayLabel: title,
        skuOrRouteRaw: goodsId ? `temu:${goodsId}` : '',
        tierFlag: 'guest',
        promoFlag,
        basePrice: { currency, amountMinor: subtotal.amountMinor },
        allInPrice: { currency, amountMinor: allInMinor },
        fees,
        promoPromises,
        selectorErrors,
        meta: {
          promoConditionalFlag: isConditional || undefined,
          promoConditionCode: isConditional ? 'PROMO_CONDITIONAL' : undefined,
          promoThresholdMinor: thresholdMinor,
          promoGiftCount: giftCount,
          promoEligibilityFinePrint: finePrint,
        },
      },
    ];
  },
};
