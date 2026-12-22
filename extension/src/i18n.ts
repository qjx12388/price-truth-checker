import enMessages from '../public/_locales/en/messages.json';
import zhMessages from '../public/_locales/zh_CN/messages.json';
import type { LocaleCode } from '@price-truth-checker/shared';

type MessageCatalog = Record<string, { message: string; description?: string }>;

const CATALOGS: Record<LocaleCode, MessageCatalog> = {
  en: enMessages as MessageCatalog,
  'zh-CN': zhMessages as MessageCatalog,
};

export function detectDefaultLocale(lang?: string): LocaleCode {
  const candidate =
    lang ?? (typeof navigator !== 'undefined' ? navigator.language : 'en');
  return candidate.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
}

export function t(
  locale: LocaleCode,
  key: string,
  substitutions?: Record<string, string | number>,
): string {
  const entry = CATALOGS[locale][key] ?? CATALOGS.en[key];
  let message = entry?.message ?? key;
  if (substitutions) {
    for (const [k, v] of Object.entries(substitutions)) {
      message = message.replaceAll(`{${k}}`, String(v));
    }
  }
  return message;
}
