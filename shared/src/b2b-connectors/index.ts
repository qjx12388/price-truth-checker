import { concurCsvNormalizer } from './concur.js';
import { genericCsvJsonNormalizer } from './generic-csv.js';
import { navanCsvNormalizer } from './navan.js';
import type {
  B2bFeedNormalizer,
  B2bNormalizedResult,
  B2bProvider,
} from './types.js';

export * from './types.js';
export { concurCsvNormalizer } from './concur.js';
export { navanCsvNormalizer } from './navan.js';
export { genericCsvJsonNormalizer } from './generic-csv.js';

export const B2B_FEED_NORMALIZERS: readonly B2bFeedNormalizer[] = [
  concurCsvNormalizer,
  navanCsvNormalizer,
  genericCsvJsonNormalizer,
];

export function normalizeB2bBookings(
  content: string,
  provider: B2bProvider = 'auto',
): B2bNormalizedResult {
  if (provider === 'concur') return concurCsvNormalizer.normalize(content);
  if (provider === 'navan') return navanCsvNormalizer.normalize(content);
  if (provider === 'generic') return genericCsvJsonNormalizer.normalize(content);

  if (concurCsvNormalizer.canParse(content)) {
    return concurCsvNormalizer.normalize(content);
  }
  if (navanCsvNormalizer.canParse(content)) {
    return navanCsvNormalizer.normalize(content);
  }
  return genericCsvJsonNormalizer.normalize(content);
}
