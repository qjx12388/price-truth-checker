import { defineBackground } from 'wxt/utils/define-background';
import {
  buildObservationPayload,
  computeFeeBreakdown,
  formatBadgeDelta,
  type ParityResponse,
  type PriceObservation,
  type SelectorManifest,
} from '@price-truth-checker/shared';
import type { RunResult } from '../src/adapters/registry.js';
import {
  MANIFEST_REFRESH_INTERVAL_MS,
  ManifestClient,
  resolveManifestUrl,
} from '../src/manifest-client.js';
import {
  DEFAULT_PARITY_SETTINGS,
  mapSelectorErrorsToHealthCode,
  ParityClient,
  type ParitySettings,
} from '../src/parity-client.js';

const SETTINGS_KEY = 'ptc_parity_settings_v1';
const SLOTS_KEY = 'ptc_compare_slots_v1';
const TAB_STATE_PREFIX = 'ptc_tab_';
const MANIFEST_ALARM_NAME = 'ptc_manifest_refresh_24h';

export interface CompareSlots {
  slotA: PriceObservation | null;
  slotB: PriceObservation | null;
}

const memoryTabStates = new Map<number, RunResult>();
let memorySlots: CompareSlots = { slotA: null, slotB: null };
const parityClient = new ParityClient();
const manifestClient = new ManifestClient();
let memoryManifest: SelectorManifest | null = null;

async function refreshManifestIfDue(force = false): Promise<SelectorManifest | null> {
  try {
    if (!force && !(await manifestClient.isRefreshDue())) {
      memoryManifest = await manifestClient.getCachedManifest();
      return memoryManifest;
    }
    const settings = await getSettings();
    const result = await manifestClient.syncManifest(
      resolveManifestUrl(settings.apiBaseUrl),
    );
    memoryManifest = result.manifest;
    return result.manifest;
  } catch {
    return memoryManifest;
  }
}

async function getSettings(): Promise<ParitySettings> {
  try {
    const res = await chrome.storage.local.get(SETTINGS_KEY);
    const saved = res[SETTINGS_KEY] as Partial<ParitySettings> | undefined;
    return { ...DEFAULT_PARITY_SETTINGS, ...saved };
  } catch {
    return DEFAULT_PARITY_SETTINGS;
  }
}

async function saveTabState(tabId: number, result: RunResult): Promise<void> {
  memoryTabStates.set(tabId, result);
  try {
    if (chrome.storage?.session) {
      await chrome.storage.session.set({ [`${TAB_STATE_PREFIX}${tabId}`]: result });
    }
  } catch {
    // Fallback to memoryTabStates
  }
}

