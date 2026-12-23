import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import wxtConfig, { MVP_HOST_PERMISSIONS } from '../wxt.config.js';

const ROOT = path.resolve(__dirname, '../..');

describe('Safari Web Extension compatibility & manifest invariants', () => {
  it('wxt.config.ts manifest omits sidePanel and sets icons for Safari', () => {
    const manifestFn = wxtConfig.manifest;
    expect(typeof manifestFn).toBe('function');
    if (typeof manifestFn !== 'function') return;

    const safariManifest = manifestFn({
      browser: 'safari',
      manifestVersion: 3,
      command: 'build',
      mode: 'production',
    }) as Record<string, unknown>;

    expect(safariManifest.default_locale).toBe('en');
    expect(safariManifest.version).toBe('1.0.0');
    expect(safariManifest.permissions).toEqual(['storage', 'activeTab', 'alarms']);
    expect(safariManifest.permissions).not.toContain('sidePanel');
    expect(safariManifest.host_permissions).toEqual([...MVP_HOST_PERMISSIONS]);
    expect(safariManifest.content_security_policy).toEqual({
      extension_pages: "script-src 'self'; object-src 'self'",
    });
    expect(safariManifest.icons).toEqual({
      16: 'icons/16.png',
      32: 'icons/32.png',
      48: 'icons/48.png',
      128: 'icons/128.png',
      256: 'icons/256.png',
    });

    const chromeManifest = manifestFn({
      browser: 'chrome',
      manifestVersion: 3,
      command: 'build',
      mode: 'production',
    }) as Record<string, unknown>;
    expect(chromeManifest.permissions).toContain('sidePanel');
  });

  it('sidepanel excludes Safari and popup includes only Safari', () => {
    const sidepanelHtml = fs.readFileSync(
      path.join(ROOT, 'extension/entrypoints/sidepanel/index.html'),
      'utf8',
    );
    const popupHtml = fs.readFileSync(
      path.join(ROOT, 'extension/entrypoints/popup/index.html'),
      'utf8',
    );
    expect(sidepanelHtml).toMatch(
      /<meta\s+name="manifest\.exclude"\s+content="\['safari'\]"\s*\/?>/,
    );
    expect(popupHtml).toMatch(
      /<meta\s+name="manifest\.include"\s+content="\['safari'\]"\s*\/?>/,
    );
    expect(popupHtml).toContain('class="popup-mode"');
  });

  it('background.ts guards setBadgeBackgroundColor optionally and falls back for slots', () => {
    const bgSrc = fs.readFileSync(
      path.join(ROOT, 'extension/entrypoints/background.ts'),
      'utf8',
    );
    expect(bgSrc).not.toMatch(/chrome\.action\.setBadgeBackgroundColor\s*\(/);
    expect(bgSrc).toMatch(/chrome\.action\?\.setBadgeBackgroundColor\?\.\(/);
    expect(bgSrc).toContain('memorySlots');
  });

  it('built safari-mv3 manifest uses popup.html without side_panel when present', () => {
    const safariManifestPath = path.join(
      ROOT,
      'extension/.output/safari-mv3/manifest.json',
    );
    if (!fs.existsSync(safariManifestPath)) return;

    const manifest = JSON.parse(
      fs.readFileSync(safariManifestPath, 'utf8'),
    ) as {
      manifest_version: number;
      permissions?: string[];
      host_permissions?: string[];
      side_panel?: unknown;
      action?: { default_popup?: string };
      icons?: Record<string, string>;
    };

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.action?.default_popup).toBe('popup.html');
    expect(manifest.side_panel).toBeUndefined();
    expect(manifest.permissions ?? []).not.toContain('sidePanel');
    expect(manifest.host_permissions).toHaveLength(15);
    expect(manifest.icons?.['128']).toBe('icons/128.png');
  });
});
