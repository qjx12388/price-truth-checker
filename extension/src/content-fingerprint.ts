import type { RunResult } from './adapters/registry.js';

/**
 * Produces a deterministic fingerprint for a scan result excluding volatile
 * timestamps so unchanged SPA mutation bursts do not wake the MV3 worker.
 */
export function fingerprintRunResult(url: string, result: RunResult): string {
  const obsKey = result.observations
    .map((o) => {
      const fees = o.fees
        .map((f) => `${f.code}:${f.labelKey}:${f.amountMinor}:${f.mandatory ? 1 : 0}`)
        .join(',');
      const promos = o.promoPromises
        .map((p) => `${p.text}:${p.finePrint ?? ''}`)
        .join(',');
      return [
        o.merchant,
        o.status,
        o.pageKind,
        o.tierFlag,
        o.promoFlag,
        o.displayLabel,
        o.skuOrRouteRaw,
        o.regionHint ?? '',
        o.basePrice.currency,
        o.basePrice.amountMinor,
        o.allInPrice.currency,
        o.allInPrice.amountMinor,
        fees,
        promos,
        o.selectorErrors.join('|'),
        o.meta?.membershipTierLabel ?? '',
        o.meta?.plusPriceMinor ?? '',
        o.meta?.regularPriceMinor ?? '',
        o.meta?.promoConditionalFlag ? 1 : 0,
      ].join(';');
    })
    .join('||');
  return [
    url,
    result.status,
    result.merchant ?? '',
    result.cleanUrl ?? '',
    result.errors.join('|'),
    obsKey,
  ].join('#');
}
