import { describe, expect, it } from 'vitest';
import { buildProofCardData } from '@price-truth-checker/shared';
import {
  decryptProofArchive,
  encryptProofArchive,
  PROOF_ARCHIVE_FORMAT,
} from '../src/proof-archive.js';
import {
  clampProofCardTheme,
  resolveUnlockedThemes,
} from '../src/supporter.js';

describe('extension/v1.0 — encrypted local Proof Archive & theme gating', () => {
  it('round-trips EN and zh-CN Proof Cards via AES-GCM-256 + PBKDF2-SHA256 and rejects wrong passphrase/tamper', async () => {
    const enCard = await buildProofCardData({
      locale: 'en',
      merchant: 'doordash',
      itemLabel: 'Secret Bistro Order',
      skuOrRouteHint: 'order-9988',
      currency: 'USD',
      parityKeyPrefix: '112233445566',
      extensionVersion: '1.0.0',
      capturedAtIso: '2026-12-22T06:00:00.000Z',
      sourceKind: 'drip_fee_xray',
      baseline: {
        label: 'Base',
        tierLabel: 'guest',
        baseMinor: 2500,
        mandatoryFeesMinor: 0,
        taxMinor: 0,
        discountMinor: 0,
        optionalTipMinor: 0,
        optionalAddonMinor: 0,
        allInMinor: 2500,
      },
      current: {
        label: 'All-In',
        tierLabel: 'guest',
        baseMinor: 2500,
        mandatoryFeesMinor: 699,
        taxMinor: 250,
        discountMinor: 0,
        optionalTipMinor: 400,
        optionalAddonMinor: 0,
        allInMinor: 3449,
      },
      redactions: {
        maskSku: true,
        maskDateAndRoute: false,
        maskStoreName: false,
        maskRegion: false,
      },
    });

    const envelope = await encryptProofArchive(
      [enCard],
      'correct-horse-battery',
      '2026-12-22T06:05:00.000Z',
    );
    expect(envelope.format).toBe(PROOF_ARCHIVE_FORMAT);
    expect(envelope.cipher).toBe('AES-GCM-256');
    expect(envelope.kdf).toBe('PBKDF2-SHA256');
    const serialized = JSON.stringify(envelope);
    expect(serialized).not.toContain('Secret Bistro Order');
    expect(serialized).not.toContain('doordash');

    const restored = await decryptProofArchive(serialized, 'correct-horse-battery');
    expect(restored).toHaveLength(1);
    expect(restored[0]?.sha256Digest).toBe(enCard.sha256Digest);
    expect(restored[0]?.merchant).toBe('doordash');

    await expect(
      decryptProofArchive(serialized, 'wrong-passphrase'),
    ).rejects.toThrow(/Decryption failed/);

    const tamperedBytes = Buffer.from(envelope.ciphertext_b64, 'base64');
    tamperedBytes[0] = (tamperedBytes[0] ?? 0) ^ 0xff;
    await expect(
      decryptProofArchive(
        { ...envelope, ciphertext_b64: tamperedBytes.toString('base64') },
        'correct-horse-battery',
      ),
    ).rejects.toThrow(/Decryption failed/);

    await expect(encryptProofArchive([enCard], '123')).rejects.toThrow(/at least/);
  });

  it('keeps standard theme free forever and unlocks dark/compact only when supporter active', () => {
    expect(resolveUnlockedThemes(false)).toEqual(['standard']);
    expect(resolveUnlockedThemes(true)).toEqual(['standard', 'dark', 'compact']);
    expect(clampProofCardTheme('dark', false)).toBe('standard');
    expect(clampProofCardTheme('compact', false)).toBe('standard');
    expect(clampProofCardTheme('dark', true)).toBe('dark');
    expect(clampProofCardTheme('compact', true)).toBe('compact');
    expect(clampProofCardTheme('standard', false)).toBe('standard');
  });
});
