import type { FeeLineItem, MerchantId, MoneyMinor } from './types.js';

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK']);

export function getCurrencyDecimals(currency: string): number {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 0 : 2;
}

function detectCurrency(raw: string, fallbackCurrency: string): string {
  const upper = raw.toUpperCase();
  if (upper.includes('US$') || upper.includes('USD')) return 'USD';
  if (upper.includes('CA$') || upper.includes('CAD')) return 'CAD';
  if (upper.includes('AU$') || upper.includes('AUD')) return 'AUD';
  if (upper.includes('CN¥') || upper.includes('RMB') || upper.includes('CNY')) {
    return 'CNY';
  }
  if (upper.includes('JP¥') || upper.includes('JPY')) return 'JPY';
  if (upper.includes('EUR') || raw.includes('€')) return 'EUR';
  if (upper.includes('GBP') || raw.includes('£')) return 'GBP';
  if (upper.includes('KRW') || raw.includes('₩')) return 'KRW';
  if (raw.includes('¥') || raw.includes('￥')) {
    return fallbackCurrency.toUpperCase() === 'JPY' ? 'JPY' : 'CNY';
  }
  if (raw.includes('$')) {
    return fallbackCurrency.toUpperCase() || 'USD';
  }
  return fallbackCurrency.toUpperCase() || 'USD';
}

/**
 * Parse a localized price string into exact integer minor units with zero float arithmetic.
 * Supports: "$1,234.56", "¥1,299.00", "1.234,56 €", "1 234,56 €", "-$10.00", "−¥20", "¥1,200" (JPY).
 */
export function parseMoneyToMinor(
  raw: string | null | undefined,
  fallbackCurrency = 'USD',
): MoneyMinor | null {
  if (!raw) return null;
  const normalized = raw.replace(/\u00a0/g, ' ').replace(/\u2212/g, '-').trim();
  if (!normalized) return null;

  const isNegative =
    /(?:^|[^\d])-(?:\s*[^\d\s]{0,4})?\s*\d/.test(normalized) ||
    /^\(.*\)$/.test(normalized);

  const match = normalized.match(/\d[\d.,\s]*\d|\d/);
  if (!match) return null;

  let numeric = match[0].replace(/\s+/g, '');
  const currency = detectCurrency(normalized, fallbackCurrency);
  const decimals = getCurrencyDecimals(currency);

  const lastDot = numeric.lastIndexOf('.');
  const lastComma = numeric.lastIndexOf(',');

  let intPart = '';
  let fracPart = '';

  if (lastDot !== -1 && lastComma !== -1) {
    // Whichever separator appears last is the decimal mark.
    if (lastComma > lastDot) {
      intPart = numeric.slice(0, lastComma).replace(/[.,]/g, '');
      fracPart = numeric.slice(lastComma + 1);
    } else {
      intPart = numeric.slice(0, lastDot).replace(/[.,]/g, '');
      fracPart = numeric.slice(lastDot + 1);
    }
  } else if (lastComma !== -1) {
    const afterComma = numeric.slice(lastComma + 1);
    const commaCount = (numeric.match(/,/g) ?? []).length;
    if (commaCount === 1 && afterComma.length > 0 && afterComma.length <= 2 && decimals > 0) {
      intPart = numeric.slice(0, lastComma).replace(/,/g, '');
      fracPart = afterComma;
    } else {
      intPart = numeric.replace(/,/g, '');
      fracPart = '';
    }
  } else if (lastDot !== -1) {
    const afterDot = numeric.slice(lastDot + 1);
    const dotCount = (numeric.match(/\./g) ?? []).length;
    if (dotCount === 1 && decimals === 0 && afterDot.length === 3) {
      // Zero-decimal thousands separator like "1.200" JPY
      intPart = numeric.replace(/\./g, '');
      fracPart = '';
    } else if (dotCount > 1 && afterDot.length === 3) {
      intPart = numeric.replace(/\./g, '');
      fracPart = '';
    } else {
      intPart = numeric.slice(0, lastDot).replace(/\./g, '');
      fracPart = afterDot;
    }
  } else {
    intPart = numeric;
    fracPart = '';
  }

  if (!/^\d+$/.test(intPart)) return null;
  if (fracPart && !/^\d+$/.test(fracPart)) return null;

  let fracScaled = 0;
  let carry = 0;
  if (decimals === 0) {
    if (fracPart.length > 0 && Number(fracPart[0]) >= 5) {
      carry = 1;
    }
  } else {
    const padded = fracPart.padEnd(decimals + 1, '0');
    const kept = padded.slice(0, decimals);
    const roundDigit = Number(padded[decimals] ?? '0');
    fracScaled = Number(kept);
    if (roundDigit >= 5) {
      fracScaled += 1;
      const base = 10 ** decimals;
      if (fracScaled >= base) {
        fracScaled -= base;
        carry = 1;
      }
    }
  }

  const scale = 10 ** decimals;
  const intVal = Number(intPart);
  if (!Number.isSafeInteger(intVal)) return null;
  const absMinor = (intVal + carry) * scale + fracScaled;
  if (!Number.isSafeInteger(absMinor)) return null;

  const amountMinor = isNegative && absMinor > 0 ? -absMinor : absMinor;
  return { currency, amountMinor };
}

export interface FeeBreakdown {
  baseMinor: number;
  mandatoryFeesMinor: number;
  taxMinor: number;
  discountMinor: number; // positive magnitude
  optionalTipMinor: number;
  optionalAddonMinor: number;
  allInMinor: number;
  computedAllInMinor: number;
  feeDeltaMinor: number;
  feeRatioBps: number;
  truePlatformFeeBps: number;
  reconcilesWithinOneUnit: boolean;
}

