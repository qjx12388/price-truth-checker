import {
  MANIFEST_PUBLIC_KEY_SPKI_RING,
  validateManifestShape,
  verifySelectorManifestWithKeyRing,
  type SelectorManifest,
} from '@price-truth-checker/shared';
import { resolveDefaultApiBaseUrl } from './parity-client.js';

export const MANIFEST_CACHE_KEY = 'ptc_verified_manifest_v1';
export const MANIFEST_LAST_CHECK_KEY = 'ptc_manifest_last_check_ms_v1';
export const MANIFEST_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface ManifestStorageAdapter {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export function resolveManifestKeyRing(): readonly string[] {
  const envKeys =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
          ?.VITE_PTC_MANIFEST_PUBKEYS
      : undefined;
  if (envKeys && envKeys.trim().length > 0) {
    return envKeys
      .split(',')
      .map((k) => k.trim())
      .filter((k) => k.length > 0);
  }
  return MANIFEST_PUBLIC_KEY_SPKI_RING;
}

export function resolveManifestUrl(apiBaseUrl?: string): string {
  const base = (apiBaseUrl?.trim() || resolveDefaultApiBaseUrl()).replace(/\/+$/, '');
  return `${base}/v1/selectors/manifest.json`;
}

function createChromeLocalStorageAdapter(): ManifestStorageAdapter {
  return {
    async get(key: string) {
      if (typeof chrome === 'undefined' || !chrome.storage?.local) return undefined;
      const res = await chrome.storage.local.get(key);
      return res[key];
    },
    async set(key: string, value: unknown) {
      if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
      await chrome.storage.local.set({ [key]: value });
    },
  };
}

export type ManifestSyncStatus =
  | 'updated'
  | 'retained_unconfigured'
  | 'retained_network_error'
  | 'retained_invalid_shape'
  | 'retained_downgrade_rejected'
  | 'retained_invalid_signature';

export interface ManifestSyncResult {
  status: ManifestSyncStatus;
  manifest: SelectorManifest | null;
  matchedKeyIndex?: number;
}

export interface ManifestClientOptions {
  fetchImpl?: typeof fetch;
  storage?: ManifestStorageAdapter;
  keyRing?: readonly string[];
  manifestUrl?: string;
  nowMs?: () => number;
}

/**
 * Fetches, Ed25519-verifies (2-key rotation ring + monotonic issued_at), and caches
 * read-only remote selector manifests. Zero cookies, zero referrer, zero remote JS.
 */
export class ManifestClient {
  private readonly fetchImpl: typeof fetch;
  private readonly storage: ManifestStorageAdapter;
  private readonly keyRing: readonly string[];
  private readonly manifestUrl: string;
  private readonly nowMs: () => number;

  constructor(options: ManifestClientOptions = {}) {
    this.fetchImpl =
      options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
    this.storage = options.storage ?? createChromeLocalStorageAdapter();
    this.keyRing = options.keyRing ?? resolveManifestKeyRing();
    this.manifestUrl = options.manifestUrl ?? resolveManifestUrl();
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  async getCachedManifest(): Promise<SelectorManifest | null> {
    try {
      const cached = await this.storage.get(MANIFEST_CACHE_KEY);
      if (cached && validateManifestShape(cached)) {
        return cached;
      }
    } catch {
      // Ignore storage read failures and fall back to bundled defaults
    }
    return null;
  }

  async isRefreshDue(): Promise<boolean> {
    try {
      const raw = await this.storage.get(MANIFEST_LAST_CHECK_KEY);
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return true;
      return this.nowMs() - raw >= MANIFEST_REFRESH_INTERVAL_MS;
    } catch {
      return true;
    }
  }

  async syncManifest(urlOverride?: string): Promise<ManifestSyncResult> {
    const cached = await this.getCachedManifest();
    const activeKeys = this.keyRing.map((k) => k.trim()).filter(Boolean);
    if (activeKeys.length === 0) {
      return { status: 'retained_unconfigured', manifest: cached };
    }

    const targetUrl = urlOverride ?? this.manifestUrl;
    let payload: unknown;
    try {
      const res = await this.fetchImpl(targetUrl, {
        method: 'GET',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      });
      if (!res.ok) {
        return { status: 'retained_network_error', manifest: cached };
      }
      payload = await res.json();
    } catch {
      return { status: 'retained_network_error', manifest: cached };
    }

    const verified = await verifySelectorManifestWithKeyRing(payload, activeKeys, {
      minIssuedAt: cached?.issued_at,
    });

    if (!verified.ok) {
      const statusMap = {
        invalid_shape: 'retained_invalid_shape',
        downgrade_rejected: 'retained_downgrade_rejected',
        empty_key_ring: 'retained_unconfigured',
        invalid_signature: 'retained_invalid_signature',
      } as const;
      return { status: statusMap[verified.reason], manifest: cached };
    }

    try {
      await this.storage.set(MANIFEST_CACHE_KEY, verified.manifest);
      await this.storage.set(MANIFEST_LAST_CHECK_KEY, this.nowMs());
    } catch {
      // Still return verified manifest even if persistence failed transiently
    }

    return {
      status: 'updated',
      manifest: verified.manifest,
      matchedKeyIndex: verified.matchedKeyIndex,
    };
  }
}
