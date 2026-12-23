import { useEffect, useState } from 'preact/hooks';
import {
  buildProofCardData,
  classifyDeltaSeverity,
  computeFeeBreakdown,
  formatMoneyMinor,
  formatPctFromBps,
  formatSignedMoneyMinor,
  formatYearMonth,
  renderProofCardMarkdown,
  type LocaleCode,
  type ParityResponse,
  type PriceObservation,
  type ProofCardData,
  type ProofCardLayout,
  type ProofCardRedactions,
  type ProofCardTheme,
} from '@price-truth-checker/shared';
import type { RunResult } from '../../src/adapters/registry.js';
import { UMETRIP_OFFICIAL_URL } from '../../src/direct-links.js';
import { detectDefaultLocale, t } from '../../src/i18n.js';
import {
  DEFAULT_PARITY_SETTINGS,
  openCleanCompareWindow,
  type ParitySettings,
} from '../../src/parity-client.js';
import { PromoPromiseStore } from '../../src/promo-store.js';
import {
  decryptProofArchive,
  encryptProofArchive,
} from '../../src/proof-archive.js';
import { renderProofCardPng } from '../../src/proof-canvas.js';
import {
  clampProofCardTheme,
  MAX_LOCAL_PROOF_HISTORY,
  PROOF_HISTORY_STORAGE_KEY,
  SUPPORTER_TOKEN_STORAGE_KEY,
  verifyLocalSupporterToken,
} from '../../src/supporter.js';

interface CompareSlots {
  slotA: PriceObservation | null;
  slotB: PriceObservation | null;
}

const promoStore = new PromoPromiseStore();

