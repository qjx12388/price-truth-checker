import {
  DEFAULT_SELECTORS,
  stripTrackingParams,
  type FeeLineItem,
  type PriceObservation,
  type SurfaceAdapter,
} from '@price-truth-checker/shared';
import { buildDirectAirlinePrompt } from '../direct-links.js';
import {
  makeDegradedObservation,
  readMoney,
  readText,
  safeQuery,
  safeQueryAll,
  slugify,
} from './helpers.js';

const CTRIP_PATTERNS: readonly RegExp[] = [
  /^https?:\/\/flights\.ctrip\.com\//i,
  /^https?:\/\/(?:[a-z0-9-]+\.)?trip\.com\/flights\//i,
];

const CTRIP_ALLOWED_QUERY = ['dcity', 'acity', 'depdate', 'rdate', 'class'] as const;

function normalizeTripType(raw: string | null): 'one_way' | 'round_trip' {
  if (!raw) return 'one_way';
  return /(?:round|往返|return)/i.test(raw) ? 'round_trip' : 'one_way';
}

function normalizeBaggage(raw: string | null): 'with_bag' | 'no_bag' | 'unknown' {
  if (!raw) return 'unknown';
  if (/(?:无托运|no[_\s-]?bag|(?<!\d)0\s*kg\b|不含托运)/i.test(raw)) return 'no_bag';
  if (/(?:含托运|托运|with[_\s-]?bag|\d+\s*kg|\d+\s*pc)/i.test(raw)) {
    return 'with_bag';
  }
  return 'unknown';
}

function isCheckboxChecked(el: Element, checkboxSelector: string): boolean {
  const input = safeQuery(el, checkboxSelector);
  if (!input) {
    return (
      el.getAttribute('aria-checked') === 'true' ||
      el.getAttribute('data-state') === 'checked'
    );
  }
  if (
    input.getAttribute('aria-checked') === 'true' ||
    input.getAttribute('data-state') === 'checked'
  ) {
    return true;
  }
  if (input.hasAttribute('checked')) return true;
  return 'checked' in input && Boolean((input as HTMLInputElement).checked);
}

export const ctripAdapter: SurfaceAdapter = {
  id: 'ctrip',
  version: '0.3.0',
  urlPatterns: CTRIP_PATTERNS,

  matches(url: URL): boolean {
    const href = url.toString();
    return CTRIP_PATTERNS.some((re) => re.test(href));
  },

  buildCleanCanonicalUrl(url: URL): string | null {
    if (!this.matches(url)) return null;
    return stripTrackingParams(url, CTRIP_ALLOWED_QUERY);
  },

  parse(
    root: Document | Element,
    url: URL,
    selectors: Record<string, string>,
  ): PriceObservation[] {
    const sel = { ...DEFAULT_SELECTORS.ctrip, ...selectors };
    const scope = safeQuery(root, sel['root']) ?? root;
    const fallbackCurrency = url.hostname.endsWith('ctrip.com') ? 'CNY' : 'USD';
    const selectorErrors: string[] = [];

    const flightNo = readText(scope, sel['flightNo']) ?? '';
    const origin = (readText(scope, sel['origin']) ?? '').toUpperCase();
    const dest = (readText(scope, sel['dest']) ?? '').toUpperCase();
    const depDate = readText(scope, sel['depDate']) ?? '';
    const cabinClass = slugify(readText(scope, sel['cabinClass']) ?? 'economy') || 'economy';
    const tripType = normalizeTripType(readText(scope, sel['tripType']));
    const baggageFlag = normalizeBaggage(readText(scope, sel['baggageTier']));
    const codeshare = readText(scope, sel['codeshare']) ?? undefined;

    const baseFare = readMoney(scope, sel['baseFare'], fallbackCurrency);
    const airportFuelTax = readMoney(
      scope,
      sel['airportFuelTax'],
      fallbackCurrency,
    );
    const discount = readMoney(scope, sel['discount'], fallbackCurrency);
    const renderedTotal = readMoney(scope, sel['allInTotal'], fallbackCurrency);

    if (!baseFare) selectorErrors.push('baseFare');
    if (!renderedTotal) selectorErrors.push('allInTotal');

    if (!baseFare) {
      return [
        makeDegradedObservation(
          'ctrip',
          this.version,
          'checkout',
          fallbackCurrency,
          selectorErrors,
          flightNo || 'Ctrip Flight',
        ),
      ];
    }

    const currency = renderedTotal?.currency ?? baseFare.currency;
    const fees: FeeLineItem[] = [];
    if (airportFuelTax && airportFuelTax.amountMinor > 0) {
      fees.push({
        code: 'tax',
        labelKey: 'feeAirportFuelTax',
        amountMinor: airportFuelTax.amountMinor,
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

    // Detect pre-checked optional add-on bundles (insurance, lounge, fast-track)
    let addonTotalMinor = 0;
    const addonItems = safeQueryAll(scope, sel['addonItem']);
    for (const item of addonItems) {
      const checked = isCheckboxChecked(
        item,
        sel['addonCheckbox'] ?? 'input[type="checkbox"]',
      );
      if (!checked) continue;
      const addonPrice = readMoney(item, sel['addonPrice'], currency);
      if (addonPrice && addonPrice.amountMinor > 0) {
        addonTotalMinor += addonPrice.amountMinor;
        fees.push({
          code: 'addon_bundle',
          labelKey: 'feeAddonBundle',
          amountMinor: addonPrice.amountMinor,
          mandatory: false,
        });
      }
    }

    const taxMinor = airportFuelTax?.amountMinor ?? 0;
    const discountMinor = discount ? Math.abs(discount.amountMinor) : 0;
    const nonBundledSubtotalMinor = Math.max(
      1,
      baseFare.amountMinor + taxMinor - discountMinor,
    );

    const allInMinor = renderedTotal
      ? Math.max(1, renderedTotal.amountMinor - addonTotalMinor)
      : nonBundledSubtotalMinor;

    const depToken = depDate.replace(/[^0-9]/g, '').slice(0, 8) || 'any';
    const hasRoute = Boolean(origin && dest && flightNo);
    const skuOrRouteRaw = hasRoute
      ? `${origin}-${dest}:${depToken}:${flightNo.toUpperCase()}:${cabinClass}:${tripType}:${baggageFlag}`
      : '';

    const displayLabel = [
      flightNo || 'Flight',
      origin && dest ? `${origin}→${dest}` : '',
      depDate,
    ]
      .filter(Boolean)
      .join(' ');

    const directLookupPrompt = buildDirectAirlinePrompt({
      flightNo,
      codeshare,
      depDate,
      origin,
      dest,
    });

    return [
      {
        merchant: 'ctrip',
        adapterVersion: this.version,
        status: selectorErrors.length > 0 ? 'PARTIAL' : 'OK',
        pageKind: 'checkout',
        displayLabel,
        skuOrRouteRaw,
        tierFlag: 'guest',
        promoFlag: addonTotalMinor > 0 ? 'bundled_addon' : 'none',
        basePrice: { currency, amountMinor: baseFare.amountMinor },
        allInPrice: { currency, amountMinor: allInMinor },
        fees,
        promoPromises: [],
        directLookupPrompt,
        selectorErrors,
        meta: {
          nonBundledSubtotalMinor,
          tripType,
          baggageFlag,
          cabinClass,
        },
      },
    ];
  },
};
