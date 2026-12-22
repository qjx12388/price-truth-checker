import { parseMoneyToMinor } from '@price-truth-checker/shared';
import type {
  MerchantId,
  MoneyMinor,
  PriceObservation,
} from '@price-truth-checker/shared';

export function safeQuery(
  root: Document | Element,
  selector: string | undefined,
): Element | null {
  if (!selector) return null;
  try {
    return root.querySelector(selector);
  } catch {
    return null;
  }
}

export function safeQueryAll(
  root: Document | Element,
  selector: string | undefined,
): Element[] {
  if (!selector) return [];
  try {
    return Array.from(root.querySelectorAll(selector));
  } catch {
    return [];
  }
}

export function readText(
  root: Document | Element,
  selector: string | undefined,
): string | null {
  const el = safeQuery(root, selector);
  const text = el?.textContent?.trim();
  return text ? text.replace(/\s+/g, ' ') : null;
}

export function readMoney(
  root: Document | Element,
  selector: string | undefined,
  fallbackCurrency: string,
): MoneyMinor | null {
  const text = readText(root, selector);
  return parseMoneyToMinor(text, fallbackCurrency);
}

export function parseInteger(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const match = raw.match(/\d+/);
  if (!match) return null;
  const val = Number.parseInt(match[0], 10);
  return Number.isSafeInteger(val) && val > 0 ? val : null;
}

export function slugify(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function makeDegradedObservation(
  merchant: MerchantId,
  adapterVersion: string,
  pageKind: PriceObservation['pageKind'],
  currency: string,
  selectorErrors: string[],
  displayLabel = '',
): PriceObservation {
  return {
    merchant,
    adapterVersion,
    status: 'DEGRADED',
    pageKind,
    displayLabel,
    skuOrRouteRaw: '',
    tierFlag: 'guest',
    promoFlag: 'none',
    basePrice: { currency, amountMinor: 0 },
    allInPrice: { currency, amountMinor: 0 },
    fees: [],
    promoPromises: [],
    selectorErrors,
  };
}
