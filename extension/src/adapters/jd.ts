import {
  DEFAULT_SELECTORS,
  stripTrackingParams,
  type CouponAuditItem,
  type FeeLineItem,
  type PriceObservation,
  type SurfaceAdapter,
} from '@price-truth-checker/shared';
import {
  makeDegradedObservation,
  readMoney,
  readText,
  safeQuery,
  safeQueryAll,
  slugify,
} from './helpers.js';

const JD_PATTERNS: readonly RegExp[] = [
  /^https?:\/\/item\.jd\.com\//i,
  /^https?:\/\/cart\.jd\.com\//i,
  /^https?:\/\/trade\.jd\.com\//i,
];

function extractJdSkuId(url: URL): string {
  const match = url.pathname.match(/\/(\d+)\.html/);
  if (match?.[1]) return match[1];
  const param = url.searchParams.get('skuId');
  return param && /^\d+$/.test(param) ? param : '';
}

function classifyCoupon(rawText: string, el: Element): CouponAuditItem {
  const locked =
    el.getAttribute('data-eligible') === 'false' ||
    el.getAttribute('aria-disabled') === 'true' ||
    /(?:不可领取|擦肩而过|已抢光|无权限|不符合)/.test(rawText);

  if (locked) {
    return {
      label: rawText,
      kind: 'locked',
      eligible: false,
      reason: 'locked_or_excluded',
    };
  }
  if (/PLUS/i.test(rawText)) {
    return { label: rawText, kind: 'plus', eligible: true };
  }
  if (/(?:新人|首单)/.test(rawText)) {
    return { label: rawText, kind: 'new_user', eligible: true };
  }
  if (/满.*减/.test(rawText)) {
    return { label: rawText, kind: 'full_reduction', eligible: true };
  }
  return { label: rawText, kind: 'other', eligible: true };
}

export const jdAdapter: SurfaceAdapter = {
  id: 'jd',
  version: '0.3.0',
  urlPatterns: JD_PATTERNS,

  matches(url: URL): boolean {
    const href = url.toString();
    return JD_PATTERNS.some((re) => re.test(href));
  },

  buildCleanCanonicalUrl(url: URL): string | null {
    if (!this.matches(url)) return null;
    // Strip ALL tracking params on JD product pages
    return stripTrackingParams(url, []);
  },

  parse(
    root: Document | Element,
    url: URL,
    selectors: Record<string, string>,
  ): PriceObservation[] {
    const sel = { ...DEFAULT_SELECTORS.jd, ...selectors };
    const scope = safeQuery(root, sel['root']) ?? root;
    const fallbackCurrency = 'CNY';
    const selectorErrors: string[] = [];

    const pageKind: PriceObservation['pageKind'] = /trade\.jd\.com/i.test(
      url.hostname,
    )
      ? 'checkout'
      : /cart\.jd\.com/i.test(url.hostname)
        ? 'cart'
        : 'listing';

    const skuId = extractJdSkuId(url);
    const title = readText(root, sel['skuTitle']) ?? `JD SKU ${skuId || 'item'}`;
    const specLabel = readText(scope, sel['specActive']) ?? 'default';
    const regularPrice = readMoney(scope, sel['regularPrice'], fallbackCurrency);
    const plusPrice = readMoney(scope, sel['plusPrice'], fallbackCurrency);
    const strikePrice = readMoney(
      scope,
      sel['strikethroughPrice'],
      fallbackCurrency,
    );
    const shipping = readMoney(scope, sel['shippingFee'], fallbackCurrency);
    const discount = readMoney(scope, sel['discount'], fallbackCurrency);
    const settlementTotal = readMoney(
      scope,
      sel['settlementTotal'],
      fallbackCurrency,
    );
    const isFlashSale = Boolean(safeQuery(root, sel['flashSaleBadge']));
    const isMemberSession = Boolean(safeQuery(root, sel['memberBadge']));

    const couponEls = safeQueryAll(root, sel['couponChip']);
    const couponAudit: CouponAuditItem[] = couponEls
      .map((el) => {
        const txt = el.textContent?.trim().replace(/\s+/g, ' ') ?? '';
        return txt ? classifyCoupon(txt, el) : null;
      })
      .filter((item): item is CouponAuditItem => item !== null);

    const activeBase =
      isMemberSession && plusPrice ? plusPrice : regularPrice ?? plusPrice;

    if (!activeBase) {
      selectorErrors.push('regularPrice');
      return [
        makeDegradedObservation(
          'jd',
          this.version,
          pageKind,
          fallbackCurrency,
          selectorErrors,
          title,
        ),
      ];
    }

    const currency = settlementTotal?.currency ?? activeBase.currency;
    const fees: FeeLineItem[] = [];
    if (shipping && shipping.amountMinor > 0) {
      fees.push({
        code: 'delivery',
        labelKey: 'feeShipping',
        amountMinor: shipping.amountMinor,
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
    const allInMinor =
      settlementTotal?.amountMinor ?? Math.max(1, activeBase.amountMinor + feeSum);
    const specSlug = slugify(specLabel) || 'default';
    const promoFlag: PriceObservation['promoFlag'] = isFlashSale
      ? 'flash_sale'
      : discount && discount.amountMinor !== 0
        ? 'coupon_applied'
        : 'none';

    return [
      {
        merchant: 'jd',
        adapterVersion: this.version,
        status: selectorErrors.length > 0 ? 'PARTIAL' : 'OK',
        pageKind,
        displayLabel: title,
        skuOrRouteRaw: skuId ? `${skuId}:${specSlug}` : '',
        tierFlag: isMemberSession ? 'member_paid' : 'guest',
        promoFlag,
        basePrice: { currency, amountMinor: activeBase.amountMinor },
        allInPrice: { currency, amountMinor: allInMinor },
        fees,
        promoPromises: [],
        selectorErrors,
        meta: {
          specLabel,
          couponAudit,
          plusPriceMinor: plusPrice?.amountMinor,
          regularPriceMinor: regularPrice?.amountMinor,
          strikethroughPriceMinor: strikePrice?.amountMinor,
        },
      },
    ];
  },
};
