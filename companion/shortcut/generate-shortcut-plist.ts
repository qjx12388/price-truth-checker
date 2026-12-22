import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_COMPANION_HOST = 'https://companion.price-truth-checker.app';

export function buildShortcutPlistXml(companionHost = DEFAULT_COMPANION_HOST): string {
  const cleanHost = companionHost.replace(/\/+$/, '');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>WFWorkflowMinimumClientVersionString</key>
  <string>900</string>
  <key>WFWorkflowMinimumClientVersion</key>
  <integer>900</integer>
  <key>WFWorkflowClientVersion</key>
  <string>2302.0.4</string>
  <key>WFWorkflowIcon</key>
  <dict>
    <key>WFWorkflowIconStartColor</key>
    <integer>4282601983</integer>
    <key>WFWorkflowIconGlyphNumber</key>
    <integer>61440</integer>
  </dict>
  <key>WFWorkflowTypes</key>
  <array>
    <string>ActionExtension</string>
  </array>
  <key>WFWorkflowInputContentItemClasses</key>
  <array>
    <string>WFStringContentItem</string>
    <string>WFURLContentItem</string>
  </array>
  <key>WFWorkflowActions</key>
  <array>
    <dict>
      <key>WFWorkflowActionIdentifier</key>
      <string>is.workflow.actions.urlencode</string>
      <key>WFWorkflowActionParameters</key>
      <dict>
        <key>WFInput</key>
        <dict>
          <key>Value</key>
          <dict>
            <key>Type</key>
            <string>ExtensionInput</string>
          </dict>
          <key>WFSerializationType</key>
          <string>WFTextTokenAttachment</string>
        </dict>
        <key>UUID</key>
        <string>11111111-1111-4111-8111-111111111111</string>
      </dict>
    </dict>
    <dict>
      <key>WFWorkflowActionIdentifier</key>
      <string>is.workflow.actions.url</string>
      <key>WFWorkflowActionParameters</key>
      <dict>
        <key>WFURLActionURL</key>
        <dict>
          <key>Value</key>
          <dict>
            <key>attachmentsByRange</key>
            <dict>
              <key>{${`${cleanHost}/?text=`.length}, 1}</key>
              <dict>
                <key>OutputName</key>
                <string>URL Encoded Text</string>
                <key>OutputUUID</key>
                <string>11111111-1111-4111-8111-111111111111</string>
                <key>Type</key>
                <string>ActionOutput</string>
              </dict>
            </dict>
            <key>string</key>
            <string>${cleanHost}/?text=\uFFFC</string>
          </dict>
          <key>WFSerializationType</key>
          <string>WFTextTokenString</string>
        </dict>
        <key>UUID</key>
        <string>22222222-2222-4222-8222-222222222222</string>
      </dict>
    </dict>
    <dict>
      <key>WFWorkflowActionIdentifier</key>
      <string>is.workflow.actions.openurl</string>
      <key>WFWorkflowActionParameters</key>
      <dict>
        <key>WFInput</key>
        <dict>
          <key>Value</key>
          <dict>
            <key>OutputName</key>
            <string>URL</string>
            <key>OutputUUID</key>
            <string>22222222-2222-4222-8222-222222222222</string>
            <key>Type</key>
            <string>ActionOutput</string>
          </dict>
          <key>WFSerializationType</key>
          <string>WFTextTokenAttachment</string>
        </dict>
      </dict>
    </dict>
  </array>
</dict>
</plist>
`;
}

function main(): void {
  const args = process.argv.slice(2);
  const hostIdx = args.indexOf('--host');
  const outIdx = args.indexOf('--out');
  const host = (hostIdx !== -1 && args[hostIdx + 1]) || DEFAULT_COMPANION_HOST;
  const outPath = path.resolve(
    (outIdx !== -1 && args[outIdx + 1]) ||
      'companion/shortcut/Check-Price-Truth.unsigned.shortcut',
  );
  const xml = buildShortcutPlistXml(host);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, xml, 'utf8');
  console.log(`Generated unsigned iOS Shortcut plist: ${outPath}`);
  console.log(
    `To sign on macOS: shortcuts sign --mode anyone --input "${outPath}" --output "companion/shortcut/Check-Price-Truth.shortcut"`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}
