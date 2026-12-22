import { useMemo, useState } from 'preact/hooks';
import {
  buildProofCardData,
  formatMoneyMinor,
  formatPctFromBps,
  formatSignedMoneyMinor,
  renderProofCardMarkdown,
  renderProofCardPng,
  type LocaleCode,
  type ProofCardRedactions,
} from '@price-truth-checker/shared';
import { ct, detectCompanionLocale } from './i18n.js';
import {
  buildCompanionProofCardInput,
  parseMobileQuote,
  parseShareTargetSearch,
} from './parser.js';

const CAINIAO_SAMPLE =
  '菜鸟寄件 首重基础运费 ¥12.00 包装费 ¥5.00 保价费 ¥3.00 续重费 ¥4.00 实付 ¥24.00 下载App新客立减';
const CTRIP_A_SAMPLE =
  '携程机票 CA1234 SHA→PEK 2026-12-24 票价 ¥720.00 机建燃油 ¥100.00 航空意外险 ¥40.00 实付 ¥860.00';
const CTRIP_B_SAMPLE =
  '航旅纵横 官方直连 CA1234 SHA→PEK 2026-12-24 票价 ¥500.00 机建燃油 ¥100.00 合计 ¥600.00';

export function App() {
  const initialShare = useMemo(
    () =>
      typeof window !== 'undefined'
        ? parseShareTargetSearch(window.location.search)
        : { title: '', text: '', rawUrl: '', cleanUrl: null, combinedText: '' },
    [],
  );

  const [locale, setLocale] = useState<LocaleCode>(() => detectCompanionLocale());
  const [quoteA, setQuoteA] = useState<string>(initialShare.combinedText);
  const [quoteB, setQuoteB] = useState<string>('');
  const [regionBucket, setRegionBucket] = useState<string>('CN-SH');
  const [itemLabel, setItemLabel] = useState<string>(initialShare.title);
  const [notice, setNotice] = useState<string>('');
  const [redactions, setRedactions] = useState<ProofCardRedactions>({
    maskSku: true,
    maskDateAndRoute: false,
    maskStoreName: false,
    maskRegion: false,
  });

  const parsedA = useMemo(() => parseMobileQuote(quoteA), [quoteA]);
  const parsedB = useMemo(
    () => (quoteB.trim() ? parseMobileQuote(quoteB) : null),
    [quoteB],
  );

  const hasBaseline = Boolean(parsedB && parsedB.hasPricing);
  const deltaMinor = parsedA.hasPricing
    ? hasBaseline && parsedB
      ? parsedA.allInMinor - parsedB.allInMinor
      : parsedA.allInMinor - parsedA.baseMinor
    : 0;

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 2500);
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showNotice(ct(locale, 'copiedNotice'));
    } catch {
      showNotice(text.slice(0, 64));
    }
  };

  const buildCard = async () => {
    const input = await buildCompanionProofCardInput({
      locale,
      primary: parsedA,
      baseline: hasBaseline ? parsedB : null,
      itemLabel: itemLabel || `${parsedA.merchant} mobile quote`,
      regionBucket,
      redactions,
    });
    return buildProofCardData(input);
  };

  const handleExportPng = async (layout: 'landscape' | 'portrait') => {
    if (!parsedA.hasPricing) return;
    const card = await buildCard();
    const { bytes } = await renderProofCardPng(card, layout);
    const blob = new Blob(
      [
        bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        ) as ArrayBuffer,
      ],
      { type: 'image/png' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `price-truth-${card.merchant}-${layout}.png`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyMarkdown = async () => {
    if (!parsedA.hasPricing) return;
    const card = await buildCard();
    await copyText(renderProofCardMarkdown(card));
  };

  return (
    <main class="app">
      <header class="header">
        <div>
          <h1>{ct(locale, 'appTitle')}</h1>
          <p>{ct(locale, 'appSubtitle')}</p>
        </div>
        <div class="btn-row">
          <span class="pill ok">{ct(locale, 'offlineBadge')}</span>
          <button
            type="button"
            onClick={() => setLocale((l) => (l === 'en' ? 'zh-CN' : 'en'))}
          >
            {ct(locale, 'langSwitch')}
          </button>
        </div>
      </header>

      {notice && <div class="notice">{notice}</div>}

      <section class="card">
        <h2>{ct(locale, 'sectionShareInput')}</h2>
        <div class="btn-row">
          <button
            type="button"
            onClick={() => {
              setQuoteA(CAINIAO_SAMPLE);
              setQuoteB('');
              setItemLabel('菜鸟寄件包裹');
            }}
          >
            {ct(locale, 'btnLoadCainiaoSample')}
          </button>
          <button
            type="button"
            onClick={() => {
              setQuoteA(CTRIP_A_SAMPLE);
              setQuoteB(CTRIP_B_SAMPLE);
              setItemLabel('CA1234 SHA→PEK');
            }}
          >
            {ct(locale, 'btnLoadCtripSample')}
          </button>
          <button
            type="button"
            onClick={() => {
              setQuoteA('');
              setQuoteB('');
              setItemLabel('');
            }}
          >
            {ct(locale, 'btnClear')}
          </button>
        </div>

        <label class="field">
          <span>{ct(locale, 'labelQuoteA')}</span>
          <textarea
            value={quoteA}
            placeholder={ct(locale, 'placeholderQuoteA')}
            onInput={(e) => setQuoteA((e.currentTarget as HTMLTextAreaElement).value)}
          />
        </label>

        <label class="field">
          <span>{ct(locale, 'labelQuoteB')}</span>
          <textarea
            value={quoteB}
            placeholder={ct(locale, 'placeholderQuoteB')}
            onInput={(e) => setQuoteB((e.currentTarget as HTMLTextAreaElement).value)}
          />
        </label>

        <div class="row">
          <label class="field" style={{ flex: 1 }}>
            <span>{ct(locale, 'labelItemTitle')}</span>
            <input
              type="text"
              value={itemLabel}
              onInput={(e) =>
                setItemLabel((e.currentTarget as HTMLInputElement).value)
              }
            />
          </label>
          <label class="field" style={{ width: '160px' }}>
            <span>{ct(locale, 'labelRegion')}</span>
            <input
              type="text"
              value={regionBucket}
              onInput={(e) =>
                setRegionBucket((e.currentTarget as HTMLInputElement).value)
              }
            />
          </label>
        </div>
      </section>

      <section class="card">
        <h2>{ct(locale, 'sectionParsed')}</h2>
        {!parsedA.hasPricing ? (
          <p class="muted">{ct(locale, 'noPriceDetected')}</p>
        ) : (
          <>
            <div class="row">
              <span>{ct(locale, 'labelDetectedMerchant')}</span>
              <span class="pill ok">{parsedA.merchant}</span>
            </div>

            {parsedA.promoCues.length > 0 && (
              <div class="notice">
                <span class="pill amber">{ct(locale, 'badgeBaitPromo')}</span>
                {parsedA.promoCues.map((cue, i) => (
                  <p class="muted" key={`cue-${i}`}>
                    {cue}
                  </p>
                ))}
              </div>
            )}

            {parsedA.cleanUrls.length > 0 && (
              <div class="row">
                <span class="muted">
                  {ct(locale, 'labelCleanUrl')}: {parsedA.cleanUrls[0]}
                </span>
                <button
                  type="button"
                  onClick={() => void copyText(parsedA.cleanUrls[0] ?? '')}
                >
                  {ct(locale, 'btnCopyUrl')}
                </button>
              </div>
            )}

            <div class="row">
              <span>{ct(locale, 'labelBasePrice')}</span>
              <span>{formatMoneyMinor(parsedA.baseMinor, parsedA.currency)}</span>
            </div>
            <div class="row muted">
              <span>{ct(locale, 'labelSurcharges')}</span>
              <span>
                {formatSignedMoneyMinor(parsedA.mandatoryFeesMinor, parsedA.currency)}
              </span>
            </div>
            <div class="row muted">
              <span>{ct(locale, 'labelTax')}</span>
              <span>
                {formatSignedMoneyMinor(parsedA.taxMinor, parsedA.currency)}
              </span>
            </div>
            {parsedA.discountMinor > 0 && (
              <div class="row muted">
                <span>{ct(locale, 'labelDiscount')}</span>
                <span>
                  -{formatMoneyMinor(parsedA.discountMinor, parsedA.currency)}
                </span>
              </div>
            )}
            <div class="row total">
              <span>{ct(locale, 'labelTotal')}</span>
              <span>{formatMoneyMinor(parsedA.allInMinor, parsedA.currency)}</span>
            </div>
            <div class="row">
              <span>{ct(locale, 'labelFeePct')}</span>
              <span>{formatPctFromBps(parsedA.feeRatioBps)}</span>
            </div>
            {hasBaseline && parsedB && (
              <div class="row">
                <span>{ct(locale, 'labelDeltaVsBaseline')}</span>
                <span class={deltaMinor > 0 ? 'delta-positive' : 'delta-ok'}>
                  {formatSignedMoneyMinor(deltaMinor, parsedA.currency)}
                </span>
              </div>
            )}
            {(parsedA.optionalTipMinor > 0 || parsedA.optionalAddonMinor > 0) && (
              <p class="muted">
                {ct(locale, 'labelOptionalExcluded')}:{' '}
                {formatMoneyMinor(
                  parsedA.optionalTipMinor + parsedA.optionalAddonMinor,
                  parsedA.currency,
                )}
              </p>
            )}

            {parsedA.lines.length > 0 && (
              <div>
                <h2>{ct(locale, 'sectionFeeLines')}</h2>
                {parsedA.lines.map((line, idx) => (
                  <div class="row muted" key={`ln-${idx}`}>
                    <span>{line.label}</span>
                    <span>
                      {formatSignedMoneyMinor(line.amountMinor, parsedA.currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {parsedA.hasPricing && (
        <section class="card">
          <h2>{ct(locale, 'sectionProofCard')}</h2>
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
            <span>{ct(locale, 'redactSku')}</span>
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
            <span>{ct(locale, 'redactDateRoute')}</span>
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
            <span>{ct(locale, 'redactStore')}</span>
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
            <span>{ct(locale, 'redactRegion')}</span>
          </label>
          <div class="btn-row">
            <button
              type="button"
              class="primary"
              onClick={() => void handleExportPng('landscape')}
            >
              {ct(locale, 'btnExportPng')}
            </button>
            <button
              type="button"
              onClick={() => void handleExportPng('portrait')}
            >
              {ct(locale, 'btnExportPortraitPng')}
            </button>
            <button type="button" onClick={() => void handleCopyMarkdown()}>
              {ct(locale, 'btnCopyMarkdown')}
            </button>
          </div>
        </section>
      )}

      <footer class="footer">{ct(locale, 'footerNote')}</footer>
    </main>
  );
}
