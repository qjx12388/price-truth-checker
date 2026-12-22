export const SUPPORTER_TOKEN_PREFIX = 'PTS1';
export const SUPPORTER_TOKEN_ALLOW_LIST = ['tier', 'exp_yyyymm'] as const;

const SUPPORTER_ALLOW_SET = new Set<string>(SUPPORTER_TOKEN_ALLOW_LIST);

export interface SupporterTokenPayload {
  tier: 'supporter';
  exp_yyyymm: number;
}

/**
 * 2-key rotation public key ring (base64 SPKI DER Ed25519 public keys).
 * Slot 0 = active signing key; Slot 1 = next rotation key.
 * NEVER commit private keys. Override at build time via VITE_PTC_SUPPORTER_PUBKEYS.
 */
export const SUPPORTER_PUBLIC_KEY_SPKI_RING: readonly [string, string] = ['', ''];

export function getCurrentYearMonth(nowDate: Date = new Date()): number {
  return nowDate.getUTCFullYear() * 100 + (nowDate.getUTCMonth() + 1);
}

export function isValidYearMonth(yyyymm: number): boolean {
  if (!Number.isSafeInteger(yyyymm)) return false;
  const year = Math.floor(yyyymm / 100);
  const month = yyyymm % 100;
  return year >= 2025 && year <= 2100 && month >= 1 && month <= 12;
}

export function formatYearMonth(yyyymm: number): string {
  if (!isValidYearMonth(yyyymm)) return String(yyyymm);
  const year = Math.floor(yyyymm / 100);
  const month = yyyymm % 100;
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return globalThis
    .btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

export function base64UrlToBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  try {
    const padded = input
      .replaceAll('-', '+')
      .replaceAll('_', '/')
      .padEnd(Math.ceil(input.length / 4) * 4, '=');
    const binary = globalThis.atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const clean = b64.trim();
    if (!clean) return null;
    const binary = globalThis.atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

export type SupporterPayloadValidation =
  | { ok: true; value: SupporterTokenPayload }
  | {
      ok: false;
      reason: 'invalid_payload' | 'pii_field_rejected';
      extraFields?: string[];
    };

/**
 * Strictly validate an offline Supporter Token payload.
 * Accepts ONLY { tier: 'supporter', exp_yyyymm: number } — rejects any extra/PII field.
 */
export function validateSupporterTokenPayload(
  raw: unknown,
): SupporterPayloadValidation {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'invalid_payload' };
  }
  const extraFields = Object.keys(raw).filter((k) => !SUPPORTER_ALLOW_SET.has(k));
  if (extraFields.length > 0) {
    return { ok: false, reason: 'pii_field_rejected', extraFields };
  }
  if (raw['tier'] !== 'supporter') {
    return { ok: false, reason: 'invalid_payload' };
  }
  const exp = raw['exp_yyyymm'];
  if (typeof exp !== 'number' || !isValidYearMonth(exp)) {
    return { ok: false, reason: 'invalid_payload' };
  }
  return {
    ok: true,
    value: {
      tier: 'supporter',
      exp_yyyymm: exp,
    },
  };
}

export type SupporterTokenVerifyResult =
  | {
      ok: true;
      payload: SupporterTokenPayload;
      matchedKeyIndex: number;
    }
  | {
      ok: false;
      reason:
        | 'invalid_format'
        | 'invalid_payload'
        | 'pii_field_rejected'
        | 'expired'
        | 'empty_key_ring'
        | 'invalid_signature';
      extraFields?: string[];
    };

/**
 * Canonical signing input covered by Ed25519 signature.
 */
export function buildSupporterSigningInput(payloadB64Url: string): string {
  return `${SUPPORTER_TOKEN_PREFIX}.${payloadB64Url}`;
}

/**
 * Verify an offline unlinkable Ed25519 Supporter Token (`PTS1.<b64url(JSON)>.<b64url(Sig)>`).
 * Zero network calls, zero payment SDKs, zero user identifiers.
 * Supports key rotation via SPKI DER base64 public key ring.
 */
export async function verifySupporterToken(
  token: string,
  pubKeyRingBase64: readonly string[],
  nowDate: Date = new Date(),
): Promise<SupporterTokenVerifyResult> {
  if (typeof token !== 'string') {
    return { ok: false, reason: 'invalid_format' };
  }
  const trimmed = token.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== SUPPORTER_TOKEN_PREFIX) {
    return { ok: false, reason: 'invalid_format' };
  }
  const [, payloadPart, sigPart] = parts;
  if (!payloadPart || !sigPart) {
    return { ok: false, reason: 'invalid_format' };
  }

  const payloadBytes = base64UrlToBytes(payloadPart);
  const sigBytes = base64UrlToBytes(sigPart);
  if (
    !payloadBytes ||
    !sigBytes ||
    sigBytes.length !== 64 ||
    bytesToBase64Url(sigBytes) !== sigPart
  ) {
    return { ok: false, reason: 'invalid_format' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return { ok: false, reason: 'invalid_payload' };
  }

  const validation = validateSupporterTokenPayload(parsed);
  if (!validation.ok) {
    return {
      ok: false,
      reason: validation.reason,
      ...(validation.extraFields ? { extraFields: validation.extraFields } : {}),
    };
  }

  const activeKeys = pubKeyRingBase64
    .map((k, index) => ({ key: k.trim(), index }))
    .filter((entry) => entry.key.length > 0);
  if (activeKeys.length === 0) {
    return { ok: false, reason: 'empty_key_ring' };
  }

  const signingBytes = new TextEncoder().encode(
    buildSupporterSigningInput(payloadPart),
  );
  const sigBuffer = sigBytes.buffer.slice(
    sigBytes.byteOffset,
    sigBytes.byteOffset + sigBytes.byteLength,
  ) as ArrayBuffer;

  let matchedKeyIndex = -1;
  for (const { key, index } of activeKeys) {
    const keyBytes = base64ToBytes(key);
    if (!keyBytes) continue;
    try {
      const cryptoKey = await globalThis.crypto.subtle.importKey(
        'spki',
        keyBytes.buffer.slice(
          keyBytes.byteOffset,
          keyBytes.byteOffset + keyBytes.byteLength,
        ) as ArrayBuffer,
        { name: 'Ed25519' },
        false,
        ['verify'],
      );
      const valid = await globalThis.crypto.subtle.verify(
        { name: 'Ed25519' },
        cryptoKey,
        sigBuffer,
        signingBytes,
      );
      if (valid) {
        matchedKeyIndex = index;
        break;
      }
    } catch {
      // Try next rotation key
    }
  }

  if (matchedKeyIndex < 0) {
    return { ok: false, reason: 'invalid_signature' };
  }

  if (validation.value.exp_yyyymm < getCurrentYearMonth(nowDate)) {
    return { ok: false, reason: 'expired' };
  }

  return {
    ok: true,
    payload: validation.value,
    matchedKeyIndex,
  };
}
