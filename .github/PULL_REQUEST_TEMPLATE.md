## Summary
<!-- Briefly describe what changed and why. -->

## Verification
- [ ] `npm run release:check` passes (typecheck, build, Vitest, bundle budgets, `background-sw-boot`, crypto drills)
- [ ] `node --experimental-strip-types scripts/scrub-fixture.ts --scan fixtures` passes with zero PII findings

## Privacy & Store Compliance Checklist
- [ ] Zero `<all_urls>`, zero affiliate links, zero auto-popups, zero remote executable code
- [ ] Opt-out mode still emits `0` outbound bytes
- [ ] Any updated HTML fixtures are sanitized with zero personal/order data
