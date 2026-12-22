import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildSupporterSigningInput,
  bytesToBase64Url,
  validateSupporterTokenPayload,
  verifySupporterToken,
  type SupporterTokenPayload,
} from '../shared/dist/index.js';

export function importEd25519PrivateKey(input: string): crypto.KeyObject {
  const trimmed = input.trim();
  if (trimmed.includes('BEGIN PRIVATE KEY')) {
    return crypto.createPrivateKey({ key: trimmed, format: 'pem', type: 'pkcs8' });
  }
  const der = Buffer.from(trimmed, 'base64');
  return crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
}

export function exportPublicKeySpkiBase64(privateKey: crypto.KeyObject): string {
  const pub = crypto.createPublicKey(privateKey);
  return pub.export({ type: 'spki', format: 'der' }).toString('base64');
}

/**
 * Issue an unlinkable offline Ed25519 Supporter Token (`PTS1.<b64url(JSON)>.<b64url(Sig)>`).
 * Rejects any payload containing extra/PII fields.
 */
export async function signSupporterToken(
  payload: SupporterTokenPayload,
  privateKeyInput: string | crypto.KeyObject,
  nowDate?: Date,
): Promise<{ token: string; publicKeySpkiB64: string }> {
  const validation = validateSupporterTokenPayload(payload);
  if (!validation.ok) {
    throw new Error(
      `Invalid supporter token payload: ${validation.reason}${validation.extraFields ? ` (${validation.extraFields.join(',')})` : ''}`,
    );
  }

  const privateKey =
    typeof privateKeyInput === 'string'
      ? importEd25519PrivateKey(privateKeyInput)
      : privateKeyInput;

  const payloadJson = JSON.stringify({
    tier: validation.value.tier,
    exp_yyyymm: validation.value.exp_yyyymm,
  });
  const payloadB64Url = bytesToBase64Url(new TextEncoder().encode(payloadJson));
  const signingInput = buildSupporterSigningInput(payloadB64Url);
  const sig = crypto.sign(null, Buffer.from(signingInput, 'utf8'), privateKey);
  const token = `${signingInput}.${bytesToBase64Url(sig)}`;

  const publicKeySpkiB64 = exportPublicKeySpkiBase64(privateKey);
  if (nowDate) {
    const check = await verifySupporterToken(token, [publicKeySpkiB64], nowDate);
    if (!check.ok) {
      throw new Error(`Self-verification failed: ${check.reason}`);
    }
  }

  return { token, publicKeySpkiB64 };
}

function getArg(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1) return undefined;
  return args[idx + 1];
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(
      'Usage: node --experimental-strip-types scripts/issue-supporter-token.ts --exp YYYYMM [--tier supporter] [--private-key-env SUPPORTER_SIGNING_PRIVATE_KEY | --private-key-file key.pem] [--public-key spki_b64]',
    );
    process.exit(0);
  }
  const expRaw = getArg(args, '--exp');
  const tierRaw = getArg(args, '--tier') ?? 'supporter';
  const keyEnvName =
    getArg(args, '--private-key-env') ?? 'SUPPORTER_SIGNING_PRIVATE_KEY';
  const keyFile = getArg(args, '--private-key-file');
  const expectedPub = getArg(args, '--public-key');

  if (!expRaw || !/^\d{6}$/.test(expRaw)) {
    console.error(
      'Usage: node --experimental-strip-types scripts/issue-supporter-token.ts --exp YYYYMM [--tier supporter] [--private-key-env SUPPORTER_SIGNING_PRIVATE_KEY | --private-key-file key.pem] [--public-key spki_b64]',
    );
    process.exit(1);
  }

  const privateKeyRaw = keyFile
    ? fs.readFileSync(path.resolve(keyFile), 'utf8')
    : process.env[keyEnvName];
  if (!privateKeyRaw || !privateKeyRaw.trim()) {
    console.error(
      `Missing Ed25519 private key. Provide --private-key-file or set env var ${keyEnvName}. NEVER commit private keys.`,
    );
    process.exit(1);
  }

  const payload = {
    tier: tierRaw,
    exp_yyyymm: Number.parseInt(expRaw, 10),
  } as SupporterTokenPayload;

  const { token, publicKeySpkiB64 } = await signSupporterToken(
    payload,
    privateKeyRaw,
  );

  if (expectedPub && expectedPub.trim()) {
    const check = await verifySupporterToken(token, [expectedPub.trim()]);
    if (!check.ok) {
      console.error(`Verification against --public-key failed: ${check.reason}`);
      process.exit(1);
    }
  }

  const pubFingerprint = crypto
    .createHash('sha256')
    .update(publicKeySpkiB64, 'utf8')
    .digest('hex')
    .slice(0, 12);

  console.log(
    JSON.stringify({
      ok: true,
      token,
      exp_yyyymm: payload.exp_yyyymm,
      pub_sha256_prefix: pubFingerprint,
    }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  void main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
