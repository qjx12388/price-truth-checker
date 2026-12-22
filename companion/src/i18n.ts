import type { LocaleCode } from '@price-truth-checker/shared';

export const EN_CATALOG = {
  appTitle: 'Price Truth Companion',
  appSubtitle: '100% offline mobile-quote & surcharge checker',
  langSwitch: '中文',
  offlineBadge: 'Offline · Zero Backend',
  sectionShareInput: '1. Paste Mobile Quote or Shared URL',
  labelQuoteA: 'Current / Mobile Quote (or Cainiao receipt)',
  placeholderQuoteA:
    'Example: 菜鸟寄件 基础运费 ¥12.00 包装费 ¥5.00 保价费 ¥3.00 实付 ¥20.00',
  labelQuoteB: 'Optional Guest / Direct Baseline Quote',
  placeholderQuoteB: 'Example: Umetrip CA1234 SHA→PEK Base ¥500 Tax ¥100 Total ¥600',
  labelRegion: 'Region Bucket (coarse, e.g. CN-SH, US-CA-SFO)',
  labelItemTitle: 'Item / Route Label (editable before export)',
  btnLoadCainiaoSample: 'Load Cainiao Sample',
  btnLoadCtripSample: 'Load Ctrip/Umetrip Sample',
  btnClear: 'Clear',
  sectionParsed: '2. Extracted Breakdown & Clean URL',
  labelDetectedMerchant: 'Detected Surface',
  labelCleanUrl: 'Cleaned URL (tracking stripped)',
  btnCopyUrl: 'Copy Clean URL',
  labelBasePrice: 'Base Price / Freight',
  labelSurcharges: 'Surcharges / Mandatory Fees',
  labelTax: 'Taxes',
  labelDiscount: 'Discounts',
  labelOptionalExcluded: 'Optional Tip / Add-on (excluded from fee %)',
  labelTotal: 'Reconciled All-In Total',
  labelDeltaVsBaseline: 'Delta vs. Baseline',
  labelFeePct: 'Surcharge / Fee Ratio',
  badgeBaitPromo: 'Promo Condition / App-Download Cue',
  sectionFeeLines: 'Itemized Fees & Surcharges',
  sectionProofCard: '3. Export Redacted Proof Card',
  redactSku: 'Mask SKU / ID',
  redactDateRoute: 'Mask dates & route',
  redactStore: 'Mask store / title',
  redactRegion: 'Mask region bucket',
  btnExportPng: 'Export PNG (1200×675)',
  btnExportPortraitPng: 'Export Tall PNG (1080×1350)',
  btnCopyMarkdown: 'Copy Markdown / 12315 Template',
  copiedNotice: 'Copied to clipboard',
  noPriceDetected: 'Paste a quote containing currency amounts (e.g. ¥12.00 or $25.00) to inspect.',
  footerNote: '100% local parsing · Zero backend · Zero tracking · Zero affiliate links',
} as const;

export type CompanionMessageKey = keyof typeof EN_CATALOG;

export const ZH_CATALOG: Record<CompanionMessageKey, string> = {
  appTitle: '价格真相随身核查',
  appSubtitle: '100% 离线移动端报价与附加费拆解工具',
  langSwitch: 'EN',
  offlineBadge: '纯离线 · 零后端',
  sectionShareInput: '1. 粘贴手机端报价文本或分享链接',
  labelQuoteA: '当前 / 手机端报价（如菜鸟寄件账单）',
  placeholderQuoteA:
    '示例：菜鸟寄件 基础运费 ¥12.00 包装费 ¥5.00 保价费 ¥3.00 实付 ¥20.00',
  labelQuoteB: '可选：访客 / 官方直连基线报价',
  placeholderQuoteB: '示例：航旅纵横 CA1234 SHA→PEK 票价 ¥500 机建燃油 ¥100 合计 ¥600',
  labelRegion: '区域桶（粗粒度，如 CN-SH、US-CA-SFO）',
  labelItemTitle: '商品 / 航线标签（导出前可编辑）',
  btnLoadCainiaoSample: '载入菜鸟寄件示例',
  btnLoadCtripSample: '载入携程/航旅示例',
  btnClear: '清空',
  sectionParsed: '2. 解析明细与纯净链接',
  labelDetectedMerchant: '识别平台',
  labelCleanUrl: '纯净链接（已去除追踪参数）',
  btnCopyUrl: '复制纯净链接',
  labelBasePrice: '基础价 / 首重运费',
  labelSurcharges: '附加费 / 必选费用',
  labelTax: '税费',
  labelDiscount: '优惠减免',
  labelOptionalExcluded: '可选小费 / 附加包（未计入附加费占比）',
  labelTotal: '核验后总计',
  labelDeltaVsBaseline: '较基线差额',
  labelFeePct: '附加费占比',
  badgeBaitPromo: '检测到拉新 / 条件促销提示',
  sectionFeeLines: '费用与附加费明细',
  sectionProofCard: '3. 导出脱敏核查凭证卡',
  redactSku: '脱敏 SKU / 编号',
  redactDateRoute: '脱敏日期与航线',
  redactStore: '脱敏商户 / 标题',
  redactRegion: '脱敏区域桶',
  btnExportPng: '导出横版 PNG (1200×675)',
  btnExportPortraitPng: '导出竖版 PNG (1080×1350)',
  btnCopyMarkdown: '复制 Markdown / 12315 模板',
  copiedNotice: '已复制到剪贴板',
  noPriceDetected: '请粘贴包含金额的报价文本（例如 ¥12.00 或 $25.00）开始解析。',
  footerNote: '100% 本地解析 · 零后端 · 零追踪 · 零返佣链接',
};

export function detectCompanionLocale(lang?: string): LocaleCode {
  const candidate =
    lang ?? (typeof navigator !== 'undefined' ? navigator.language : 'en');
  return candidate.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
}

export function ct(locale: LocaleCode, key: CompanionMessageKey): string {
  return locale === 'zh-CN' ? ZH_CATALOG[key] : EN_CATALOG[key];
}