export function App() {
  const [locale, setLocale] = useState<LocaleCode>(() => detectDefaultLocale());
  const [scan, setScan] = useState<RunResult | null>(null);
  const [slots, setSlots] = useState<CompareSlots>({ slotA: null, slotB: null });
  const [settings, setSettings] = useState<ParitySettings>(DEFAULT_PARITY_SETTINGS);
  const [parity, setParity] = useState<ParityResponse | null>(null);
  const [parityKey, setParityKey] = useState<string>('000000000000');
  const [feedback, setFeedback] = useState<string>('');
  const [incognitoFallback, setIncognitoFallback] = useState<boolean>(false);
  const [redactions, setRedactions] = useState<ProofCardRedactions>({
    maskSku: true,
    maskDateAndRoute: false,
    maskStoreName: false,
    maskRegion: false,
  });
  const [cardTheme, setCardTheme] = useState<ProofCardTheme>('standard');
  const [supporterInput, setSupporterInput] = useState<string>('');
  const [supporterActive, setSupporterActive] = useState<boolean>(false);
  const [supporterExp, setSupporterExp] = useState<string>('');
  const [supporterNoticeKey, setSupporterNoticeKey] = useState<string>(
    'supporterStatusInactive',
  );
  const [archivePassphrase, setArchivePassphrase] = useState<string>('');
  const [proofHistory, setProofHistory] = useState<ProofCardData[]>([]);

  useEffect(() => {
    chrome.runtime.sendMessage({ type: 'PTC_GET_ACTIVE_STATE' }, (res) => {
      void chrome.runtime.lastError;
      if (res?.state) setScan(res.state as RunResult);
    });
    chrome.runtime.sendMessage({ type: 'PTC_GET_SLOTS' }, (res) => {
      void chrome.runtime.lastError;
      if (res?.slots) setSlots(res.slots as CompareSlots);
    });
    chrome.runtime.sendMessage({ type: 'PTC_GET_SETTINGS' }, (res) => {
      void chrome.runtime.lastError;
      if (res?.settings) setSettings(res.settings as ParitySettings);
    });
    try {
      chrome.storage?.local?.get(
        [SUPPORTER_TOKEN_STORAGE_KEY, PROOF_HISTORY_STORAGE_KEY],
        (res) => {
          void chrome.runtime.lastError;
          const savedToken = res?.[SUPPORTER_TOKEN_STORAGE_KEY];
          if (typeof savedToken === 'string' && savedToken.trim()) {
            setSupporterInput(savedToken);
            void verifyLocalSupporterToken(savedToken).then((out) => {
              if (out.ok) {
                setSupporterActive(true);
                setSupporterExp(formatYearMonth(out.payload.exp_yyyymm));
                setSupporterNoticeKey('supporterStatusActive');
              } else {
                setSupporterActive(false);
                setSupporterExp('');
                setSupporterNoticeKey(
                  out.reason === 'pii_field_rejected'
                    ? 'supporterStatusPiiRejected'
                    : out.reason === 'empty_key_ring'
                      ? 'supporterStatusNoKey'
                      : 'supporterStatusInvalid',
                );
              }
            });
          }
          const savedHist = res?.[PROOF_HISTORY_STORAGE_KEY];
          if (Array.isArray(savedHist)) {
            setProofHistory(savedHist as ProofCardData[]);
          }
        },
      );
    } catch {
      // Ignore storage unavailable in tests
    }

    const onStateUpdated = (message: { type?: string; tabId?: number; state?: RunResult | null }) => {
      if (message?.type !== 'PTC_STATE_UPDATED') return;
      if (typeof message.tabId === 'number' && chrome.tabs?.query) {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          void chrome.runtime.lastError;
          if (tabs[0]?.id === message.tabId) {
            setScan(message.state ?? null);
          }
        });
      } else {
        setScan(message.state ?? null);
      }
    };
    chrome.runtime?.onMessage?.addListener(onStateUpdated);
    return () => {
      chrome.runtime?.onMessage?.removeListener(onStateUpdated);
    };
  }, []);

  const primary = scan?.observations[0] ?? null;

  useEffect(() => {
    if (!primary || !settings.communityOptIn) {
      setParity(null);
      return;
    }
    chrome.runtime.sendMessage(
      { type: 'PTC_LOOKUP_PARITY', observation: primary },
      (res) => {
        void chrome.runtime.lastError;
        if (res?.parity) setParity(res.parity as ParityResponse);
        if (typeof res?.parityKey === 'string') setParityKey(res.parityKey);
      },
    );
  }, [primary, settings.communityOptIn]);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 2600);
  };

  const toggleLocale = () => {
    setLocale((prev) => (prev === 'en' ? 'zh-CN' : 'en'));
  };

  const updateSettings = (patch: Partial<ParitySettings>) => {
    const merged = { ...settings, ...patch };
    setSettings(merged);
    chrome.runtime.sendMessage(
      { type: 'PTC_SET_SETTINGS', settings: merged },
      () => void chrome.runtime.lastError,
    );
  };

  const saveSlot = (slot: 'slotA' | 'slotB') => {
    if (!primary) return;
    chrome.runtime.sendMessage(
      { type: 'PTC_SET_SLOT', slot, observation: primary },
      (res) => {
        void chrome.runtime.lastError;
        if (res?.slots) setSlots(res.slots as CompareSlots);
      },
    );
  };

  const handleCompareGuest = async () => {
    if (!scan?.cleanUrl) return;
    const outcome = await openCleanCompareWindow(scan.cleanUrl);
    if (!outcome.opened) {
      setIncognitoFallback(true);
    }
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showNotice(t(locale, 'copiedConfirm'));
    } catch {
      showNotice(text.slice(0, 64));
    }
  };

  const handleSavePromo = async () => {
    if (!primary || primary.promoPromises.length === 0) return;
    const promo = primary.promoPromises[0];
    if (!promo) return;
    await promoStore.save({
      merchant: primary.merchant,
      storeLabel: primary.displayLabel,
      promo,
      currency: primary.basePrice.currency,
      subtotalMinor: primary.basePrice.amountMinor,
    });
    showNotice(t(locale, 'promoSavedNotice'));
  };

  const buildCurrentProofCard = async () => {
    if (!primary) return null;
    const breakdown = computeFeeBreakdown(
      primary.basePrice.amountMinor,
      primary.allInPrice.amountMinor,
      primary.fees,
    );
    const hasSlots = slots.slotA && slots.slotB;
    const baselineCol = hasSlots && slots.slotB
      ? {
          label: locale === 'zh-CN' ? '访客 / 槽位 B' : 'Guest / Slot B',
          tierLabel: slots.slotB.tierFlag,
          baseMinor: slots.slotB.basePrice.amountMinor,
          mandatoryFeesMinor: computeFeeBreakdown(
            slots.slotB.basePrice.amountMinor,
            slots.slotB.allInPrice.amountMinor,
            slots.slotB.fees,
          ).mandatoryFeesMinor,
          taxMinor: computeFeeBreakdown(
            slots.slotB.basePrice.amountMinor,
            slots.slotB.allInPrice.amountMinor,
            slots.slotB.fees,
          ).taxMinor,
          discountMinor: computeFeeBreakdown(
            slots.slotB.basePrice.amountMinor,
            slots.slotB.allInPrice.amountMinor,
            slots.slotB.fees,
          ).discountMinor,
          optionalTipMinor: 0,
          optionalAddonMinor: 0,
          allInMinor: slots.slotB.allInPrice.amountMinor,
        }
      : {
          label: locale === 'zh-CN' ? '展示基础价' : 'Headline Base Price',
          tierLabel: 'guest',
          baseMinor: breakdown.baseMinor,
          mandatoryFeesMinor: 0,
          taxMinor: 0,
          discountMinor: 0,
          optionalTipMinor: 0,
          optionalAddonMinor: 0,
          allInMinor: breakdown.baseMinor,
        };

    const currentCol = {
      label: hasSlots
        ? locale === 'zh-CN'
          ? '当前会员 / 槽位 A'
          : 'Current / Slot A'
        : locale === 'zh-CN'
          ? '含必选费总计'
          : 'All-In Mandatory Total',
      tierLabel: primary.tierFlag,
      baseMinor: breakdown.baseMinor,
      mandatoryFeesMinor: breakdown.mandatoryFeesMinor,
      taxMinor: breakdown.taxMinor,
      discountMinor: breakdown.discountMinor,
      optionalTipMinor: breakdown.optionalTipMinor,
      optionalAddonMinor: breakdown.optionalAddonMinor,
      allInMinor: breakdown.allInMinor,
    };

    const policyNotes =
      primary.meta?.priceMatchChecklist?.map(
        (item) => `${item.label}: ${item.detail}`,
      ) ??
      (primary.meta?.promoConditionalFlag
        ? [
            `PROMO_CONDITIONAL${
              primary.meta.promoThresholdMinor !== undefined
                ? ` · min ${formatMoneyMinor(primary.meta.promoThresholdMinor, primary.allInPrice.currency)}`
                : ''
            }${
              primary.meta.promoEligibilityFinePrint
                ? ` · ${primary.meta.promoEligibilityFinePrint}`
                : ''
            }`,
          ]
        : undefined);

    return buildProofCardData({
      locale,
      merchant: primary.merchant,
      itemLabel: primary.displayLabel || primary.merchant,
      skuOrRouteHint: primary.skuOrRouteRaw,
      travelOrCheckDate: primary.directLookupPrompt?.depDate,
      regionBucket: settings.regionBucket,
      currency: primary.allInPrice.currency,
      parityKeyPrefix: parityKey.slice(0, 12),
      extensionVersion: '1.1.1',
      capturedAtIso: new Date().toISOString(),
      sourceKind: hasSlots ? 'local_guest_snapshot' : 'drip_fee_xray',
      baseline: baselineCol,
      current: currentCol,
      promoPromise: primary.promoPromises[0],
      policyNotes,
      redactions,
      includeDisputeTemplate: true,
    });
  };

  const persistHistory = (cards: ProofCardData[]) => {
    const trimmed = cards.slice(-MAX_LOCAL_PROOF_HISTORY);
    setProofHistory(trimmed);
    try {
      void chrome.storage?.local?.set({ [PROOF_HISTORY_STORAGE_KEY]: trimmed });
    } catch {
      // Ignore
    }
  };

  const handleVerifySupporter = async () => {
    const token = supporterInput.trim();
    if (!token) return;
    const out = await verifyLocalSupporterToken(token);
    if (out.ok) {
      setSupporterActive(true);
      setSupporterExp(formatYearMonth(out.payload.exp_yyyymm));
      setSupporterNoticeKey('supporterStatusActive');
      try {
        void chrome.storage?.local?.set({ [SUPPORTER_TOKEN_STORAGE_KEY]: token });
      } catch {
        // Ignore
      }
    } else {
      setSupporterActive(false);
      setSupporterExp('');
      setCardTheme('standard');
      setSupporterNoticeKey(
        out.reason === 'pii_field_rejected'
          ? 'supporterStatusPiiRejected'
          : out.reason === 'empty_key_ring'
            ? 'supporterStatusNoKey'
            : 'supporterStatusInvalid',
      );
    }
  };

  const handleClearSupporter = () => {
    setSupporterInput('');
    setSupporterActive(false);
    setSupporterExp('');
    setCardTheme('standard');
    setSupporterNoticeKey('supporterStatusInactive');
    try {
      void chrome.storage?.local?.remove(SUPPORTER_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const handleExportPng = async (layout: ProofCardLayout = 'landscape') => {
    const card = await buildCurrentProofCard();
    if (!card) return;
    persistHistory([...proofHistory, card]);
    const activeTheme = clampProofCardTheme(cardTheme, supporterActive);
    const { bytes } = await renderProofCardPng(card, layout, activeTheme);
    const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
      type: 'image/png',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `price-truth-${card.merchant}-${layout}-${activeTheme}-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleExportArchive = async () => {
    try {
      const current = await buildCurrentProofCard();
      const cards = current ? [...proofHistory, current] : [...proofHistory];
      if (current) persistHistory(cards);
      const envelope = await encryptProofArchive(cards, archivePassphrase);
      const blob = new Blob([JSON.stringify(envelope, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `price-truth-archive-${Date.now()}.ptc-archive.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showNotice(t(locale, 'archiveExported'));
    } catch {
      showNotice(t(locale, 'archiveError'));
    }
  };

  const handleImportArchive = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const imported = await decryptProofArchive(text, archivePassphrase);
      persistHistory([...proofHistory, ...imported]);
      showNotice(`${t(locale, 'archiveImported')} (${imported.length})`);
    } catch {
      showNotice(t(locale, 'archiveError'));
    }
  };

  const handleCopyMarkdown = async () => {
    const card = await buildCurrentProofCard();
    if (!card) return;
    await handleCopyText(renderProofCardMarkdown(card));
  };

  const breakdown = primary
    ? computeFeeBreakdown(
        primary.basePrice.amountMinor,
        primary.allInPrice.amountMinor,
        primary.fees,
      )
    : null;

  const deltaSeverity =
    primary && breakdown
      ? classifyDeltaSeverity(
          breakdown.feeDeltaMinor,
          breakdown.feeRatioBps,
          primary.merchant,
          primary.allInPrice.currency,
        )
      : 'none';

  const statusPillClass =
    scan?.status === 'OK'
      ? 'ok'
      : scan?.status === 'PARTIAL' || scan?.status === 'DEGRADED'
        ? 'amber'
        : 'neutral';

  const statusText =
    scan?.status === 'OK'
      ? t(locale, 'statusOk')
      : scan?.status === 'PARTIAL'
        ? t(locale, 'statusPartial')
        : scan?.status === 'DEGRADED'
          ? t(locale, 'statusDegraded')
          : scan?.status === 'DISABLED'
            ? t(locale, 'statusDisabled')
            : t(locale, 'statusUnsupported');

  const confidenceLabel = !parity
    ? t(locale, 'confidenceNone')
    : parity.confidence === 'UNCONFIRMED'
      ? t(locale, 'confidenceUnconfirmed')
      : parity.confidence === 'LOW'
        ? t(locale, 'confidenceLow')
        : parity.confidence === 'VERIFIED'
          ? t(locale, 'confidenceVerified')
          : t(locale, 'confidenceNone');

  return (
    <main class="panel">
      <header class="header">
        <h1>{t(locale, 'headerTitle')}</h1>
        <button type="button" class="lang-btn" onClick={toggleLocale}>
          {t(locale, 'langSwitchLabel')}
        </button>
      </header>

      {feedback && <div class="notice">{feedback}</div>}

      <section class="card">
        <div class="row">
          <span class={`pill ${statusPillClass}`}>{statusText}</span>
          {primary && <span class="pill neutral">{primary.merchant}</span>}
        </div>

        {primary && breakdown && scan?.status !== 'DEGRADED' && (
          <>
            <p class="muted">{primary.displayLabel}</p>

            <div class="badges">
              {primary.promoFlag === 'resale' && (
                <span class="pill amber">{t(locale, 'badgeResale')}</span>
              )}
              {primary.meta?.dynamicPricing && (
                <span class="pill amber">{t(locale, 'badgeDynamic')}</span>
              )}
              {primary.promoFlag === 'flash_sale' && (
                <span class="pill amber">{t(locale, 'badgeFlashSale')}</span>
              )}
              {primary.promoFlag === 'bundled_addon' && (
                <span class="pill red">{t(locale, 'badgeBundledAddon')}</span>
              )}
              {primary.promoFlag === 'promo_conditional' && (
                <span class="pill red">{t(locale, 'badgePromoConditional')}</span>
              )}
            </div>

            {primary.meta?.promoConditionalFlag && (
              <div class="notice">
                <p class="muted">{t(locale, 'promoConditionalWarning')}</p>
                {primary.meta.promoGiftCount !== undefined && (
                  <div class="row muted">
                    <span>{t(locale, 'labelPromoGiftCount')}</span>
                    <span>{primary.meta.promoGiftCount}</span>
                  </div>
                )}
                {primary.meta.promoThresholdMinor !== undefined && (
                  <div class="row muted">
                    <span>{t(locale, 'labelPromoThreshold')}</span>
                    <span>
                      {formatMoneyMinor(
                        primary.meta.promoThresholdMinor,
                        primary.allInPrice.currency,
                      )}
                    </span>
                  </div>
                )}
                {primary.meta.promoEligibilityFinePrint && (
                  <p class="muted">{primary.meta.promoEligibilityFinePrint}</p>
                )}
              </div>
            )}

            {primary.meta?.missingFeeDetails && (
              <p class="notice">{t(locale, 'openListingToVerify')}</p>
            )}
            {primary.meta?.nativeTotalBeforeTaxes && (
              <p class="muted">{t(locale, 'nativeTotalMode')}</p>
            )}

            <div class="row">
              <span>{t(locale, 'labelBasePrice')}</span>
              <span>
                {formatMoneyMinor(breakdown.baseMinor, primary.basePrice.currency)}
              </span>
            </div>

            {primary.fees.map((fee, idx) => (
              <div class="row muted" key={`${fee.code}-${idx}`}>
                <span>{t(locale, fee.labelKey)}</span>
                <span>
                  {formatSignedMoneyMinor(
                    fee.amountMinor,
                    primary.allInPrice.currency,
                  )}
                </span>
              </div>
            ))}

            <div class="row total">
              <span>{t(locale, 'labelAllInTotal')}</span>
              <span>
                {formatMoneyMinor(breakdown.allInMinor, primary.allInPrice.currency)}
              </span>
            </div>

            <div class="row">
              <span>{t(locale, 'labelFeeDelta')}</span>
              <span
                class={
                  deltaSeverity === 'red' || deltaSeverity === 'amber'
                    ? 'delta-positive'
                    : 'delta-ok'
                }
              >
                {formatSignedMoneyMinor(
                  breakdown.feeDeltaMinor,
                  primary.allInPrice.currency,
                )}{' '}
                ({formatPctFromBps(breakdown.feeRatioBps, true)})
              </span>
            </div>

            <div class="row muted">
              <span>{t(locale, 'labelPlatformFeePct')}</span>
              <span>{formatPctFromBps(breakdown.truePlatformFeeBps)}</span>
            </div>

            {breakdown.optionalTipMinor > 0 && (
              <p class="muted">
                {t(locale, 'labelTipExcluded')}:{' '}
                {formatMoneyMinor(
                  breakdown.optionalTipMinor,
                  primary.allInPrice.currency,
                )}
              </p>
            )}

            {breakdown.optionalAddonMinor > 0 && (
              <p class="muted">
                {t(locale, 'labelAddonExcluded')}:{' '}
                {formatMoneyMinor(
                  breakdown.optionalAddonMinor,
                  primary.allInPrice.currency,
                )}
                {primary.meta?.nonBundledSubtotalMinor !== undefined && (
                  <>
                    {' '}
                    · {t(locale, 'labelNonBundledFare')}:{' '}
                    {formatMoneyMinor(
                      primary.meta.nonBundledSubtotalMinor,
                      primary.allInPrice.currency,
                    )}
                  </>
                )}
              </p>
            )}

            {primary.merchant === 'jd' &&
              primary.meta?.plusPriceMinor !== undefined &&
              primary.meta?.regularPriceMinor !== undefined && (
                <div class="row">
                  <span>{t(locale, 'jdPlusVsRegular')}</span>
                  <span
                    class={
                      primary.meta.plusPriceMinor > primary.meta.regularPriceMinor
                        ? 'delta-positive'
                        : 'delta-ok'
                    }
                  >
                    {formatSignedMoneyMinor(
                      primary.meta.plusPriceMinor - primary.meta.regularPriceMinor,
                      primary.allInPrice.currency,
                    )}
                  </span>
                </div>
              )}

            {primary.merchant === 'bestbuy' &&
              (primary.meta?.memberPlusPriceMinor !== undefined ||
                primary.meta?.memberTotalPriceMinor !== undefined) && (
                <div>
                  <h2>{t(locale, 'sectionBestBuyMember')}</h2>
                  {primary.meta.regularPriceMinor !== undefined && (
                    <div class="row muted">
                      <span>{t(locale, 'bestbuyRegularPrice')}</span>
                      <span>
                        {formatMoneyMinor(
                          primary.meta.regularPriceMinor,
                          primary.allInPrice.currency,
                        )}
                      </span>
                    </div>
                  )}
                  {primary.meta.memberPlusPriceMinor !== undefined && (
                    <div class="row muted">
                      <span>{t(locale, 'bestbuyPlusPrice')}</span>
                      <span>
                        {formatMoneyMinor(
                          primary.meta.memberPlusPriceMinor,
                          primary.allInPrice.currency,
                        )}
                      </span>
                    </div>
                  )}
                  {primary.meta.memberTotalPriceMinor !== undefined && (
                    <div class="row muted">
                      <span>{t(locale, 'bestbuyTotalPrice')}</span>
                      <span>
                        {formatMoneyMinor(
                          primary.meta.memberTotalPriceMinor,
                          primary.allInPrice.currency,
                        )}
                      </span>
                    </div>
                  )}
                </div>
              )}

            {primary.meta?.priceMatchChecklist &&
              primary.meta.priceMatchChecklist.length > 0 && (
                <div>
                  <h2>{t(locale, 'sectionPriceMatch')}</h2>
                  {primary.meta.priceMatchChecklist.map((item, idx) => (
                    <div class="notice" key={`pm-${idx}`}>
                      <div class="row">
                        <span>{item.label}</span>
                        <span
                          class={`pill ${
                            item.eligible === true
                              ? 'ok'
                              : item.eligible === false
                                ? 'red'
                                : 'amber'
                          }`}
                        >
                          {t(
                            locale,
                            item.eligible === true
                              ? 'priceMatchEligible'
                              : item.eligible === false
                                ? 'priceMatchRestricted'
                                : 'priceMatchVerify',
                          )}
                        </span>
                      </div>
                      <p class="muted">{item.detail}</p>
                    </div>
                  ))}
                </div>
              )}

            {primary.meta?.couponAudit && primary.meta.couponAudit.length > 0 && (
              <div>
                <h2>{t(locale, 'sectionCouponAudit')}</h2>
                {primary.meta.couponAudit.map((c, idx) => (
                  <div class="row muted" key={`c-${idx}`}>
                    <span>{c.label}</span>
                    <span class={`pill ${c.eligible ? 'ok' : 'red'}`}>
                      {t(locale, c.eligible ? 'couponEligible' : 'couponLocked')}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {primary.promoPromises.length > 0 && (
              <button type="button" onClick={() => void handleSavePromo()}>
                {t(locale, 'btnSavePromo')}
              </button>
            )}

            {primary.directLookupPrompt && (
              <div class="btn-grid">
                <p class="muted">{t(locale, 'umetripHint')}</p>
                <button
                  type="button"
                  onClick={() => {
                    const url =
                      primary.directLookupPrompt?.officialUrl ??
                      UMETRIP_OFFICIAL_URL;
                    window.open(url, '_blank', 'noopener,noreferrer');
                  }}
                >
                  {t(locale, 'btnCheckDirectAirline')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = primary.directLookupPrompt;
                    const text = [p?.flightNo, p?.route, p?.depDate]
                      .filter(Boolean)
                      .join(' ');
                    void handleCopyText(text);
                  }}
                >
                  {t(locale, 'btnCopyFlightDetails')}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <section class="card">
        <h2>{t(locale, 'sectionParity')}</h2>
        <div class="btn-grid">
          {scan?.cleanUrl && (
            <button
              type="button"
              class="primary"
              onClick={() => void handleCompareGuest()}
            >
              {t(locale, 'btnCompareGuest')}
            </button>
          )}
          {incognitoFallback && scan?.cleanUrl && (
            <div class="notice">
              <p class="muted">{t(locale, 'incognitoFallbackHint')}</p>
              <button
                type="button"
                onClick={() => void handleCopyText(scan.cleanUrl ?? '')}
              >
                {t(locale, 'btnCopyCleanUrl')}
              </button>
            </div>
          )}
          {primary && (
            <div class="row">
              <button type="button" onClick={() => saveSlot('slotA')}>
                {t(locale, 'btnSaveSlotA')}
              </button>
              <button type="button" onClick={() => saveSlot('slotB')}>
                {t(locale, 'btnSaveSlotB')}
              </button>
            </div>
          )}
        </div>

        <p class="muted">{t(locale, 'communityOptInTitle')}</p>
        <p class="muted">{t(locale, 'communityOptInDesc')}</p>
        <label class="check-row">
          <input
            type="checkbox"
            checked={settings.communityOptIn}
            onChange={(e) =>
              updateSettings({
                communityOptIn: (e.currentTarget as HTMLInputElement).checked,
              })
            }
          />
          <span>{t(locale, 'communityOptInToggle')}</span>
        </label>
        <label class="check-row">
          <input
            type="checkbox"
            disabled={!settings.communityOptIn}
            checked={settings.shareObservations}
            onChange={(e) =>
              updateSettings({
                shareObservations: (e.currentTarget as HTMLInputElement).checked,
              })
            }
          />
          <span>{t(locale, 'communityShareToggle')}</span>
        </label>
        <label class="check-row">
          <input
            type="checkbox"
            checked={settings.shareAdapterHealth}
            onChange={(e) =>
              updateSettings({
                shareAdapterHealth: (e.currentTarget as HTMLInputElement).checked,
              })
            }
          />
          <span>{t(locale, 'healthOptInToggle')}</span>
        </label>
        <p class="muted">{t(locale, 'healthOptInDesc')}</p>
        <p class="muted">
          {confidenceLabel}
          {parity && parity.max_delta_pct > 0 ? ` · Δ ${parity.max_delta_pct}%` : ''}
        </p>
        <p class="muted">{t(locale, 'parityDisclaimer')}</p>
      </section>

      {primary && (
        <section class="card">
          <h2>{t(locale, 'sectionProofCard')}</h2>
          <label class="check-row">
            <input
              type="checkbox"
              checked={redactions.maskSku}
              onChange={(e) =>
                setRedactions({
                  ...redactions,
                  maskSku: (e.currentTarget as HTMLInputElement).checked,
                })
              }
            />
            <span>{t(locale, 'redactSku')}</span>
          </label>
          <label class="check-row">
            <input
              type="checkbox"
              checked={redactions.maskDateAndRoute}
              onChange={(e) =>
                setRedactions({
                  ...redactions,
                  maskDateAndRoute: (e.currentTarget as HTMLInputElement).checked,
                })
              }
            />
            <span>{t(locale, 'redactDateRoute')}</span>
          </label>
          <label class="check-row">
            <input
              type="checkbox"
              checked={redactions.maskStoreName}
              onChange={(e) =>
                setRedactions({
                  ...redactions,
                  maskStoreName: (e.currentTarget as HTMLInputElement).checked,
                })
              }
            />
            <span>{t(locale, 'redactStore')}</span>
          </label>
          <label class="check-row">
            <input
              type="checkbox"
              checked={redactions.maskRegion}
              onChange={(e) =>
                setRedactions({
                  ...redactions,
                  maskRegion: (e.currentTarget as HTMLInputElement).checked,
                })
              }
            />
            <span>{t(locale, 'redactRegion')}</span>
          </label>
          <div class="row">
            <label for="card-theme-select">{t(locale, 'labelCardTheme')}</label>
            <select
              id="card-theme-select"
              class="select"
              value={clampProofCardTheme(cardTheme, supporterActive)}
              onChange={(e) =>
                setCardTheme(
                  clampProofCardTheme(
                    (e.currentTarget as HTMLSelectElement).value as ProofCardTheme,
                    supporterActive,
                  ),
                )
              }
            >
              <option value="standard">{t(locale, 'themeStandard')}</option>
              <option value="dark" disabled={!supporterActive}>
                {t(locale, 'themeDark')}
              </option>
              <option value="compact" disabled={!supporterActive}>
                {t(locale, 'themeCompact')}
              </option>
            </select>
          </div>
          <div class="btn-grid">
            <button
              type="button"
              class="primary"
              onClick={() => void handleExportPng('landscape')}
            >
              {t(locale, 'btnExportPng')}
            </button>
            <button
              type="button"
              onClick={() => void handleExportPng('portrait')}
            >
              {t(locale, 'btnExportPortraitPng')}
            </button>
            <button type="button" onClick={() => void handleCopyMarkdown()}>
              {t(locale, 'btnCopyMarkdown')}
            </button>
          </div>
        </section>
      )}

      <section class="card">
        <details>
          <summary class="summary-toggle">
            {t(locale, 'supporterSectionTitle')}
          </summary>
          <div class="details-body">
            <p class="muted">{t(locale, 'supporterDesc')}</p>
            <p class="muted">
              {t(locale, supporterNoticeKey)}
              {supporterActive && supporterExp ? ` ${supporterExp}` : ''}
            </p>
            <input
              type="text"
              class="text-input"
              value={supporterInput}
              placeholder={t(locale, 'supporterPlaceholder')}
              onInput={(e) =>
                setSupporterInput((e.currentTarget as HTMLInputElement).value)
              }
            />
            <div class="row">
              <button
                type="button"
                onClick={() => void handleVerifySupporter()}
              >
                {t(locale, 'btnVerifySupporter')}
              </button>
              <button type="button" onClick={handleClearSupporter}>
                {t(locale, 'btnClearSupporter')}
              </button>
            </div>
            <h2>{t(locale, 'archiveTitle')}</h2>
            <input
              type="password"
              class="text-input"
              value={archivePassphrase}
              placeholder={t(locale, 'archivePassphrasePlaceholder')}
              onInput={(e) =>
                setArchivePassphrase((e.currentTarget as HTMLInputElement).value)
              }
            />
            <div class="btn-grid">
              <button
                type="button"
                disabled={!supporterActive}
                onClick={() => void handleExportArchive()}
              >
                {t(locale, 'btnExportArchive')} ({proofHistory.length})
              </button>
              <label class={`file-btn${!supporterActive ? ' disabled' : ''}`}>
                <span>{t(locale, 'btnImportArchive')}</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  disabled={!supporterActive}
                  onChange={(e) => {
                    const input = e.currentTarget as HTMLInputElement;
                    void handleImportArchive(input.files?.[0]);
                    input.value = '';
                  }}
                />
              </label>
            </div>
          </div>
        </details>
      </section>

      <footer class="footer">{t(locale, 'footerPrivacyNote')}</footer>
    </main>
  );
}
