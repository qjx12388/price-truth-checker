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
    return {
      name: '__MSG_extName__',
      description: '__MSG_extDescription__',
      default_locale: 'en',
      version: '1.0.0',
      permissions: isFirefox
        ? ['storage', 'activeTab', 'alarms']
        : ['storage', 'activeTab', 'alarms', 'sidePanel'],
      host_permissions: [...MVP_HOST_PERMISSIONS],
      action: {
        default_title: '__MSG_extName__',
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
