import type { DirectLookupPrompt } from '@price-truth-checker/shared';

/**
 * Clean, strictly non-affiliate official carrier homepages.
 * ZERO tracking params, ZERO union IDs, ZERO redirect networks.
 */
const CARRIER_OFFICIAL_URLS: Record<string, string> = {
  CA: 'https://www.airchina.com.cn/',
  MU: 'https://www.ceair.com/',
  CZ: 'https://www.csair.com/',
  HU: 'https://www.hnair.com/',
  MF: 'https://www.xiamenair.com/',
  ZH: 'https://www.shenzhenair.com/',
  '3U': 'https://www.sichuanair.com/',
  FM: 'https://www.ceair.com/',
  HO: 'https://www.juneyaoair.com/',
  '9C': 'https://www.ch.com/',
  DL: 'https://www.delta.com/',
  UA: 'https://www.united.com/',
  AA: 'https://www.aa.com/',
  CX: 'https://www.cathaypacific.com/',
  SQ: 'https://www.singaporeair.com/',
  NH: 'https://www.ana.co.jp/',
  JL: 'https://www.jal.co.jp/',
};

export const UMETRIP_OFFICIAL_URL = 'https://www.umetrip.com/';

export function extractCarrierCode(flightNo: string | null | undefined): string {
  if (!flightNo) return '';
  const match = flightNo.trim().toUpperCase().match(/^([A-Z0-9]{2})\d+/);
  return match?.[1] ?? '';
}

export function buildDirectAirlinePrompt(params: {
  flightNo?: string;
  codeshare?: string;
  depDate?: string;
  origin?: string;
  dest?: string;
}): DirectLookupPrompt {
  const effectiveFlight = (params.codeshare || params.flightNo || '').trim().toUpperCase();
  const carrierCode = extractCarrierCode(effectiveFlight);
  const officialUrl = CARRIER_OFFICIAL_URLS[carrierCode] ?? UMETRIP_OFFICIAL_URL;
  const route =
    params.origin && params.dest
      ? `${params.origin.toUpperCase()}→${params.dest.toUpperCase()}`
      : undefined;

  return {
    carrierCode: carrierCode || undefined,
    flightNo: params.flightNo?.trim().toUpperCase() || undefined,
    depDate: params.depDate?.trim() || undefined,
    route,
    officialUrl,
  };
}
