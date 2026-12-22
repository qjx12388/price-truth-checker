import { defineContentScript } from 'wxt/utils/define-content-script';
import { AdapterRegistry } from '../src/adapters/registry.js';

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

    const sendScan = () => {
      try {
        const currentUrl = new URL(window.location.href);
        const result = registry.run(document, currentUrl);
        if (result.status === 'UNSUPPORTED') return;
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
    };

    const scheduleScan = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (typeof requestIdleCallback === 'function') {
          requestIdleCallback(sendScan, { timeout: 200 });
        } else {
          sendScan();
        }
      }, 250);
    };

    // Initial read-only scan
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

    // Allow explicit on-demand rescan from the side panel
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'PTC_RESCAN') {
        sendScan();
        sendResponse({ ok: true });
      }
      return false;
    });
  },
});