async function loadTabState(tabId: number): Promise<RunResult | null> {
  const cached = memoryTabStates.get(tabId);
  if (cached) return cached;
  try {
    if (chrome.storage?.session) {
      const key = `${TAB_STATE_PREFIX}${tabId}`;
      const res = await chrome.storage.session.get(key);
      return (res[key] as RunResult | undefined) ?? null;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function updateBadge(tabId: number, result: RunResult): void {
  if (!chrome.action?.setBadgeText) return;
  if (result.status === 'UNSUPPORTED' || result.observations.length === 0) {
    void chrome.action.setBadgeText({ tabId, text: '' });
    return;
  }
  if (result.status === 'DEGRADED' || result.status === 'DISABLED') {
    void chrome.action.setBadgeText({ tabId, text: '!' });
    void chrome.action?.setBadgeBackgroundColor?.({ tabId, color: '#D97706' });
    return;
  }
  const primary = result.observations[0];
  if (!primary) return;
  const breakdown = computeFeeBreakdown(
    primary.basePrice.amountMinor,
    primary.allInPrice.amountMinor,
    primary.fees,
  );
  const deltaText = formatBadgeDelta(
    breakdown.feeDeltaMinor,
    primary.allInPrice.currency,
  );
  void chrome.action.setBadgeText({ tabId, text: deltaText });
  void chrome.action?.setBadgeBackgroundColor?.({
    tabId,
    color: breakdown.feeDeltaMinor > 0 ? '#DC2626' : '#059669',
  });
}

async function getSlots(): Promise<CompareSlots> {
  try {
    if (chrome.storage?.session) {
      const res = await chrome.storage.session.get(SLOTS_KEY);
      const saved = res[SLOTS_KEY] as CompareSlots | undefined;
      if (saved) {
        memorySlots = saved;
        return saved;
      }
      return memorySlots;
    }
  } catch {
    // Fallback to memorySlots (e.g. Safari < 16.4)
  }
  return memorySlots;
}

async function setSlot(
  slot: 'slotA' | 'slotB',
  observation: PriceObservation | null,
): Promise<CompareSlots> {
  const current = await getSlots();
  const next: CompareSlots = { ...current, [slot]: observation };
  memorySlots = next;
  try {
    if (chrome.storage?.session) {
      await chrome.storage.session.set({ [SLOTS_KEY]: next });
    }
  } catch {
    // Fallback to memorySlots
  }
  return next;
}

export default defineBackground(() => {
  // Click toolbar icon to open Side Panel (never auto-opens!)
  try {
    if (chrome.sidePanel?.setPanelBehavior) {
      void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    }
  } catch {
    // Firefox uses sidebar_action automatically
  }

  // Schedule 24h signed selector manifest refresh (read-only CSS selectors + kill-switch)
  try {
    if (chrome.alarms?.create) {
      chrome.alarms.create(MANIFEST_ALARM_NAME, {
        periodInMinutes: Math.round(MANIFEST_REFRESH_INTERVAL_MS / 60_000),
      });
    }
    chrome.alarms?.onAlarm?.addListener((alarm) => {
      if (alarm?.name === MANIFEST_ALARM_NAME) {
        void refreshManifestIfDue(true);
      }
    });
  } catch {
    // Gracefully skip if alarms API is unavailable
  }

  chrome.runtime.onInstalled?.addListener(() => {
    void refreshManifestIfDue(true);
  });
  chrome.runtime.onStartup?.addListener(() => {
    void refreshManifestIfDue(false);
  });
  void refreshManifestIfDue(false);

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const type = message?.type as string | undefined;

    if (type === 'PTC_GET_MANIFEST') {
      const load = async () => {
        if (memoryManifest) return memoryManifest;
        memoryManifest = await manifestClient.getCachedManifest();
        return memoryManifest;
      };
      void load().then((manifest) => sendResponse({ manifest }));
      return true;
    }

    if (type === 'PTC_SCAN_RESULT') {
      const tabId = sender.tab?.id;
      const result = message.payload as RunResult | undefined;
      if (typeof tabId === 'number' && result) {
        void saveTabState(tabId, result).then(() => {
          updateBadge(tabId, result);
          try {
            chrome.runtime.sendMessage(
              { type: 'PTC_STATE_UPDATED', tabId, state: result },
              () => void chrome.runtime.lastError,
            );
          } catch {
            // No open popup/sidepanel listener
          }
        });
        // Opt-in community submit + independent opt-in anonymous adapter health counter
        // (STRICT 0 outbound bytes when communityOptIn and shareAdapterHealth are both false)
        const primary = result.observations[0];
        if (result.merchant && result.status !== 'UNSUPPORTED') {
          void getSettings().then(async (settings) => {
            if (
              primary &&
              result.status === 'OK' &&
              settings.communityOptIn &&
              settings.shareObservations
            ) {
              const built = await buildObservationPayload(
                primary,
                settings.regionBucket,
              );
              if (built) {
                await parityClient.submit(built.payload, settings);
              }
            }

            if (
              settings.shareAdapterHealth &&
              (result.status === 'OK' ||
                result.status === 'PARTIAL' ||
                result.status === 'DEGRADED')
            ) {
              const adapterVersion = primary?.adapterVersion ?? '0.3.0';
              await parityClient.submitHealthEvent(
                {
                  merchant: result.merchant!,
                  adapter_version: adapterVersion,
                  status: result.status,
                  error_code: mapSelectorErrorsToHealthCode(
                    result.status,
                    result.errors,
                  ),
                },
                settings,
              );
            }
          });
        }
      }
      sendResponse({ ok: true });
      return false;
    }

    if (type === 'PTC_GET_ACTIVE_STATE') {
      const requestedTabId = message.tabId as number | undefined;
      const resolveTab = async () => {
        if (typeof requestedTabId === 'number') {
          return loadTabState(requestedTabId);
        }
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (typeof tab?.id !== 'number') return null;
        return loadTabState(tab.id);
      };
      void resolveTab().then((state) => sendResponse({ state }));
      return true;
    }

    if (type === 'PTC_GET_SLOTS') {
      void getSlots().then((slots) => sendResponse({ slots }));
      return true;
    }

    if (type === 'PTC_SET_SLOT') {
      const slot = message.slot as 'slotA' | 'slotB';
      const obs = (message.observation as PriceObservation | null) ?? null;
      void setSlot(slot, obs).then((slots) => sendResponse({ slots }));
      return true;
    }

    if (type === 'PTC_GET_SETTINGS') {
      void getSettings().then((settings) => sendResponse({ settings }));
      return true;
    }

    if (type === 'PTC_SET_SETTINGS') {
      const next = message.settings as Partial<ParitySettings>;
      void getSettings().then(async (current) => {
        const merged: ParitySettings = { ...current, ...next };
        await chrome.storage.local.set({ [SETTINGS_KEY]: merged });
        sendResponse({ settings: merged });
      });
      return true;
    }

    if (type === 'PTC_LOOKUP_PARITY') {
      const obs = message.observation as PriceObservation | undefined;
      if (!obs) {
        sendResponse({ parity: null, parityKey: null });
        return false;
      }
      void getSettings().then(async (settings) => {
        const built = await buildObservationPayload(obs, settings.regionBucket);
        if (!built) {
          sendResponse({ parity: null, parityKey: null });
          return;
        }
        // Strictly 0 bytes when settings.communityOptIn === false
        const parity: ParityResponse | null = await parityClient.lookup(
          built.parityKey,
          obs.allInPrice.currency,
          settings,
        );
        sendResponse({ parity, parityKey: built.parityKey });
      });
      return true;
    }

    return false;
  });

  chrome.tabs.onActivated?.addListener(({ tabId }) => {
    void loadTabState(tabId).then((state) => {
      try {
        chrome.runtime.sendMessage(
          { type: 'PTC_STATE_UPDATED', tabId, state },
          () => void chrome.runtime.lastError,
        );
      } catch {
        // No open popup/sidepanel listener
      }
    });
  });

  chrome.tabs.onRemoved?.addListener((tabId) => {
    memoryTabStates.delete(tabId);
    try {
      void chrome.storage.session?.remove(`${TAB_STATE_PREFIX}${tabId}`);
    } catch {
      // Ignore
    }
  });
});
