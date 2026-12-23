import { defineConfig } from 'wxt';
import preact from '@preact/preset-vite';

export const MVP_HOST_PERMISSIONS = [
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
] as const;

export default defineConfig({
  outDir: '.output',
  vite: () => ({
    plugins: [preact()],
  }),
  manifest: ({ browser }) => {
    const isFirefox = browser === 'firefox';
    const isSafari = browser === 'safari';
    return {
      name: '__MSG_extName__',
      description: '__MSG_extDescription__',
      default_locale: 'en',
      version: '1.1.1',
      icons: {
        16: 'icons/16.png',
        32: 'icons/32.png',
        48: 'icons/48.png',
        128: 'icons/128.png',
        256: 'icons/256.png',
      },
      permissions:
        isFirefox || isSafari
          ? ['storage', 'activeTab', 'alarms']
          : ['storage', 'activeTab', 'alarms', 'sidePanel'],
      host_permissions: [...MVP_HOST_PERMISSIONS],
      action: {
        default_title: '__MSG_extName__',
        default_icon: {
          16: 'icons/16.png',
          32: 'icons/32.png',
        },
      },
      content_security_policy: {
        extension_pages: "script-src 'self'; object-src 'self'",
      },
      ...(isFirefox
        ? {
            browser_specific_settings: {
              gecko: {
                id: 'price-truth-checker@qjx12388.github.io',
                strict_min_version: '140.0',
                data_collection_permissions: {
                  required: ['none'],
                  optional: ['technicalAndInteraction'],
                },
              },
            },
          }
        : {}),
    };
  },
});
