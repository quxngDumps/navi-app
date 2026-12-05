// Translator over the real string tables for tests (no i18next instance needed).
import { STRINGS } from '@/i18n/strings';
import type { T } from '@/lib/format';

export const tFor =
  (lang: 'vi' | 'en'): T =>
  (key, vars) =>
    String(STRINGS[lang][key] ?? key).replace(/\{(\w+)\}/g, (m, k: string) => (vars && k in vars ? String(vars[k]) : m));