export function computeFeeBreakdown(
  baseMinor: number,
  allInMinor: number,
  fees: readonly FeeLineItem[],
): FeeBreakdown {
  let mandatoryFeesMinor = 0;
  let taxMinor = 0;
  let discountMinor = 0;
  let optionalTipMinor = 0;
  let optionalAddonMinor = 0;

  for (const fee of fees) {
    if (fee.code === 'discount') {
      discountMinor += Math.abs(fee.amountMinor);
    } else if (fee.code === 'tax') {
      taxMinor += fee.amountMinor;
    } else if (fee.code === 'tip') {
      optionalTipMinor += fee.amountMinor;
    } else if (fee.code === 'addon_bundle' && !fee.mandatory) {
      optionalAddonMinor += fee.amountMinor;
    } else if (fee.mandatory) {
      mandatoryFeesMinor += fee.amountMinor;
    } else {
      optionalAddonMinor += fee.amountMinor;
    }
  }

  const computedAllInMinor =
    baseMinor + mandatoryFeesMinor + taxMinor - discountMinor;
  const feeDeltaMinor = allInMinor - baseMinor;
  const feeRatioBps = computeDeltaBps(baseMinor, allInMinor);
  const truePlatformFeeBps = computeRatioBps(mandatoryFeesMinor, baseMinor);

  return {
    baseMinor,
    mandatoryFeesMinor,
    taxMinor,
    discountMinor,
    optionalTipMinor,
    optionalAddonMinor,
    allInMinor,
    computedAllInMinor,
    feeDeltaMinor,
    feeRatioBps,
    truePlatformFeeBps,
    reconcilesWithinOneUnit: Math.abs(allInMinor - computedAllInMinor) <= 1,
  };
}

/**
 * Compute integer basis points (1% = 100 bps) for (numerator / denominator) using BigInt rounding.
 */
export function computeRatioBps(numerator: number, denominator: number): number {
  if (denominator <= 0 || numerator === 0) return 0;
  const n = BigInt(numerator) * 10000n;
  const d = BigInt(denominator);
  const sign = n < 0n ? -1n : 1n;
  const absN = n < 0n ? -n : n;
  const rounded = (absN + d / 2n) / d;
  return Number(sign * rounded);
}

export function computeDeltaBps(baseMinor: number, currentMinor: number): number {
  return computeRatioBps(currentMinor - baseMinor, baseMinor);
}

export function formatPctFromBps(bps: number, signed = false): string {
  const neg = bps < 0;
  const absBps = Math.abs(bps);
  // Display with 1 decimal place rounded half-up from integer bps
  const tenths = Math.floor((absBps + 5) / 10);
  const whole = Math.floor(tenths / 10);
  const frac = tenths % 10;
  const prefix = neg ? '-' : signed && absBps > 0 ? '+' : '';
  return `${prefix}${whole}.${frac}%`;
}

function currencySymbol(currency: string): string {
  switch (currency.toUpperCase()) {
    case 'USD':
      return '$';
    case 'CNY':
      return '¥';
    case 'JPY':
      return 'JP¥';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'KRW':
      return '₩';
    default:
      return `${currency.toUpperCase()} `;
  }
}

function addThousandsCommas(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatMoneyMinor(
  amountMinor: number,
  currency: string,
): string {
  const decimals = getCurrencyDecimals(currency);
  const neg = amountMinor < 0;
  const abs = Math.abs(Math.round(amountMinor));
  const sym = currencySymbol(currency);

  if (decimals === 0) {
    return `${neg ? '-' : ''}${sym}${addThousandsCommas(String(abs))}`;
  }
  const scale = 10 ** decimals;
  const whole = Math.floor(abs / scale);
  const frac = String(abs % scale).padStart(decimals, '0');
  return `${neg ? '-' : ''}${sym}${addThousandsCommas(String(whole))}.${frac}`;
}

export function formatSignedMoneyMinor(
  amountMinor: number,
  currency: string,
): string {
  if (amountMinor > 0) return `+${formatMoneyMinor(amountMinor, currency)}`;
  return formatMoneyMinor(amountMinor, currency);
}

export type DeltaSeverity = 'none' | 'amber' | 'red';

export function classifyDeltaSeverity(
  deltaMinor: number,
  deltaBps: number,
  merchant: MerchantId,
  currency: string,
): DeltaSeverity {
  if (deltaMinor <= 0) return 'none';
  const absDelta = Math.abs(deltaMinor);
  const cur = currency.toUpperCase();
  const isFlightOrStay = merchant === 'ctrip' || merchant === 'airbnb';

  if (deltaBps >= 1000) return 'red';
  if (isFlightOrStay && cur === 'CNY' && absDelta >= 2000) return 'red';
  if (isFlightOrStay && cur === 'USD' && absDelta >= 1000) return 'red';
  if (deltaBps >= 500) return 'amber';
  return 'none';
}

export function formatBadgeDelta(
  deltaMinor: number,
  currency: string,
): string {
  if (deltaMinor === 0) return '✓';
  const decimals = getCurrencyDecimals(currency);
  const sym = currencySymbol(currency).trim();
  const sign = deltaMinor > 0 ? '+' : '-';
  const abs = Math.abs(deltaMinor);
  const roundedWhole =
    decimals === 0 ? abs : Math.floor((abs + 50) / 100);
  const text = `${sign}${sym}${roundedWhole}`;
  return text.length <= 6 ? text : `${sign}${roundedWhole}`;
}
