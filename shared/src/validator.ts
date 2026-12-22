import {
  HEALTH_ERROR_CODES,
  HEALTH_EVENT_STATUSES,
  MERCHANT_IDS,
  PROMO_FLAGS,
  TIER_FLAGS,
  type HealthErrorCode,
  type HealthEventPayload,
  type HealthEventStatus,
  type MerchantId,
  type ObservationPayload,
  type PromoFlag,
  type TierFlag,
} from './types.js';

export const OBSERVATION_ALLOW_LIST = [
  'parity_key',
  'merchant',
  'region_bucket',
  'currency',
  'tier_flag',
  'promo_flag',
  'base_price_minor',
  'mandatory_fees_minor',
  'tax_minor',
  'discount_minor',
  'all_in_price_minor',
  'adapter_version',
] as const;

const ALLOW_SET = new Set<string>(OBSERVATION_ALLOW_LIST);
const MERCHANT_SET = new Set<string>(MERCHANT_IDS);
const TIER_SET = new Set<string>(TIER_FLAGS);
const PROMO_SET = new Set<string>(PROMO_FLAGS);

const PARITY_KEY_RE = /^[a-f0-9]{32}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;
const REGION_BUCKET_RE = /^[A-Z0-9]{2}(?:-[A-Z0-9]{1,6}){0,2}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const MAX_MINOR_UNITS = 1_000_000_000;

export function isValidParityKey(key: string): boolean {
  return PARITY_KEY_RE.test(key);
}

export type ValidationResult =
  | { ok: true; value: ObservationPayload }
  | {
      ok: false;
      status: 400 | 422;
      code:
        | 'INVALID_JSON'
        | 'UNKNOWN_FIELD'
        | 'MISSING_FIELD'
        | 'INVALID_FIELD'
        | 'MATH_MISMATCH';
      message: string;
      unknownFields?: string[];
    };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function isNonNegativeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_MINOR_UNITS
  );
}

function isPositiveInt(value: unknown): value is number {
  return isNonNegativeInt(value) && value > 0;
}

/**
 * Strict allow-list validator shared between extension egress and Worker ingress.
 * Rejects any unknown field with status 400 (UNKNOWN_FIELD) and arithmetic drift > 1 minor unit with 422.
 */
export function validateObservationPayload(raw: unknown): ValidationResult {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_JSON',
      message: 'Payload must be a plain JSON object.',
    };
  }

  const keys = Object.keys(raw);
  const unknownFields = keys.filter((k) => !ALLOW_SET.has(k));
  if (unknownFields.length > 0) {
    return {
      ok: false,
      status: 400,
      code: 'UNKNOWN_FIELD',
      message: `Disallowed fields rejected: ${unknownFields.join(', ')}`,
      unknownFields,
    };
  }

  for (const required of OBSERVATION_ALLOW_LIST) {
    if (!(required in raw) || raw[required] === undefined) {
      return {
        ok: false,
        status: 400,
        code: 'MISSING_FIELD',
        message: `Missing required field: ${required}`,
      };
    }
  }

  const parityKey = raw['parity_key'];
  const merchant = raw['merchant'];
  const regionBucket = raw['region_bucket'];
  const currency = raw['currency'];
  const tierFlag = raw['tier_flag'];
  const promoFlag = raw['promo_flag'];
  const baseMinor = raw['base_price_minor'];
  const mandatoryFeesMinor = raw['mandatory_fees_minor'];
  const taxMinor = raw['tax_minor'];
  const discountMinor = raw['discount_minor'];
  const allInMinor = raw['all_in_price_minor'];
  const adapterVersion = raw['adapter_version'];

  if (typeof parityKey !== 'string' || !PARITY_KEY_RE.test(parityKey)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'parity_key must be 32 lowercase hex characters.',
    };
  }
  if (typeof merchant !== 'string' || !MERCHANT_SET.has(merchant)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'merchant must be one of the supported MVP merchants.',
    };
  }
  if (
    typeof regionBucket !== 'string' ||
    !REGION_BUCKET_RE.test(regionBucket)
  ) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'region_bucket must be a coarse bucket code.',
    };
  }
  if (typeof currency !== 'string' || !CURRENCY_RE.test(currency)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'currency must be an uppercase ISO-4217 3-letter code.',
    };
  }
  if (typeof tierFlag !== 'string' || !TIER_SET.has(tierFlag)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'tier_flag must be a valid tier enum.',
    };
  }
  if (typeof promoFlag !== 'string' || !PROMO_SET.has(promoFlag)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'promo_flag must be a valid promo enum.',
    };
  }
  if (!isPositiveInt(baseMinor)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'base_price_minor must be a positive integer.',
    };
  }
  if (!isNonNegativeInt(mandatoryFeesMinor)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'mandatory_fees_minor must be a non-negative integer.',
    };
  }
  if (!isNonNegativeInt(taxMinor)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'tax_minor must be a non-negative integer.',
    };
  }
  if (!isNonNegativeInt(discountMinor)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'discount_minor must be a non-negative integer.',
    };
  }
  if (!isPositiveInt(allInMinor)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'all_in_price_minor must be a positive integer.',
    };
  }
  if (typeof adapterVersion !== 'string' || !SEMVER_RE.test(adapterVersion)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'adapter_version must be a semver string (e.g. 0.1.0).',
    };
  }

  const expected = baseMinor + mandatoryFeesMinor + taxMinor - discountMinor;
  if (Math.abs(allInMinor - expected) > 1) {
    return {
      ok: false,
      status: 422,
      code: 'MATH_MISMATCH',
      message: `all_in_price_minor (${allInMinor}) deviates from expected (${expected}) by more than 1 minor unit.`,
    };
  }

  return {
    ok: true,
    value: {
      parity_key: parityKey,
      merchant: merchant as MerchantId,
      region_bucket: regionBucket,
      currency,
      tier_flag: tierFlag as TierFlag,
      promo_flag: promoFlag as PromoFlag,
      base_price_minor: baseMinor,
      mandatory_fees_minor: mandatoryFeesMinor,
      tax_minor: taxMinor,
      discount_minor: discountMinor,
      all_in_price_minor: allInMinor,
      adapter_version: adapterVersion,
    },
  };
}

