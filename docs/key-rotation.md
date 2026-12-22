# Ed25519 Key Rotation & Emergency Recovery Runbook

> **Applies To:**  
> 1. Selector Manifest Signing (`MANIFEST_PUBLIC_KEY_SPKI_RING` in `shared/src/manifest.ts`)  
> 2. Offline Supporter Token Signing (`SUPPORTER_PUBLIC_KEY_SPKI_RING` in `shared/src/supporter-token.ts`)

**Golden Rule:** Private keys are **never** generated inside, written to, or committed to this Git repository. Store signing keys exclusively in an offline hardware-backed password manager / HSM / CI secret store.

---

## 1. Key Format

- Algorithm: **Ed25519**
- Public key format in code/env: **base64-encoded SPKI DER** (passed as 2-slot array `[slot0, slot1]`, or comma-separated build env `VITE_PTC_MANIFEST_PUBKEYS` / `VITE_PTC_SUPPORTER_PUBKEYS`).
- Private key format for CLI scripts: **PKCS#8 PEM or base64 DER** passed via environment variable or local file outside the repo.

Generate an offline keypair (example using Node.js 22+ outside the repo):

```bash
node -e "const c=require('node:crypto'),fs=require('node:fs'); \
const k=c.generateKeyPairSync('ed25519'); \
fs.writeFileSync('ptc-key-next.pem', k.privateKey.export({type:'pkcs8',format:'pem'}), {mode:0o600}); \
console.log('PUB_SPKI_B64=' + k.publicKey.export({type:'spki',format:'der'}).toString('base64'));"
```

---

## 2. Planned Zero-Downtime Rotation (Manifest Key Ring)

1. **Stage `key_next` in Slot 1:** Keep `key_active` in Slot 0 and put `key_next` SPKI base64 in Slot 1 (`[key_active, key_next]`). Ship a `1.0.x` release so clients trust both keys.
2. **Sign With `key_next`:** Generate the next manifest with a strictly newer UTC `issued_at`:
   ```bash
   MANIFEST_SIGNING_PRIVATE_KEY="$(cat /secure/ptc-key-next.pem)" \
     node --experimental-strip-types scripts/sign-manifest.ts \
       --in candidate.json \
       --out manifest.json \
       --public-key "<PUB_SPKI_B64>"
   ```
   Verify `manifest.json.sha256` and publish via CDN / Worker secret `SELECTOR_MANIFEST_JSON`.
3. **Anti-Downgrade Check:** Older manifests signed by `key_active` with an earlier `issued_at` are automatically rejected (`downgrade_rejected`).
4. **Promote & Retire:** On the following minor/patch release, shift `key_next` into Slot 0 and clear or stage a new key in Slot 1 (`[key_next, key_future]`). Destroy the retired private key copy according to backup policy.

---

## 3. Planned Zero-Downtime Rotation (Supporter Token Key Ring)

1. Add `supporter_key_next` SPKI base64 into Slot 1 of `SUPPORTER_PUBLIC_KEY_SPKI_RING` (or `VITE_PTC_SUPPORTER_PUBKEYS`), keeping `supporter_key_active` in Slot 0 until all existing active tokens issued by `supporter_key_active` expire (`exp_yyyymm`).
2. Issue new tokens strictly with `supporter_key_next` via offline portal or maintainer CLI:
   ```bash
   SUPPORTER_SIGNING_PRIVATE_KEY="$(cat /secure/ptc-supporter-next.pem)" \
     node --experimental-strip-types scripts/issue-supporter-token.ts \
       --exp 202701 \
       --public-key "<PUB_SPKI_B64>"
   ```
   Note: Payloads strictly accept `{ tier: "supporter", exp_yyyymm }` only — zero emails or customer IDs.
3. Once all tokens signed by `supporter_key_active` have passed `exp_yyyymm`, remove `supporter_key_active` from the ring on the next release.

---

## 4. Emergency Key Compromise or Adapter Kill-Switch (`<= 24h` SLA)

1. **Merchant Adapter Emergency Pause (Kill-Switch):** Set `"enabled": false` on the affected merchant inside `candidate.json`, sign with the uncompromised rotation key in Slot 1 with a strictly newer `issued_at`, and deploy immediately. Extensions disable that adapter on next manifest sync without waiting for store review.
2. **Manifest Key Compromise:**
   - Immediately publish a replacement manifest signed by the uncompromised Slot 1 key (`issued_at` > compromised manifest timestamp).
   - Ship an expedited `1.0.x` release removing the compromised public key from `MANIFEST_PUBLIC_KEY_SPKI_RING`.
   - Post a security advisory referencing the compromised key's SHA-256 fingerprint.
3. **Supporter Key Compromise:**
   - Ship an expedited `1.0.x` release replacing the compromised public key in `SUPPORTER_PUBLIC_KEY_SPKI_RING`.
   - Re-issue fresh unlinkable `PTS1` tokens to affected supporters via the external billing portal (never collecting emails inside the extension).

---

## 5. Automated Verification Drill

Every execution of `npm run release:check` (and `.github/workflows/nightly-canary.yml`) runs ephemeral in-memory key-rotation drills with **zero private keys on disk**:
- `ed25519-manifest-drill`: verifies `key_v1` (`slot 0`), rotation to `key_v2` (`slot 1`), `enabled: false` kill-switch, monotonic `issued_at` downgrade rejection, and tamper rejection.
- `ed25519-supporter-token-drill`: verifies `key_A` (`slot 0`), rotation to `key_B` (`slot 1`), expiry rejection, tamper rejection, and extra/PII field rejection (`pii_field_rejected`).
