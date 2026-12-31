import { defineContentScript } from 'wxt/utils/define-content-script';
import type { SelectorManifest } from '@price-truth-checker/shared';
import { AdapterRegistry } from '../src/adapters/registry.js';
import { fingerprintRunResult } from '../src/content-fingerprint.js';

export const CONTENT_MATCH_PATTERNS = [
  '*://*.airbnb.com/*',
  '*://airbnb.com/*',
  '*://*.airbnb.cn/*',
  '*://*.instacart.com/*',
  '*://*.doordash.com/*',
  '*://*.ticketmaster.com/*',
  '*://item.jd.com/*',
  '*://cart.jd.com/*',
  '*://trade.jd.com/*',
  '*://flights.ctrip.com/*',
  '*://*.trip.com/flights/*',
  '*://*.temu.com/*',
  '*://temu.com/*',
  '*://*.bestbuy.com/*',
  '*://bestbuy.com/*',
];

export default defineContentScript({
  matches: CONTENT_MATCH_PATTERNS,
  runAt: 'document_idle',
  main() {
    const registry = new AdapterRegistry();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastHref = window.location.href;
    let manifestReady: Promise<void> | null = null;
    let lastSentFingerprint: string | null = null;
    let pendingWhileHidden = false;

    const loadVerifiedManifest = (): Promise<void> =>
      new Promise((resolve) => {
        try {
          chrome.runtime.sendMessage(
            { type: 'PTC_GET_MANIFEST' },
            (response: { manifest?: SelectorManifest | null } | undefined) => {
              void chrome.runtime.lastError;
              if (response && 'manifest' in response) {
                registry.setManifest(response.manifest ?? null);
              }
              resolve();
            },
          );
        } catch {
          resolve();
        }
      });

    const ensureManifestLoaded = (): Promise<void> => {
      if (!manifestReady) {
        manifestReady = loadVerifiedManifest();
      }
      return manifestReady;
    };

    const sendScan = (force = false) => {
      if (!force && document.hidden) {
        pendingWhileHidden = true;
        return;
      }
      pendingWhileHidden = false;
      void ensureManifestLoaded().then(() => {
        try {
          const currentUrl = new URL(window.location.href);
          const result = registry.run(document, currentUrl);
          if (result.status === 'UNSUPPORTED') {
            lastSentFingerprint = null;
            return;
          }
          const fp = fingerprintRunResult(currentUrl.href, result);
          if (!force && fp === lastSentFingerprint) return;
          lastSentFingerprint = fp;
          chrome.runtime.sendMessage(
            {
              type: 'PTC_SCAN_RESULT',
              payload: result,
            },
            () => {
              // Suppress disconnect errors when background worker sleeps
              void chrome.runtime.lastError;
            },
          );
        } catch {
          // Fault isolation: never break merchant page interactivity
        }
      });
    };

    const scheduleScan = () => {
      if (document.hidden) {
        pendingWhileHidden = true;
        return;
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (typeof requestIdleCallback === 'function') {
          requestIdleCallback(() => sendScan(false), { timeout: 200 });
        } else {
          sendScan(false);
        }
      }, 250);
    };

    const onVisibilityChange = () => {
      if (!document.hidden && pendingWhileHidden) {
        pendingWhileHidden = false;
        scheduleScan();
      }
    };

    // Initial read-only scan after loading cached verified manifest
    scheduleScan();

    // Observe SPA DOM updates (strictly read-only, zero merchant DOM mutation)
    const observer = new MutationObserver(() => {
      if (window.location.href !== lastHref) {
        lastHref = window.location.href;
      }
      scheduleScan();
    });
    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
      });
    }

    window.addEventListener('popstate', scheduleScan);
    window.addEventListener('hashchange', scheduleScan);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener(
      'pagehide',
      () => {
        observer.disconnect();
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        window.removeEventListener('popstate', scheduleScan);
        window.removeEventListener('hashchange', scheduleScan);
        document.removeEventListener('visibilitychange', onVisibilityChange);
      },
      { once: true },
    );

    // Allow explicit on-demand rescan from the side panel (refreshing manifest too)
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'PTC_RESCAN') {
        lastSentFingerprint = null;
        manifestReady = loadVerifiedManifest();
        sendScan(true);
        sendResponse({ ok: true });
      }
      return false;
    });
  },
});
