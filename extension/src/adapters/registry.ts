import {
  DEFAULT_SELECTORS,
  type AdapterStatus,
  type MerchantId,
  type PriceObservation,
  type SelectorManifest,
  type SurfaceAdapter,
} from '@price-truth-checker/shared';
import { airbnbAdapter } from './airbnb.js';
import { bestbuyAdapter } from './bestbuy.js';
import { ctripAdapter } from './ctrip.js';
import { doordashAdapter, instacartAdapter } from './delivery.js';
import { makeDegradedObservation } from './helpers.js';
import { jdAdapter } from './jd.js';
import { temuAdapter } from './temu.js';
import { ticketmasterAdapter } from './ticketmaster.js';

export const ALL_ADAPTERS: readonly SurfaceAdapter[] = [
  airbnbAdapter,
  instacartAdapter,
  doordashAdapter,
  ticketmasterAdapter,
  jdAdapter,
  ctripAdapter,
  temuAdapter,
  bestbuyAdapter,
];

export interface RunResult {
  merchant: MerchantId | null;
  status: AdapterStatus | 'UNSUPPORTED';
  observations: PriceObservation[];
  cleanUrl: string | null;
  errors: string[];
}

const FAILURE_THRESHOLD = 3;

export class AdapterRegistry {
  private readonly adapters: Map<MerchantId, SurfaceAdapter>;
  private readonly failureCounts = new Map<MerchantId, number>();
  private manifest: SelectorManifest | null = null;

  constructor(adapters: readonly SurfaceAdapter[] = ALL_ADAPTERS) {
    this.adapters = new Map(adapters.map((a) => [a.id, a]));
  }

  setManifest(manifest: SelectorManifest | null): void {
    this.manifest = manifest;
  }

  findAdapter(url: URL): SurfaceAdapter | null {
    for (const adapter of this.adapters.values()) {
      try {
        if (adapter.matches(url)) return adapter;
      } catch {
        // Isolate malformed matcher exceptions
      }
    }
    return null;
  }

  getSelectorsFor(merchant: MerchantId): Record<string, string> {
    const base = DEFAULT_SELECTORS[merchant];
    const override = this.manifest?.merchants[merchant]?.selectors;
    return override ? { ...base, ...override } : { ...base };
  }

  resetCircuitBreaker(merchant?: MerchantId): void {
    if (merchant) {
      this.failureCounts.delete(merchant);
    } else {
      this.failureCounts.clear();
    }
  }

  run(root: Document | Element, url: URL): RunResult {
    const adapter = this.findAdapter(url);
    if (!adapter) {
      return {
        merchant: null,
        status: 'UNSUPPORTED',
        observations: [],
        cleanUrl: null,
        errors: [],
      };
    }

    const manifestEntry = this.manifest?.merchants[adapter.id];
    if (manifestEntry && manifestEntry.enabled === false) {
      return {
        merchant: adapter.id,
        status: 'DISABLED',
        observations: [],
        cleanUrl: adapter.buildCleanCanonicalUrl(url),
        errors: ['disabled_by_manifest'],
      };
    }

    const currentFailures = this.failureCounts.get(adapter.id) ?? 0;
    if (currentFailures >= FAILURE_THRESHOLD) {
      return {
        merchant: adapter.id,
        status: 'DEGRADED',
        observations: [
          makeDegradedObservation(
            adapter.id,
            adapter.version,
            'listing',
            adapter.id === 'jd' || adapter.id === 'ctrip' ? 'CNY' : 'USD',
            ['circuit_breaker_open'],
          ),
        ],
        cleanUrl: adapter.buildCleanCanonicalUrl(url),
        errors: ['circuit_breaker_open'],
      };
    }

    const cleanUrl = adapter.buildCleanCanonicalUrl(url);
    try {
      const selectors = this.getSelectorsFor(adapter.id);
      const observations = adapter.parse(root, url, selectors);
      const allDegraded =
        observations.length === 0 ||
        observations.every((o) => o.status === 'DEGRADED');

      if (allDegraded) {
        this.failureCounts.set(adapter.id, currentFailures + 1);
      } else {
        this.failureCounts.set(adapter.id, 0);
      }

      const status: AdapterStatus = allDegraded
        ? 'DEGRADED'
        : observations.some((o) => o.status === 'PARTIAL' || o.status === 'DEGRADED')
          ? 'PARTIAL'
          : 'OK';

      const errors = observations.flatMap((o) => o.selectorErrors);
      return {
        merchant: adapter.id,
        status,
        observations,
        cleanUrl,
        errors,
      };
    } catch (err) {
      this.failureCounts.set(adapter.id, currentFailures + 1);
      const msg = err instanceof Error ? err.message : 'adapter_exception';
      return {
        merchant: adapter.id,
        status: 'DEGRADED',
        observations: [
          makeDegradedObservation(
            adapter.id,
            adapter.version,
            'listing',
            adapter.id === 'jd' || adapter.id === 'ctrip' ? 'CNY' : 'USD',
            ['adapter_exception'],
          ),
        ],
        cleanUrl,
        errors: [msg],
      };
    }
  }
}

export {
  airbnbAdapter,
  instacartAdapter,
  doordashAdapter,
  ticketmasterAdapter,
  jdAdapter,
  ctripAdapter,
  temuAdapter,
  bestbuyAdapter,
};
