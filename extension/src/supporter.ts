import {
  SUPPORTER_PUBLIC_KEY_SPKI_RING,
  verifySupporterToken,
  type ProofCardTheme,
  type SupporterTokenVerifyResult,
} from '@price-truth-checker/shared';

export const SUPPORTER_TOKEN_STORAGE_KEY = 'ptc_supporter_token_v1';
export const PROOF_HISTORY_STORAGE_KEY = 'ptc_proof_history_v1';
export const MAX_LOCAL_PROOF_HISTORY = 50;

export function resolveSupporterPublicKeyRing(): readonly string[] {
  const envKeys =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
          ?.VITE_PTC_SUPPORTER_PUBKEYS
      : undefined;
  if (envKeys && envKeys.trim()) {
    return envKeys
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
  }
  return SUPPORTER_PUBLIC_KEY_SPKI_RING;
}

export function resolveUnlockedThemes(isSupporterActive: boolean): ProofCardTheme[] {
  return isSupporterActive ? ['standard', 'dark', 'compact'] : ['standard'];
}

export function clampProofCardTheme(
  requested: ProofCardTheme,
  isSupporterActive: boolean,
): ProofCardTheme {
  if (requested === 'standard') return 'standard';
  return isSupporterActive ? requested : 'standard';
}

/**
 * Purely offline Supporter Token check — zero network calls, zero account identifiers.
 */
export async function verifyLocalSupporterToken(
  token: string,
  pubKeyRing: readonly string[] = resolveSupporterPublicKeyRing(),
  nowDate: Date = new Date(),
): Promise<SupporterTokenVerifyResult> {
  return verifySupporterToken(token, pubKeyRing, nowDate);
}
