import type { ProofCardData } from '@price-truth-checker/shared';

export const PROOF_ARCHIVE_FORMAT = 'ptc-proof-archive-v1';
export const PROOF_ARCHIVE_PBKDF2_ITERATIONS = 210_000;
const MIN_ITERATIONS = 100_000;
const MAX_ITERATIONS = 1_000_000;
const MIN_PASSPHRASE_LENGTH = 6;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export interface EncryptedProofArchive {
  format: typeof PROOF_ARCHIVE_FORMAT;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-GCM-256';
  salt_b64: string;
  iv_b64: string;
  ciphertext_b64: string;
  exported_at: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return globalThis.btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = globalThis.atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage[],
): Promise<CryptoKey> {
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  );
}

/**
 * Encrypt local Proof Card history using Web Crypto AES-GCM-256 + PBKDF2-SHA256.
 * Zero network calls, zero external dependencies.
 */
export async function encryptProofArchive(
  cards: readonly ProofCardData[],
  passphrase: string,
  exportedAtIso: string = new Date().toISOString(),
): Promise<EncryptedProofArchive> {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveAesKey(
    passphrase,
    salt,
    PROOF_ARCHIVE_PBKDF2_ITERATIONS,
    ['encrypt'],
  );
  const plaintext = new TextEncoder().encode(
    JSON.stringify({ v: 1, cards }),
  );
  const ciphertextBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    plaintext,
  );

  return {
    format: PROOF_ARCHIVE_FORMAT,
    kdf: 'PBKDF2-SHA256',
    iterations: PROOF_ARCHIVE_PBKDF2_ITERATIONS,
    cipher: 'AES-GCM-256',
    salt_b64: bytesToBase64(salt),
    iv_b64: bytesToBase64(iv),
    ciphertext_b64: bytesToBase64(new Uint8Array(ciphertextBuf)),
    exported_at: exportedAtIso,
  };
}

/**
 * Decrypt and validate a local Proof Card archive using AES-GCM-256 + PBKDF2-SHA256.
 * Throws cleanly on wrong passphrase, tampered ciphertext, or invalid envelope.
 */
export async function decryptProofArchive(
  input: string | EncryptedProofArchive,
  passphrase: string,
): Promise<ProofCardData[]> {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  }
  const env: unknown = typeof input === 'string' ? JSON.parse(input) : input;
  if (typeof env !== 'object' || env === null || Array.isArray(env)) {
    throw new Error('Invalid proof archive envelope.');
  }
  const rec = env as Partial<EncryptedProofArchive>;
  if (
    rec.format !== PROOF_ARCHIVE_FORMAT ||
    rec.kdf !== 'PBKDF2-SHA256' ||
    rec.cipher !== 'AES-GCM-256' ||
    typeof rec.iterations !== 'number' ||
    !Number.isSafeInteger(rec.iterations) ||
    rec.iterations < MIN_ITERATIONS ||
    rec.iterations > MAX_ITERATIONS ||
    typeof rec.salt_b64 !== 'string' ||
    typeof rec.iv_b64 !== 'string' ||
    typeof rec.ciphertext_b64 !== 'string'
  ) {
    throw new Error('Unsupported or malformed proof archive envelope.');
  }

  const salt = base64ToBytes(rec.salt_b64);
  const iv = base64ToBytes(rec.iv_b64);
  const ciphertext = base64ToBytes(rec.ciphertext_b64);
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || ciphertext.length < 16) {
    throw new Error('Malformed encrypted archive parameters.');
  }

  const key = await deriveAesKey(passphrase, salt, rec.iterations, ['decrypt']);
  let plainBuf: ArrayBuffer;
  try {
    plainBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext),
    );
  } catch {
    throw new Error('Decryption failed — wrong passphrase or corrupted archive.');
  }

  const decoded = JSON.parse(new TextDecoder().decode(plainBuf)) as {
    v?: number;
    cards?: unknown;
  };
  if (decoded.v !== 1 || !Array.isArray(decoded.cards)) {
    throw new Error('Decrypted archive payload has invalid structure.');
  }
  return decoded.cards as ProofCardData[];
}
