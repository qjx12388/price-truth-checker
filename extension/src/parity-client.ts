import {
  HEALTH_ERROR_CODES,
  isValidParityKey,
  validateHealthEventPayload,
  validateObservationPayload,
  type HealthErrorCode,
  type HealthEventPayload,
  type HealthEventStatus,
  type MerchantId,
  type ObservationPayload,
  type ParityResponse,
} from '@price-truth-checker/shared';

export interface ParitySettings {
  communityOptIn: boolean;
  shareObservations: boolean;
  shareAdapterHealth: boolean;
  apiBaseUrl: string;
  regionBucket: string;
}

export const HEALTH_DEDUPE_WINDOW_MS = 6 * 3600 * 1000; // 6h dedup per (merchant, status)

export const DEFAULT_PRODUCTION_API_BASE_URL = 'https://api.price-truth-checker.app';

export function resolveDefaultApiBaseUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
          ?.VITE_PTC_API_BASE_URL
      : undefined;
  const candidate = envUrl?.trim();
  if (candidate && /^https?:\/\//i.test(candidate)) {
    return candidate.replace(/\/+$/, '');
  }
  return DEFAULT_PRODUCTION_API_BASE_URL;
}

export const DEFAULT_PARITY_SETTINGS: ParitySettings = {
  communityOptIn: false, // STRICT opt-in: 0 bytes egress by default
  shareObservations: false,
  shareAdapterHealth: false, // STRICT independent opt-in: 0 bytes egress by default
  apiBaseUrl: resolveDefaultApiBaseUrl(),
  regionBucket: 'GLOBAL',
};

export interface SubmitResult {
  sent: boolean;
  accepted?: boolean;
  status?: number;
  bucketSampleCount?: number;
  reason?: 'opted_out' | 'lookup_only' | 'invalid_payload' | 'deduped' | 'network_error';
}

const VALID_ERROR_CODE_SET = new Set<string>(HEALTH_ERROR_CODES);

export function mapSelectorErrorsToHealthCode(
  status: HealthEventStatus,
  errors: readonly string[],
): HealthErrorCode {
  if (status === 'OK') return 'none';
  for (const err of errors) {
    if (VALID_ERROR_CODE_SET.has(err)) {
      return err as HealthErrorCode;
    }
    const lower = err.toLowerCase();
    if (lower.includes('circuit_breaker')) return 'circuit_breaker_open';
    if (lower.includes('timeout')) return 'selector_timeout';
    if (lower.includes('base')) return 'missing_base';
    if (lower.includes('total')) return 'missing_total';
    if (lower.includes('exception')) return 'adapter_exception';
  }
  return status === 'PARTIAL' ? 'partial_fees' : 'missing_total';
}

export class ParityClient {
  private readonly fetchImpl: typeof fetch;
  private readonly healthLastSentMs = new Map<string, number>();

  constructor(fetchImpl?: typeof fetch) {
    this.fetchImpl = fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  async lookup(
    parityKey: string,
    currency: string,
    settings: ParitySettings,
  ): Promise<ParityResponse | null> {
    if (!settings.communityOptIn) return null; // 0 outbound bytes
    if (!isValidParityKey(parityKey)) return null;
    if (!settings.apiBaseUrl) return null;

    const base = settings.apiBaseUrl.replace(/\/+$/, '');
    const url = `${base}/v1/parity/${encodeURIComponent(parityKey)}?currency=${encodeURIComponent(currency.toUpperCase())}`;

    try {
      const res = await this.fetchImpl(url, {
        method: 'GET',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (!res.ok) return null;
      return (await res.json()) as ParityResponse;
    } catch {
      return null;
    }
  }

  async submit(
    payload: ObservationPayload,
    settings: ParitySettings,
  ): Promise<SubmitResult> {
    if (!settings.communityOptIn) {
      return { sent: false, reason: 'opted_out' }; // 0 outbound bytes
    }
    if (!settings.shareObservations) {
      return { sent: false, reason: 'lookup_only' }; // 0 outbound bytes
    }
    const validation = validateObservationPayload(payload);
    if (!validation.ok) {
      return { sent: false, reason: 'invalid_payload' };
    }
    const base = settings.apiBaseUrl.replace(/\/+$/, '');
    const url = `${base}/v1/observations`;

    try {
      const res = await this.fetchImpl(url, {
        method: 'POST',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validation.value),
      });
      if (res.status === 202) {
        const body = (await res.json()) as {
          accepted?: boolean;
          bucket_sample_count?: number;
        };
        return {
          sent: true,
          accepted: Boolean(body.accepted),
          status: 202,
          bucketSampleCount: body.bucket_sample_count,
        };
      }
      return { sent: true, accepted: false, status: res.status };
    } catch {
      return { sent: false, reason: 'network_error' };
    }
  }

  /**
   * Independent opt-in anonymous adapter health counter (strictly 4 fields, 0 bytes when off).
   * Deduplicates client-side to max 1 event per (merchant, status) per 6h.
   */
  async submitHealthEvent(
    event: HealthEventPayload,
    settings: ParitySettings,
    nowMs = Date.now(),
  ): Promise<SubmitResult> {
    if (!settings.shareAdapterHealth) {
      return { sent: false, reason: 'opted_out' }; // 0 outbound bytes
    }
    const validation = validateHealthEventPayload(event);
    if (!validation.ok) {
      return { sent: false, reason: 'invalid_payload' };
    }
    const dedupeKey = `${validation.value.merchant}:${validation.value.status}`;
    const prevMs = this.healthLastSentMs.get(dedupeKey);
    if (prevMs !== undefined && nowMs - prevMs < HEALTH_DEDUPE_WINDOW_MS) {
      return { sent: false, reason: 'deduped' };
    }
    if (!settings.apiBaseUrl) {
      return { sent: false, reason: 'network_error' };
    }

    const base = settings.apiBaseUrl.replace(/\/+$/, '');
    const url = `${base}/v1/health-event`;

    try {
      const res = await this.fetchImpl(url, {
        method: 'POST',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validation.value),
      });
      if (res.status === 202) {
        this.healthLastSentMs.set(dedupeKey, nowMs);
        return { sent: true, accepted: true, status: 202 };
      }
      return { sent: true, accepted: false, status: res.status };
    } catch {
      return { sent: false, reason: 'network_error' };
    }
  }
}

export type { MerchantId };

export interface CompareGuestResult {
  opened: boolean;
  fallback?: 'copy_clean_url';
  cleanUrl: string;
}

export async function openCleanCompareWindow(
  cleanUrl: string,
): Promise<CompareGuestResult> {
  try {
    if (
      typeof chrome !== 'undefined' &&
      chrome.extension?.isAllowedIncognitoAccess &&
      chrome.windows?.create
    ) {
      const allowed = await new Promise<boolean>((resolve) => {
        chrome.extension.isAllowedIncognitoAccess((result) => {
          resolve(Boolean(result));
        });
      });
      if (allowed) {
        await chrome.windows.create({
          url: cleanUrl,
          incognito: true,
          focused: true,
        });
        return { opened: true, cleanUrl };
      }
    }
  } catch {
    // Graceful fallback when browser blocks incognito windows
  }
  return {
    opened: false,
    fallback: 'copy_clean_url',
    cleanUrl,
  };
}
