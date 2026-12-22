import {
  DEFAULT_SELECTORS,
  stripTrackingParams,
  type FeeLineItem,
  type PriceObservation,
  type SurfaceAdapter,
} from '@price-truth-checker/shared';
import {
  makeDegradedObservation,
  parseInteger,
  readMoney,
  readText,
  safeQuery,
  slugify,
} from './helpers.js';

const TM_PATTERNS: readonly RegExp[] = [
  /^https?:\/\/(?:[a-z0-9-]+\.)?ticketmaster\.com\/(?:event|checkout)\b/i,
];

function extractEventId(url: URL): string {
  const pathMatch = url.pathname.match(/\/event\/([A-Za-z0-9]+)/);
  if (pathMatch?.[1]) return pathMatch[1].toUpperCase();
  const qEvent = url.searchParams.get('event_id') ?? url.searchParams.get('edp');
  return qEvent ? qEvent.toUpperCase() : 'event';
}

export const ticketmasterAdapter: SurfaceAdapter = {
  id: 'ticketmaster',
  version: '0.1.0',
  urlPatterns: TM_PATTERNS,

  matches(url: URL): boolean {
    const href = url.toString();
    return TM_PATTERNS.some((re) => re.test(href));
  },

  buildCleanCanonicalUrl(url: URL): string | null {
    if (!this.matches(url)) return null;
    return stripTrackingParams(url, ['event_id']);
  },

  parse(
    root: Document | Element,
    url: URL,
    selectors: Record<string, string>,
  ): PriceObservation[] {
    const sel = { ...DEFAULT_SELECTORS.ticketmaster, ...selectors };
    const scope = safeQuery(root, sel['root']) ?? root;
    const pageKind: PriceObservation['pageKind'] = /checkout/i.test(url.pathname)
      ? 'checkout'
      : 'listing';
    const fallbackCurrency = 'USD';
    const selectorErrors: string[] = [];

    const eventTitle = readText(root, sel['eventTitle']) ?? 'Ticketmaster Event';
    const section = readText(scope, sel['section']) ?? 'general';
    const quantity = parseInteger(readText(scope, sel['quantity'])) ?? 1;
    const faceValue = readMoney(scope, sel['faceValue'], fallbackCurrency);
    const facility = readMoney(scope, sel['facilityFee'], fallbackCurrency);
    const service = readMoney(scope, sel['serviceFee'], fallbackCurrency);
    const orderProc = readMoney(
      scope,
      sel['orderProcessingFee'],
      fallbackCurrency,
    );
    const tax = readMoney(scope, sel['tax'], fallbackCurrency);
    const discount = readMoney(scope, sel['discount'], fallbackCurrency);
    const total = readMoney(scope, sel['allInTotal'], fallbackCurrency);
    const isResale = Boolean(safeQuery(root, sel['resaleBadge']));
    const isDynamic = Boolean(safeQuery(root, sel['dynamicBadge']));

    if (!faceValue) selectorErrors.push('faceValue');
    if (!total) selectorErrors.push('allInTotal');

    if (!faceValue) {
      return [
        makeDegradedObservation(
          'ticketmaster',
          this.version,
          pageKind,
          fallbackCurrency,
          selectorErrors,
          eventTitle,
        ),
      ];
    }

    const currency = total?.currency ?? faceValue.currency;
    const fees: FeeLineItem[] = [];
    if (facility && facility.amountMinor > 0) {
      fees.push({
        code: 'facility',
        labelKey: 'feeFacility',
        amountMinor: facility.amountMinor,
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
    if (orderProc && orderProc.amountMinor > 0) {
      fees.push({
        code: 'order_processing',
        labelKey: 'feeOrderProcessing',
        amountMinor: orderProc.amountMinor,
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
    const allInMinor = total?.amountMinor ?? Math.max(1, faceValue.amountMinor + feeSum);
    const eventId = extractEventId(url);
    const sectionSlug = slugify(section) || 'general';
    const status = selectorErrors.length > 0 ? 'PARTIAL' : 'OK';

    return [
      {
        merchant: 'ticketmaster',
        adapterVersion: this.version,
        status,
        pageKind,
        displayLabel: `${eventTitle} · ${section}`,
        skuOrRouteRaw: `${eventId}:${sectionSlug}:${isResale ? 'resale' : 'primary'}`,
        tierFlag: 'guest',
        promoFlag: isResale ? 'resale' : 'none',
        basePrice: { currency, amountMinor: faceValue.amountMinor },
        allInPrice: { currency, amountMinor: allInMinor },
        fees,
        promoPromises: [],
        selectorErrors,
        meta: {
          itemCount: quantity,
          dynamicPricing: isDynamic,
        },
      },
    ];
  },
};
