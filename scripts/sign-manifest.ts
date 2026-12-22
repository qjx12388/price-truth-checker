import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  canonicalizeManifestPayload,
  createDefaultManifest,
  isSafeSelectorRecord,
  validateManifestShape,
  verifySelectorManifest,
  type SelectorManifest,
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

export async function signSelectorManifest(
  manifest: SelectorManifest,
  privateKeyInput: string | crypto.KeyObject,
): Promise<{ signed: SelectorManifest; sha256: string; publicKeySpkiB64: string }> {
  if (!validateManifestShape({ ...manifest, signature_ed25519: '' })) {
    throw new Error('Candidate manifest failed schema validation.');
  }
  for (const [merchant, entry] of Object.entries(manifest.merchants)) {
    if (!entry || !isSafeSelectorRecord(entry.selectors)) {
      throw new Error(`Unsafe or invalid selector record for merchant: ${merchant}`);
    }
  }

  const privateKey =
    typeof privateKeyInput === 'string'
      ? importEd25519PrivateKey(privateKeyInput)
      : privateKeyInput;

  const canonical = canonicalizeManifestPayload(manifest);
  const signature = crypto.sign(null, Buffer.from(canonical, 'utf8'), privateKey);
  const signed: SelectorManifest = {
    schema_version: manifest.schema_version,
    issued_at: manifest.issued_at,
    merchants: structuredClone(manifest.merchants),
    signature_ed25519: signature.toString('base64'),
  };

  const publicKeySpkiB64 = exportPublicKeySpkiBase64(privateKey);
  const verified = await verifySelectorManifest(signed, publicKeySpkiB64);
  if (!verified) {
    throw new Error('Self-verification failed immediately after signing.');
  }

  const serialized = `${JSON.stringify(signed, null, 2)}\n`;
  const sha256 = crypto.createHash('sha256').update(serialized, 'utf8').digest('hex');
  return { signed, sha256, publicKeySpkiB64 };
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
      'Usage: node --experimental-strip-types scripts/sign-manifest.ts (--in candidate.json | --default) --out manifest.json [--private-key-env MANIFEST_SIGNING_PRIVATE_KEY | --private-key-file key.pem] [--public-key spki_b64] [--issued-at ISO]',
    );
    process.exit(0);
  }
  const inPath = getArg(args, '--in');
  const outPath = getArg(args, '--out');
  const useDefault = args.includes('--default');
  const keyEnvName = getArg(args, '--private-key-env') ?? 'MANIFEST_SIGNING_PRIVATE_KEY';
  const keyFile = getArg(args, '--private-key-file');
  const expectedPub = getArg(args, '--public-key');
  const issuedAtOverride = getArg(args, '--issued-at');

  if (!outPath || (!inPath && !useDefault)) {
    console.error(
      'Usage: node --experimental-strip-types scripts/sign-manifest.ts (--in candidate.json | --default) --out manifest.json [--private-key-env MANIFEST_SIGNING_PRIVATE_KEY | --private-key-file key.pem] [--public-key spki_b64] [--issued-at ISO]',
    );
    process.exit(1);
  }

  const privateKeyRaw = keyFile
    ? fs.readFileSync(path.resolve(keyFile), 'utf8')
    : process.env[keyEnvName];
  if (!privateKeyRaw || !privateKeyRaw.trim()) {
    console.error(
      `Missing Ed25519 private key. Provide --private-key-file or set env var ${keyEnvName}.`,
    );
    process.exit(1);
  }

  const candidate = useDefault
    ? createDefaultManifest(issuedAtOverride ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'))
    : (JSON.parse(fs.readFileSync(path.resolve(inPath!), 'utf8')) as SelectorManifest);

  if (issuedAtOverride) {
    candidate.issued_at = issuedAtOverride;
  }

  const { signed, sha256, publicKeySpkiB64 } = await signSelectorManifest(
    candidate,
    privateKeyRaw,
  );

  if (expectedPub && expectedPub.trim() !== '') {
    const ok = await verifySelectorManifest(signed, expectedPub.trim());
    if (!ok) {
      console.error('Signature failed verification against --public-key.');
      process.exit(1);
    }
  }

  const resolvedOut = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  const serialized = `${JSON.stringify(signed, null, 2)}\n`;
  fs.writeFileSync(resolvedOut, serialized, 'utf8');
  fs.writeFileSync(
    `${resolvedOut}.sha256`,
    `${sha256}  ${path.basename(resolvedOut)}\n`,
    'utf8',
  );

  console.log(
    JSON.stringify({
      ok: true,
      out: resolvedOut,
      issued_at: signed.issued_at,
      sha256,
      public_key_spki_b64: publicKeySpkiB64,
    }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  void main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
