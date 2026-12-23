#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "ERROR: Safari Web Extension Xcode packaging requires macOS with Xcode." >&2
  exit 1
fi

if ! xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
  echo "ERROR: xcrun safari-web-extension-converter not found. Install Xcode and run xcode-select --install." >&2
  exit 1
fi

cd "$REPO_ROOT"
npm run build:safari

xcrun safari-web-extension-converter extension/.output/safari-mv3 \
  --project-location safari \
  --app-name "Price Truth Checker" \
  --bundle-identifier dev.pricetruthchecker.safari \
  --swift \
  --copy-resources \
  --no-open \
  --no-prompt \
  --force

cat <<'EOF'

Generated Xcode Safari Web Extension wrapper at:
  safari/Price Truth Checker/Price Truth Checker.xcodeproj

Local testing (free, no paid Developer account required):
  1. Open the .xcodeproj in Xcode and run the "Price Truth Checker (macOS)" scheme.
  2. In Safari, enable Settings -> Developer -> Allow Unsigned Extensions.
  3. Enable "Price Truth Checker" in Safari -> Settings -> Extensions.

Public distribution (Mac App Store / iOS App Store / Developer ID notarization):
  Configure your Apple Developer Team signing in Xcode before archiving.
EOF
