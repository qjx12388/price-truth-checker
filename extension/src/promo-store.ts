import type {
  MerchantId,
  PromoPromise,
  SavedPromoPromiseRecord,
} from '@price-truth-checker/shared';

export const PROMO_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const STORAGE_KEY = 'ptc_saved_promo_promises_v1';

export interface KeyValueStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

function getDefaultLocalStore(): KeyValueStore {
  return {
    async get(key: string): Promise<unknown> {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        const res = await chrome.storage.local.get(key);
        return res[key];
      }
      return undefined;
    },
    async set(key: string, value: unknown): Promise<void> {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        await chrome.storage.local.set({ [key]: value });
      }
    },
  };
}

export class PromoPromiseStore {
  private readonly store: KeyValueStore;
  private readonly nowMs: () => number;

  constructor(store?: KeyValueStore, nowMs: () => number = () => Date.now()) {
    this.store = store ?? getDefaultLocalStore();
    this.nowMs = nowMs;
  }

  async list(): Promise<SavedPromoPromiseRecord[]> {
    const raw = await this.store.get(STORAGE_KEY);
    if (!Array.isArray(raw)) return [];
    const now = this.nowMs();
    const active = raw.filter(
      (r): r is SavedPromoPromiseRecord =>
        typeof r === 'object' &&
        r !== null &&
        typeof (r as SavedPromoPromiseRecord).expiresAtMs === 'number' &&
        (r as SavedPromoPromiseRecord).expiresAtMs > now,
    );
    if (active.length !== raw.length) {
      await this.store.set(STORAGE_KEY, active);
    }
    return active;
  }

  async save(params: {
    merchant: MerchantId;
    storeLabel: string;
    promo: PromoPromise;
    currency: string;
    subtotalMinor: number;
  }): Promise<SavedPromoPromiseRecord> {
    const now = this.nowMs();
    const existing = await this.list();
    const record: SavedPromoPromiseRecord = {
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `promo-${now}`,
      merchant: params.merchant,
      storeLabel: params.storeLabel,
      promoText: params.promo.text,
      finePrint: params.promo.finePrint,
      currency: params.currency,
      subtotalMinor: params.subtotalMinor,
      capturedAtIso: params.promo.capturedAtIso || new Date(now).toISOString(),
      expiresAtMs: now + PROMO_TTL_MS,
    };
    const next = [record, ...existing].slice(0, 50);
    await this.store.set(STORAGE_KEY, next);
    return record;
  }

  async remove(id: string): Promise<void> {
    const existing = await this.list();
    await this.store.set(
      STORAGE_KEY,
      existing.filter((r) => r.id !== id),
    );
  }
}
