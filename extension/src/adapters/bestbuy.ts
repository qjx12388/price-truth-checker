import {
  DEFAULT_SELECTORS,
  stripTrackingParams,
  type FeeLineItem,
  type PriceMatchChecklistItem,
  type PriceObservation,
  type SurfaceAdapter,
} from '@price-truth-checker/shared';
import {
  makeDegradedObservation,
  readMoney,
  readText,
  safeQuery,
} from './helpers.js';

const BESTBUY_PATTERNS: readonly RegExp[] = [
  /^https?:\/\/(?:[a-z0-9-]+\.)?bestbuy\.com\//i,
];

function extractBestBuySku(url: URL, root: Document | Element, sel: string): string {
  const fromQuery = url.searchParams.get('skuId');
  if (fromQuery && /^\d+$/.test(fromQuery)) return fromQuery;
  const fromPath = url.pathname.match(/\/(\d{6,8})\.p\b/i);
  if (fromPath?.[1]) return fromPath[1];
  const el = safeQuery(root, sel);
  const attr =
    el?.getAttribute('data-sku-id') ?? el?.getAttribute('content');
  if (attr && /^\d+$/.test(attr)) return attr;
  const textMatch = el?.textContent?.match(/\b(\d{6,8})\b/);
  return textMatch?.[1] ?? '';
}

function buildPriceMatchChecklist(
  root: Document | Element,
  sel: Record<string, string>,
  hasMemberGate: boolean,
): PriceMatchChecklistItem[] {
  const items: PriceMatchChecklistItem[] = [];
  const competitorText = readText(root, sel['competitorList']);
  const policyText = readText(root, sel['priceMatchPolicy']);
  const memberGateText = readText(root, sel['memberGateNote']);
  const repriceText = readText(root, sel['repricePolicy']);
  const exclusionsText = readText(root, sel['exclusionsNote']);

  if (competitorText || policyText) {
    const restricted = Boolean(
      policyText && /(?:not\s+eligible|excluded|ineligible)/i.test(policyText),
    );
    items.push({
      code: 'competitor_match',
      eligible: restricted ? false : true,
      label: 'Competitor Price-Match Guarantee',
      detail: competitorText ?? policyText ?? '',
    });
  }

  if (memberGateText || hasMemberGate) {
    items.push({
      code: 'member_gate',
      eligible: null,
      label: 'My Best Buy Plus / Total Window',
      detail:
        memberGateText ??
        '60-day return & member price-match window applies only to active Plus/Total memberships.',
    });
  }

  if (repriceText) {
    const refused = /(?:no\s+re-?pric|refus|cannot\s+adjust|lost\s+order)/i.test(
      repriceText,
    );
    items.push({
      code: 'order_reprice',
      eligible: refused ? false : null,
      label: 'Post-Purchase / Lost-Order Re-Pricing',
      detail: repriceText,
    });
  }

  if (exclusionsText) {
    items.push({
      code: 'exclusions',
      eligible: false,
      label: 'Exclusions & Fine Print',
      detail: exclusionsText,
    });
  }

  return items;
}

export const bestbuyAdapter: SurfaceAdapter = {
  id: 'bestbuy',
  version: '0.3.0',
  urlPatterns: BESTBUY_PATTERNS,

  matches(url: URL): boolean {
    const href = url.toString();
    return BESTBUY_PATTERNS.some((re) => re.test(href));
  },

  buildCleanCanonicalUrl(url: URL): string | null {
    if (!this.matches(url)) return null;
    return stripTrackingParams(url, ['skuId']);
  },

  parse(
    root: Document | Element,
    url: URL,
    selectors: Record<string, string>,
  ): PriceObservation[] {
    const sel = { ...DEFAULT_SELECTORS.bestbuy, ...selectors };
    const scope = safeQuery(root, sel['root']) ?? root;
    const fallbackCurrency = 'USD';
    const selectorErrors: string[] = [];

    const pageKind: PriceObservation['pageKind'] = /checkout/i.test(url.pathname)
      ? 'checkout'
      : /cart/i.test(url.pathname)
        ? 'cart'
        : 'listing';

    const skuId = extractBestBuySku(
      url,
      root,
      sel['skuId'] ?? '[data-testid="sku-id"]',
    );
    const title = readText(root, sel['skuTitle']) ?? `Best Buy SKU ${skuId || 'item'}`;
    const regularPrice = readMoney(scope, sel['regularPrice'], fallbackCurrency);
    const memberPlusPrice = readMoney(scope, sel['memberPlusPrice'], fallbackCurrency);
    const memberTotalPrice = readMoney(scope, sel['memberTotalPrice'], fallbackCurrency);
    const memberSessionText = readText(root, sel['memberSession']);
    const shipping = readMoney(scope, sel['shippingFee'], fallbackCurrency);
    const tax = readMoney(scope, sel['tax'], fallbackCurrency);
    const discount = readMoney(scope, sel['discount'], fallbackCurrency);
    const renderedTotal = readMoney(scope, sel['allInTotal'], fallbackCurrency);

    const hasMemberGate = Boolean(memberPlusPrice || memberTotalPrice);
    const isTotalSession = Boolean(memberSessionText && /total/i.test(memberSessionText));
    const isPlusSession = Boolean(memberSessionText && /plus/i.test(memberSessionText));
    const isMemberSession = isTotalSession || isPlusSession || Boolean(memberSessionText);

    const activeBase =
      (isTotalSession && memberTotalPrice) ||
      (isPlusSession && memberPlusPrice) ||
      regularPrice ||
      memberPlusPrice ||
      memberTotalPrice;

    if (!activeBase) {
      selectorErrors.push('regularPrice');
      return [
        makeDegradedObservation(
          'bestbuy',
          this.version,
          pageKind,
          fallbackCurrency,
          selectorErrors,
          title,
        ),
      ];
    }

    const currency = renderedTotal?.currency ?? activeBase.currency;
    const fees: FeeLineItem[] = [];
    if (shipping && shipping.amountMinor > 0) {
      fees.push({
        code: 'delivery',
        labelKey: 'feeShipping',
        amountMinor: shipping.amountMinor,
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
    const allInMinor =
      renderedTotal?.amountMinor ?? Math.max(1, activeBase.amountMinor + feeSum);
    const priceMatchChecklist = buildPriceMatchChecklist(root, sel, hasMemberGate);

    return [
      {
        merchant: 'bestbuy',
        adapterVersion: this.version,
        status: selectorErrors.length > 0 ? 'PARTIAL' : 'OK',
        pageKind,
        displayLabel: title,
        skuOrRouteRaw: skuId ? `bestbuy:${skuId}` : '',
        tierFlag: isMemberSession ? 'member_paid' : 'guest',
        promoFlag: discount && discount.amountMinor !== 0 ? 'coupon_applied' : 'none',
        basePrice: { currency, amountMinor: activeBase.amountMinor },
        allInPrice: { currency, amountMinor: allInMinor },
        fees,
        promoPromises: [],
        selectorErrors,
        meta: {
          regularPriceMinor: regularPrice?.amountMinor,
          memberPlusPriceMinor: memberPlusPrice?.amountMinor,
          memberTotalPriceMinor: memberTotalPrice?.amountMinor,
          membershipTierLabel: memberSessionText ?? undefined,
          priceMatchChecklist:
            priceMatchChecklist.length > 0 ? priceMatchChecklist : undefined,
        },
      },
    ];
  },
};
