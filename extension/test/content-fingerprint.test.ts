import { describe, expect, it } from 'vitest';
import type { RunResult } from '../src/adapters/registry.js';
import { fingerprintRunResult } from '../src/content-fingerprint.js';

function makeResult(overrides: Partial<RunResult> = {}): RunResult {
  return {
    merchant: 'airbnb',
    status: 'OK',
    cleanUrl: 'https://www.airbnb.com/rooms/123',
    errors: [],
    observations: [
      {
        merchant: 'airbnb',
        adapterVersion: '0.3.0',
        status: 'OK',
        pageKind: 'listing',
        displayLabel: 'Downtown Loft',
        skuOrRouteRaw: 'room-123',
        tierFlag: 'guest',
        promoFlag: 'none',
        basePrice: { currency: 'USD', amountMinor: 20000 },
        allInPrice: { currency: 'USD', amountMinor: 25000 },
        fees: [
          {
            code: 'cleaning',
            labelKey: 'fee_cleaning',
            amountMinor: 5000,
            mandatory: true,
          },
        ],
        promoPromises: [
          {
            text: '$20 off',
            capturedAtIso: '2026-12-31T00:00:00.000Z',
          },
        ],
        selectorErrors: [],
      },
    ],
    ...overrides,
  };
}

describe('extension/content-fingerprint', () => {
  it('ignores volatile promoPromises.capturedAtIso timestamps', () => {
    const a = makeResult();
    const b = makeResult({
      observations: [
        {
          ...a.observations[0]!,
          promoPromises: [
            { text: '$20 off', capturedAtIso: '2026-12-31T00:05:00.000Z' },
          ],
        },
      ],
    });
    expect(fingerprintRunResult('https://www.airbnb.com/rooms/123', a)).toBe(
      fingerprintRunResult('https://www.airbnb.com/rooms/123', b),
    );
  });

  it('changes when url, status, price, fee, or error changes', () => {
    const base = makeResult();
    const baseFp = fingerprintRunResult('https://www.airbnb.com/rooms/123', base);
    expect(fingerprintRunResult('https://www.airbnb.com/rooms/456', base)).not.toBe(baseFp);
    expect(
      fingerprintRunResult('https://www.airbnb.com/rooms/123', makeResult({ status: 'PARTIAL' })),
    ).not.toBe(baseFp);
    expect(
      fingerprintRunResult(
        'https://www.airbnb.com/rooms/123',
        makeResult({ errors: ['selector_miss'] }),
      ),
    ).not.toBe(baseFp);
    expect(
      fingerprintRunResult(
        'https://www.airbnb.com/rooms/123',
        makeResult({
          observations: [
            {
              ...base.observations[0]!,
              allInPrice: { currency: 'USD', amountMinor: 26000 },
            },
          ],
        }),
      ),
    ).not.toBe(baseFp);
    expect(
      fingerprintRunResult(
        'https://www.airbnb.com/rooms/123',
        makeResult({
          observations: [
            {
              ...base.observations[0]!,
              fees: [
                {
                  code: 'service',
                  labelKey: 'fee_service',
                  amountMinor: 5000,
                  mandatory: true,
                },
              ],
            },
          ],
        }),
      ),
    ).not.toBe(baseFp);
  });
});
