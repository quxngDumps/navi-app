// i18next setup. Language: the in-app choice if there is one, otherwise English when the phone is set to English,
// otherwise Vietnamese (APP_BRIEF.md §2). Works outside React too (background alert check).
import { getLocales } from 'expo-localization';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import { isSafetyVariant, isSmartVariant } from '@/config/variant';
import { PREF, prefsStore } from '@/storage/kv';

import { EN_ONE, SAFETY_EN_ONE, withCount } from './plurals';
import { SAFETY_STRINGS_EN, SAFETY_STRINGS_VI } from './safetyStrings';
import { SMART_STRINGS_EN, SMART_STRINGS_VI } from './smartStrings';
import { STRINGS, type Lang, type StringKey } from './strings';

export function deviceLang(): Lang {
  const code = getLocales()[0]?.languageCode?.toLowerCase() ?? '';
  return code === 'en' ? 'en' : 'vi';
}

export function initialLang(): Lang {
  const saved = prefsStore().getString(PREF.lang);
  if (saved === 'en' || saved === 'vi') return saved;
  return isSafetyVariant() ? 'vi' : deviceLang();
}

export function getActiveStrings(lang: Lang) {
  // English adds singular forms; Vietnamese has none.
  const base = lang === 'en' ? { ...STRINGS.en, ...EN_ONE, ...SMART_STRINGS_EN } : { ...STRINGS[lang], ...SMART_STRINGS_VI };
  if (isSafetyVariant()) {
    return lang === 'en' ? { ...base, ...SAFETY_STRINGS_EN, ...SAFETY_EN_ONE } : { ...base, ...SAFETY_STRINGS_VI };
  }
  return base;
}

export function applyVariantStrings() {
  const viRes = getActiveStrings('vi');
  const enRes = getActiveStrings('en');
  i18next.removeResourceBundle('vi', 'translation');
  i18next.removeResourceBundle('en', 'translation');
  i18next.addResourceBundle('vi', 'translation', viRes, false, true);
  i18next.addResourceBundle('en', 'translation', enRes, false, true);
}

let initialized = false;

export function initI18n(lang: Lang = initialLang()) {
  if (initialized) {
    applyVariantStrings();
    return i18next;
  }
  initialized = true;
  // A translate call that passes a number as `n` also gets it as `count`, which selects the `_one` key for 1 in English.
  // react-i18next's `t` goes through `i18next.t`, so patching it once covers components and background code alike.
  const baseT = i18next.t.bind(i18next) as unknown as (key: unknown, ...rest: unknown[]) => unknown;
  i18next.t = ((key: unknown, options?: unknown, ...rest: unknown[]) => baseT(key, withCount(options), ...rest)) as unknown as typeof i18next.t;
  void i18next.use(initReactI18next).init({
    resources: {
      vi: { translation: getActiveStrings('vi') },
      en: { translation: getActiveStrings('en') },
    },
    lng: lang,
    fallbackLng: 'en',
    // The web strings use {name}; keep them as they are.
    interpolation: { escapeValue: false, prefix: '{', suffix: '}' },
    returnNull: false,
    initAsync: false,
  });
  return i18next;
}

export function setLang(lang: Lang) {
  prefsStore().set(PREF.lang, lang);
  void i18next.changeLanguage(lang);
}

export const currentLang = (): Lang => (i18next.language === 'en' ? 'en' : 'vi');

/** Typed translate for code outside components. */
export const tr = (key: StringKey, vars?: Record<string, string | number>) => i18next.t(key, vars);

export type { Lang, StringKey };
