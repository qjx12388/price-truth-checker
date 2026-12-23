(() => {
  const isLocalHost =
    location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const API_BASE = isLocalHost ? '' : 'https://api.price-truth-checker.app';
  const MIN_K = 30;
  const FETCH_TIMEOUT_MS = 4000;

  async function fetchWithTimeout(url, opts = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      return await fetch(url, { ...opts, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }
  const CSV_HEADER =
    'week_label,generated_at,merchant,currency,sample_tier,median_markup_pct,median_mandatory_fee_pct,member_vs_guest_gap_rate_pct,promo_conditional_rate_pct';

  const COPY = {
    en: {
      title: 'Public Price-Penalty Index',
      subtitle: 'Rolling 24-hour opt-in aggregate · k ≥ 30 · Zero PII · Zero trackers',
      csvBtn: 'Download Weekly CSV',
      langBtn: '中文',
      framingLabel: 'Observed price difference — verify dates, coupons, and terms',
      framingMeta:
        'Buckets with fewer than 30 active observations are omitted completely. Sample counts are bucketed into tiers (30-99, 100-499, 500+) to resist differencing attacks.',
      lblFloor: 'Privacy Floor',
      lblWindow: 'Window',
      valWindow: '24h rolling',
      lblPublished: 'Published Buckets',
      lblUpdated: 'Generated At (UTC)',
      thMerchant: 'Merchant',
      thCurrency: 'Currency',
      thTier: 'Sample Tier',
      thMarkup: 'Median Markup %',
      thFee: 'Mandatory Fee %',
      thGap: 'Member vs Guest Gap %',
      thPromo: 'Promo-Conditional %',
      loading: 'Loading k ≥ 30 index…',
      empty: 'No merchant/currency bucket currently meets k ≥ 30.',
      offline: 'Index API unreachable right now. Showing zero fabricated figures.',
      methTitle: 'Methodology & Limitations',
      methItems: [
        'Backed exclusively by opt-in, PII-free observations via GET /v1/index/summary (24h TTL, 300s timestamp rounding, hourly purge).',
        'Strict k-anonymity floor (k ≥ 30): any merchant/currency bucket below 30 observations is withheld completely without displaying small counts.',
        'Anti-differencing export: weekly CSV snapshots publish percentages rounded to 0.1% and bucketed sample tiers (30-99, 100-499, 500+) with zero raw rows or parity keys.',
        'Observations are self-captured by participating users and do not constitute legal advice or definitive proof of individualized pricing.',
      ],
      footer:
        'Zero third-party CDNs · Zero external fonts · Zero affiliate links · Zero ads · Neutral statistical reporting',
    },
    'zh-CN': {
      title: '公开价格差异指数',
      subtitle: '过去 24 小时匿名自愿汇总 · k ≥ 30 · 零个人隐私 · 零追踪脚本',
      csvBtn: '下载每周匿名 CSV',
      langBtn: 'EN',
      framingLabel: '观察到的价格差异 — 申诉前请核对日期、优惠券与条款',
      framingMeta:
        '样本量不足 30 条的商户/币种分桶会被完全隐藏。样本规模仅以分档区间（30-99、100-499、500+）展示，以防止差分推断攻击。',
      lblFloor: '隐私下限',
      lblWindow: '统计窗口',
      valWindow: '24 小时滚动',
      lblPublished: '已公开分桶',
      lblUpdated: '生成时间 (UTC)',
      thMerchant: '平台 / 商户',
      thCurrency: '币种',
      thTier: '样本分档',
      thMarkup: '中位加价率 %',
      thFee: '必选费用率 %',
      thGap: '会员/访客价差率 %',
      thPromo: '条件促销占比 %',
      loading: '正在加载 k ≥ 30 公开指数…',
      empty: '当前暂无满足 k ≥ 30 门槛的商户/币种分桶。',
      offline: '暂时无法连接指数 API，绝不展示任何模拟数据。',
      methTitle: '方法论与局限说明',
      methItems: [
        '数据严格来源于用户主动开启的匿名观测（GET /v1/index/summary，24 小时 TTL、300 秒时间戳取整、每小时自动清理）。',
        '严格执行 k ≥ 30 匿名门槛：不足 30 条记录的商户/币种分桶完全不展示，绝不泄露小样本数值。',
        '防差分攻击导出：每周 CSV 快照仅包含四舍五入至 0.1% 的百分比与样本分档（30-99、100-499、500+），不含原始行或 parity_key。',
        '本页面反映参与用户客户端自采的统计分布，不构成法律意见或对个体差异化定价的定论。',
      ],
      footer: '零第三方 CDN · 零外部字体 · 零返佣链接 · 零广告 · 中立统计披露',
    },
  };

  let locale = (navigator.language || 'en').toLowerCase().startsWith('zh')
    ? 'zh-CN'
    : 'en';
  let loadState = 'loading';
  let generatedAtIso = '';
  let safeRows = [];

  function toSampleTier(n) {
    if (typeof n !== 'number' || !Number.isFinite(n) || n < MIN_K) return null;
    if (n < 100) return '30-99';
    if (n < 500) return '100-499';
    return '500+';
  }

  function roundPct(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return '0.0';
    const r = Math.round(value * 10) / 10;
    return (Object.is(r, -0) ? 0 : r).toFixed(1);
  }

  function formatIsoWeek(iso) {
    const d = new Date(iso);
    const utc = Number.isNaN(d.getTime())
      ? new Date(0)
      : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const day = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil(((utc - yearStart) / 86400000 + 1) / 7);
    return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  function renderTable() {
    const tbody = document.getElementById('index-rows');
    if (!tbody) return;
    tbody.textContent = '';
    const dict = COPY[locale];

    if (loadState === 'loading' || loadState === 'offline' || safeRows.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 7;
      td.textContent =
        loadState === 'loading'
          ? dict.loading
          : loadState === 'offline'
            ? dict.offline
            : dict.empty;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const row of safeRows) {
      const tr = document.createElement('tr');
      const tdMerchant = document.createElement('td');
      tdMerchant.textContent = row.merchant;

      const tdCurrency = document.createElement('td');
      tdCurrency.textContent = row.currency;

      const tdTier = document.createElement('td');
      const pill = document.createElement('span');
      pill.className = 'tier-pill';
      pill.textContent = row.sample_tier;
      tdTier.appendChild(pill);

      const tdMarkup = document.createElement('td');
      tdMarkup.className = 'num';
      tdMarkup.textContent = `${row.median_markup_pct}%`;

      const tdFee = document.createElement('td');
      tdFee.className = 'num';
      tdFee.textContent = `${row.median_mandatory_fee_pct}%`;

      const tdGap = document.createElement('td');
      tdGap.className = 'num';
      tdGap.textContent =
        row.member_vs_guest_gap_rate_pct === null
          ? '—'
          : `${row.member_vs_guest_gap_rate_pct}%`;

      const tdPromo = document.createElement('td');
      tdPromo.className = 'num';
      tdPromo.textContent = `${row.promo_conditional_rate_pct}%`;

      tr.append(tdMerchant, tdCurrency, tdTier, tdMarkup, tdFee, tdGap, tdPromo);
      tbody.appendChild(tr);
    }
  }

  function renderCopy() {
    const dict = COPY[locale];
    document.documentElement.lang = locale;
    setText('title', dict.title);
    setText('subtitle', dict.subtitle);
    setText('csv-btn', dict.csvBtn);
    setText('lang-btn', dict.langBtn);
    setText('framing-label', dict.framingLabel);
    setText('framing-meta', dict.framingMeta);
    setText('lbl-floor', dict.lblFloor);
    setText('lbl-window', dict.lblWindow);
    setText('val-window', dict.valWindow);
    setText('lbl-published', dict.lblPublished);
    setText('lbl-updated', dict.lblUpdated);
    setText('th-merchant', dict.thMerchant);
    setText('th-currency', dict.thCurrency);
    setText('th-tier', dict.thTier);
    setText('th-markup', dict.thMarkup);
    setText('th-fee', dict.thFee);
    setText('th-gap', dict.thGap);
    setText('th-promo', dict.thPromo);
    setText('meth-title', dict.methTitle);
    setText('footer', dict.footer);
    setText('val-published', loadState === 'ready' ? String(safeRows.length) : '—');
    setText('val-updated', generatedAtIso || '—');

    const ul = document.getElementById('meth-list');
    if (ul) {
      ul.textContent = '';
      for (const item of dict.methItems) {
        const li = document.createElement('li');
        li.textContent = item;
        ul.appendChild(li);
      }
    }
    renderTable();
  }

  function buildLocalCsv() {
    const iso = generatedAtIso || new Date().toISOString();
    const week = formatIsoWeek(iso);
    const lines = [CSV_HEADER];
    for (const row of safeRows) {
      lines.push(
        [
          week,
          iso,
          row.merchant,
          row.currency,
          row.sample_tier,
          row.median_markup_pct,
          row.median_mandatory_fee_pct,
          row.member_vs_guest_gap_rate_pct === null
            ? ''
            : row.member_vs_guest_gap_rate_pct,
          row.promo_conditional_rate_pct,
        ].join(','),
      );
    }
    return `${lines.join('\n')}\n`;
  }

  function downloadCsvBlob(csvText) {
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'price-truth-weekly-index.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function handleDownloadCsv() {
    try {
      const res = await fetchWithTimeout(`${API_BASE}/v1/index/summary?format=csv`, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      });
      if (res.ok) {
        downloadCsvBlob(await res.text());
        return;
      }
    } catch {
      // Fall back to sanitized client-side rows already meeting k >= 30
    }
    downloadCsvBlob(buildLocalCsv());
  }

  async function loadIndex() {
    try {
      const res = await fetchWithTimeout(`${API_BASE}/v1/index/summary`, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      });
      if (!res.ok) {
        loadState = 'offline';
        renderCopy();
        return;
      }
      const data = await res.json();
      const rawBrands = Array.isArray(data.brands) ? data.brands : [];
      safeRows = rawBrands
        .map((b) => {
          const tier = toSampleTier(b.sample_count);
          if (!tier) return null;
          return {
            merchant: String(b.merchant || ''),
            currency: String(b.currency || '').toUpperCase(),
            sample_tier: tier,
            median_markup_pct: roundPct(b.median_markup_pct),
            median_mandatory_fee_pct: roundPct(b.median_mandatory_fee_pct),
            member_vs_guest_gap_rate_pct:
              b.member_vs_guest_gap_rate_pct === null ||
              b.member_vs_guest_gap_rate_pct === undefined
                ? null
                : roundPct(b.member_vs_guest_gap_rate_pct),
            promo_conditional_rate_pct: roundPct(b.promo_conditional_rate_pct),
          };
        })
        .filter(Boolean)
        .sort(
          (a, b) =>
            a.merchant.localeCompare(b.merchant) ||
            a.currency.localeCompare(b.currency),
        );
      generatedAtIso =
        typeof data.generated_at === 'number'
          ? new Date(data.generated_at * 1000).toISOString()
          : '';
      loadState = 'ready';
    } catch {
      safeRows = [];
      loadState = 'offline';
    }
    renderCopy();
  }

  document.getElementById('lang-btn')?.addEventListener('click', () => {
    locale = locale === 'en' ? 'zh-CN' : 'en';
    renderCopy();
  });
  document.getElementById('csv-btn')?.addEventListener('click', () => {
    void handleDownloadCsv();
  });

  renderCopy();
  void loadIndex();
})();
