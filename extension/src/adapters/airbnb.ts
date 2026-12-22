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
  safeQueryAll,
} from './helpers.js';

const AIRBNB_PATTERNS: readonly RegExp[] = [
  /^https?:\/\/(?:[a-z0-9-]+\.)?airbnb\.com\/(?:s|rooms)\b/i,
  /^https?:\/\/(?:[a-z0-9-]+\.)?airbnb\.cn\/(?:s|rooms)\b/i,
];

const AIRBNB_ALLOWED_QUERY = [
  'check_in',
  'check_out',
  'adults',
  'children',
  'infants',
  'pets',
] as const;

function parseGuestsBucket(url: URL): string {
  const adults = parseInteger(url.searchParams.get('adults')) ?? 1;
  const children = parseInteger(url.searchParams.get('children')) ?? 0;
  return String(adults + children);
}

function normalizeDateToken(raw: string | null): string {
  if (!raw) return 'any';
  return raw.replace(/[^0-9]/g, '').slice(0, 8) || 'any';
}

function extractRoomId(pathOrHref: string): string {
  const match = pathOrHref.match(/\/rooms\/(\d+)/);
  return match?.[1] ?? '';
}

export const airbnbAdapter: SurfaceAdapter = {
  id: 'airbnb',
  version: '0.3.0',
  urlPatterns: AIRBNB_PATTERNS,

  matches(url: URL): boolean {
    const href = url.toString();
    return AIRBNB_PATTERNS.some((re) => re.test(href));
  },

  buildCleanCanonicalUrl(url: URL): string | null {
    if (!this.matches(url)) return null;
    return stripTrackingParams(url, AIRBNB_ALLOWED_QUERY);
  },

  parse(
    root: Document | Element,
    url: URL,
    selectors: Record<string, string>,
  ): PriceObservation[] {
    const sel = { ...DEFAULT_SELECTORS.airbnb, ...selectors };
    const isRoom = /\/rooms\/\d+/.test(url.pathname);
    const fallbackCurrency = url.hostname.endsWith('.cn') ? 'CNY' : 'USD';
    const checkIn = normalizeDateToken(url.searchParams.get('check_in'));
    const checkOut = normalizeDateToken(url.searchParams.get('check_out'));
    const guests = parseGuestsBucket(url);

    if (isRoom) {
      const selectorErrors: string[] = [];
      const scope = safeQuery(root, sel['roomRoot']) ?? root;
      const roomId = extractRoomId(url.pathname);
      const title = readText(root, sel['roomTitle']) ?? `Airbnb #${roomId || 'listing'}`;
      const toggleEl = safeQuery(root, sel['totalBeforeTaxesToggle']);
      const nativeTotalBeforeTaxes = Boolean(
        toggleEl &&
          toggleEl.getAttribute('aria-checked') !== 'false' &&
          toggleEl.getAttribute('aria-pressed') !== 'false',
      );

      const subtotal = readMoney(scope, sel['subtotal'], fallbackCurrency);
      const nightly = readMoney(scope, sel['nightlyRate'], fallbackCurrency);
      const nights = parseInteger(readText(scope, sel['nightsCount']));
      const cleaning = readMoney(scope, sel['cleaningFee'], fallbackCurrency);
      const service = readMoney(scope, sel['serviceFee'], fallbackCurrency);
      const tax = readMoney(scope, sel['tax'], fallbackCurrency);
      const discount = readMoney(scope, sel['discount'], fallbackCurrency);
      const total = readMoney(scope, sel['allInTotal'], fallbackCurrency);

      if (!subtotal && !nightly) selectorErrors.push('subtotal');
      if (!total) selectorErrors.push('allInTotal');

      const base =
        subtotal ??
        (nightly && nights
          ? { currency: nightly.currency, amountMinor: nightly.amountMinor * nights }
          : nightly);

      if (!base) {
        return [
          makeDegradedObservation(
            'airbnb',
            this.version,
            'listing',
            fallbackCurrency,
            selectorErrors.length ? selectorErrors : ['roomRoot', 'subtotal'],
            title,
          ),
        ];
      }

      const currency = total?.currency ?? base.currency;
      const fees: FeeLineItem[] = [];
      if (cleaning && cleaning.amountMinor > 0) {
        fees.push({
          code: 'cleaning',
          labelKey: 'feeCleaning',
          amountMinor: cleaning.amountMinor,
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
      if (tax && tax.amountMinor > 0 && !nativeTotalBeforeTaxes) {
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
      const allInMinor = total?.amountMinor ?? base.amountMinor + feeSum;
      const missingFeeDetails = !cleaning && !service && !total;
      const status = missingFeeDetails
        ? 'PARTIAL'
        : selectorErrors.length > 0
          ? 'PARTIAL'
          : 'OK';

      return [
        {
          merchant: 'airbnb',
          adapterVersion: this.version,
          status,
          pageKind: 'listing',
          displayLabel: title,
          skuOrRouteRaw: roomId ? `${roomId}:${checkIn}:${checkOut}:${guests}` : '',
          tierFlag: 'guest',
          promoFlag: discount && discount.amountMinor !== 0 ? 'coupon_applied' : 'none',
          basePrice: { currency, amountMinor: base.amountMinor },
          allInPrice: { currency, amountMinor: allInMinor },
          fees,
          promoPromises: [],
          selectorErrors,
          meta: {
            itemCount: nights ?? undefined,
            nativeTotalBeforeTaxes,
            missingFeeDetails,
          },
        },
      ];
    }

    // Search results page: inspect cards without guessing missing cleaning/service fees
    const cards = safeQueryAll(root, sel['card']);
    if (cards.length === 0) {
      return [
        makeDegradedObservation(
          'airbnb',
          this.version,
          'search_card',
          fallbackCurrency,
          ['card'],
        ),
      ];
    }

    const cardToggleEl = safeQuery(root, sel['totalBeforeTaxesToggle']);
    const nativeTotalBeforeTaxes = Boolean(
      cardToggleEl &&
        cardToggleEl.getAttribute('aria-checked') !== 'false' &&
        cardToggleEl.getAttribute('aria-pressed') !== 'false',
    );
    const observations: PriceObservation[] = [];

    for (const card of cards) {
      const title = readText(card, sel['cardTitle']) ?? 'Airbnb listing';
      const linkEl = safeQuery(card, sel['cardLink']);
      const href = linkEl?.getAttribute('href') ?? '';
      const roomId = extractRoomId(href);
      const nightly = readMoney(card, sel['cardNightly'], fallbackCurrency);
      const total = readMoney(card, sel['cardTotal'], fallbackCurrency);
      const selectorErrors: string[] = [];

      if (!nightly && !total) {
        selectorErrors.push('cardNightly', 'cardTotal');
        observations.push(
          makeDegradedObservation(
            'airbnb',
            this.version,
            'search_card',
            fallbackCurrency,
            selectorErrors,
            title,
          ),
        );
        continue;
      }

      const currency = total?.currency ?? nightly?.currency ?? fallbackCurrency;
      const baseMinor = nightly?.amountMinor ?? total?.amountMinor ?? 0;

      // Never invent hidden cleaning fees when the search card omits total.
      if (!total) {
        observations.push({
          merchant: 'airbnb',
          adapterVersion: this.version,
          status: 'PARTIAL',
          pageKind: 'search_card',
          displayLabel: title,
          skuOrRouteRaw: '',
          tierFlag: 'guest',
          promoFlag: 'none',
          basePrice: { currency, amountMinor: baseMinor },
          allInPrice: { currency, amountMinor: baseMinor },
          fees: [],
          promoPromises: [],
          selectorErrors: ['cardTotal'],
          meta: {
            nativeTotalBeforeTaxes,
            missingFeeDetails: true,
          },
        });
        continue;
      }

      const deltaMinor = Math.max(0, total.amountMinor - baseMinor);
      const fees: FeeLineItem[] =
        deltaMinor > 0
          ? [
              {
                code: 'other',
                labelKey: 'feeCombined',
                amountMinor: deltaMinor,
                mandatory: true,
              },
            ]
          : [];

      observations.push({
        merchant: 'airbnb',
        adapterVersion: this.version,
        status: 'OK',
        pageKind: 'search_card',
        displayLabel: title,
        skuOrRouteRaw: roomId ? `${roomId}:${checkIn}:${checkOut}:${guests}` : '',
        tierFlag: 'guest',
        promoFlag: 'none',
        basePrice: { currency, amountMinor: baseMinor },
        allInPrice: { currency, amountMinor: total.amountMinor },
        fees,
        promoPromises: [],
        selectorErrors,
        meta: {
          nativeTotalBeforeTaxes,
          missingFeeDetails: false,
        },
      });
    }

    return observations;
  },
};