export const HEALTH_EVENT_ALLOW_LIST = [
  'merchant',
  'adapter_version',
  'status',
  'error_code',
] as const;

const HEALTH_ALLOW_SET = new Set<string>(HEALTH_EVENT_ALLOW_LIST);
const HEALTH_STATUS_SET = new Set<string>(HEALTH_EVENT_STATUSES);
const HEALTH_ERROR_SET = new Set<string>(HEALTH_ERROR_CODES);

export type HealthEventValidationResult =
  | { ok: true; value: HealthEventPayload }
  | {
      ok: false;
      status: 400;
      code: 'INVALID_JSON' | 'UNKNOWN_FIELD' | 'MISSING_FIELD' | 'INVALID_FIELD';
      message: string;
      unknownFields?: string[];
    };

/**
 * Strict 4-field allow-list validator for opt-in anonymous adapter health events.
 * Rejects any URL, parity_key, selector, user-agent, or unknown field with 400.
 */
export function validateHealthEventPayload(
  raw: unknown,
): HealthEventValidationResult {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_JSON',
      message: 'Payload must be a plain JSON object.',
    };
  }

  const unknownFields = Object.keys(raw).filter((k) => !HEALTH_ALLOW_SET.has(k));
  if (unknownFields.length > 0) {
    return {
      ok: false,
      status: 400,
      code: 'UNKNOWN_FIELD',
      message: `Disallowed fields rejected: ${unknownFields.join(', ')}`,
      unknownFields,
    };
  }

  for (const required of HEALTH_EVENT_ALLOW_LIST) {
    if (!(required in raw) || raw[required] === undefined) {
      return {
        ok: false,
        status: 400,
        code: 'MISSING_FIELD',
        message: `Missing required field: ${required}`,
      };
    }
  }

  const merchant = raw['merchant'];
  const adapterVersion = raw['adapter_version'];
  const status = raw['status'];
  const errorCode = raw['error_code'];

  if (typeof merchant !== 'string' || !MERCHANT_SET.has(merchant)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'merchant must be one of the supported merchants.',
    };
  }
  if (typeof adapterVersion !== 'string' || !SEMVER_RE.test(adapterVersion)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'adapter_version must be a semver string.',
    };
  }
  if (typeof status !== 'string' || !HEALTH_STATUS_SET.has(status)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'status must be OK, PARTIAL, or DEGRADED.',
    };
  }
  if (typeof errorCode !== 'string' || !HEALTH_ERROR_SET.has(errorCode)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_FIELD',
      message: 'error_code must be an allow-listed error enum.',
    };
  }

  return {
    ok: true,
    value: {
      merchant: merchant as MerchantId,
      adapter_version: adapterVersion,
      status: status as HealthEventStatus,
      error_code: errorCode as HealthErrorCode,
    },
  };
}
