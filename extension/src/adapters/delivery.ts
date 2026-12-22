import {
  DEFAULT_SELECTORS,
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
  slugify,
} from './helpers.js';

function createDeliveryAdapter(
  id: 'instacart' | 'doordash',
  patterns: readonly RegExp[],
): SurfaceAdapter {
  return {
    id,
    version: '0.1.0',
    urlPatterns: patterns,

    matches(url: URL): boolean {
      const href = url.toString();
      return patterns.some((re) => re.test(href));
    },

    buildCleanCanonicalUrl(url: URL): string | null {
      if (!this.matches(url)) return null;
      return stripTrackingParams(url);
    },

    parse(
      root: Document | Element,
      url: URL,
      selectors: Record<string, string>,
    ): PriceObservation[] {
      const sel = { ...DEFAULT_SELECTORS[id], ...selectors };
      const scope = safeQuery(root, sel['root']) ?? root;
      const isCheckout = /checkout/i.test(url.pathname);
      const pageKind: PriceObservation['pageKind'] = isCheckout
        ? 'checkout'
        : 'cart';
      const fallbackCurrency = 'USD';
      const selectorErrors: string[] = [];

      const storeName = readText(root, sel['storeName']) ?? id;
      const subtotal = readMoney(scope, sel['itemSubtotal'], fallbackCurrency);
      const delivery = readMoney(scope, sel['deliveryFee'], fallbackCurrency);
      const service = readMoney(scope, sel['serviceFee'], fallbackCurrency);
      const regulatory = readMoney(
        scope,
        sel['regulatoryFee'],
        fallbackCurrency,
      );
      const smallOrder = readMoney(
        scope,
        sel['smallOrderFee'],
        fallbackCurrency,
      );
      const priority = readMoney(scope, sel['priorityFee'], fallbackCurrency);
      const tax = readMoney(scope, sel['tax'], fallbackCurrency);
      const tip = readMoney(scope, sel['tip'], fallbackCurrency);
      const discount = readMoney(scope, sel['discount'], fallbackCurrency);
      const renderedTotal = readMoney(scope, sel['allInTotal'], fallbackCurrency);
      const markupNotice = Boolean(safeQuery(scope, sel['markupFlag']));
      const itemCount = parseInteger(readText(scope, sel['itemCount']));

      if (!subtotal) selectorErrors.push('itemSubtotal');
      if (!renderedTotal) selectorErrors.push('allInTotal');

      if (!subtotal) {
        return [
          makeDegradedObservation(
            id,
            this.version,
            pageKind,
            fallbackCurrency,
            selectorErrors,
            storeName,
          ),
        ];
      }

      const currency = renderedTotal?.currency ?? subtotal.currency;
      const fees: FeeLineItem[] = [];

      if (delivery && delivery.amountMinor > 0) {
        fees.push({
          code: 'delivery',
          labelKey: 'feeDelivery',
          amountMinor: delivery.amountMinor,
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
      if (regulatory && regulatory.amountMinor > 0) {
        fees.push({
          code: 'regulatory',
          labelKey: 'feeRegulatory',
          amountMinor: regulatory.amountMinor,
          mandatory: true,
        });
      }
      if (smallOrder && smallOrder.amountMinor > 0) {
        fees.push({
          code: 'other',
          labelKey: 'feeSmallOrder',
          amountMinor: smallOrder.amountMinor,
          mandatory: true,
        });
      }
      if (priority && priority.amountMinor > 0) {
        fees.push({
          code: 'other',
          labelKey: 'feePriority',
          amountMinor: priority.amountMinor,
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
      // Tips are strictly isolated as discretionary (mandatory: false)
      if (tip && tip.amountMinor > 0) {
        fees.push({
          code: 'tip',
          labelKey: 'feeTip',
          amountMinor: tip.amountMinor,
          mandatory: false,
        });
      }

      const mandatoryAndTaxNet = fees
        .filter((f) => f.mandatory)
        .reduce((acc, f) => acc + f.amountMinor, 0);
      const tipMinor = tip && tip.amountMinor > 0 ? tip.amountMinor : 0;

      // Exclude optional tip from mandatory all-in total so junk-fee % is never inflated by tips
      const computedExTip = subtotal.amountMinor + mandatoryAndTaxNet;
      const allInExTip = renderedTotal
        ? Math.max(1, renderedTotal.amountMinor - tipMinor)
        : Math.max(1, computedExTip);

      // Extract local Promo Promise banner (FR-03 / EN-EA-035)
      const promoPromises: PromoPromise[] = [];
      const promoText = readText(root, sel['promoBanner']);
      if (promoText) {
        const finePrint = readText(root, sel['promoFinePrint']) ?? undefined;
        promoPromises.push({
          text: promoText,
          capturedAtIso: new Date().toISOString(),
          finePrint,
        });
      }

      const storeSlug = slugify(storeName) || id;
      const status = selectorErrors.length > 0 ? 'PARTIAL' : 'OK';

      return [
        {
          merchant: id,
          adapterVersion: this.version,
          status,
          pageKind,
          displayLabel: storeName,
          skuOrRouteRaw: `fee_profile:${id}:${storeSlug}`,
          tierFlag: 'guest',
          promoFlag: discount && discount.amountMinor !== 0 ? 'coupon_applied' : 'none',
          basePrice: { currency, amountMinor: subtotal.amountMinor },
          allInPrice: { currency, amountMinor: allInExTip },
          fees,
          promoPromises,
          selectorErrors,
          meta: {
            itemCount: itemCount ?? undefined,
            itemMarkupFlag: markupNotice,
          },
        },
      ];
    },
  };
}

export const instacartAdapter = createDeliveryAdapter('instacart', [
  /^https?:\/\/(?:[a-z0-9-]+\.)?instacart\.com\//i,
]);

export const doordashAdapter = createDeliveryAdapter('doordash', [
  /^https?:\/\/(?:[a-z0-9-]+\.)?doordash\.com\//i,
]);
