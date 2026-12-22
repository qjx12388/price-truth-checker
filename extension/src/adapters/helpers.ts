import { parseMoneyToMinor } from '@price-truth-checker/shared';
import type {
  MerchantId,
  MoneyMinor,
  PriceObservation,
} from '@price-truth-checker/shared';

/**
 * Split a comma-separated CSS fallback chain while respecting quotes and parentheses.
 */
function splitSelectorChain(selector: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let parenDepth = 0;
  let bracketDepth = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const ch = selector[i]!;
    if (quote) {
      current += ch;
      if (ch === quote && selector[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')' && parenDepth > 0) parenDepth -= 1;
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']' && bracketDepth > 0) bracketDepth -= 1;
    else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      const trimmed = current.trim();
      if (trimmed) parts.push(trimmed);
      current = '';
      continue;
    }
    current += ch;
  }
  const tail = current.trim();
  if (tail) parts.push(tail);
  return parts;
}

/**
 * Execute an ordered selector fallback chain: returns the first match from the
 * highest-priority selector that matches (not merely earliest in DOM order).
 */
export function safeQuery(
  root: Document | Element,
  selector: string | undefined,
): Element | null {
  if (!selector) return null;
  for (const candidate of splitSelectorChain(selector)) {
    try {
      const match = root.querySelector(candidate);
      if (match) return match;
    } catch {
      // Skip invalid candidate and continue fallback chain
    }
  }
  return null;
}

export function safeQueryAll(
  root: Document | Element,
  selector: string | undefined,
): Element[] {
  if (!selector) return [];
  for (const candidate of splitSelectorChain(selector)) {
    try {
      const matches = Array.from(root.querySelectorAll(candidate));
      if (matches.length > 0) return matches;
    } catch {
      // Skip invalid candidate and continue fallback chain
    }
  }
  return [];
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
