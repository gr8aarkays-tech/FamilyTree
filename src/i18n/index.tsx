import { createContext, useContext, useState, useEffect, useCallback, useMemo, type ReactNode } from 'react';
import {
  type LanguageCode,
  type LanguageMeta,
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LANGUAGES,
  LANGUAGE_MAP,
  isValidLanguageCode,
} from './config';

import en from './locales/en.json';
import te from './locales/te.json';
import hi from './locales/hi.json';
import kn from './locales/kn.json';

const dictionaries: Record<LanguageCode, Record<string, unknown>> = {
  en: en as Record<string, unknown>,
  te: te as Record<string, unknown>,
  hi: hi as Record<string, unknown>,
  kn: kn as Record<string, unknown>,
};

let _currentLanguage: LanguageCode = DEFAULT_LANGUAGE;

export function getGlobalLanguage(): LanguageCode {
  return _currentLanguage;
}

export function setGlobalLanguage(lang: LanguageCode): void {
  _currentLanguage = lang;
  saveLanguage(lang);
}

export function getSavedLanguage(): LanguageCode {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved && isValidLanguageCode(saved)) {
      return saved;
    }
  } catch {
    // Ignore localStorage access errors
  }
  return DEFAULT_LANGUAGE;
}

export function saveLanguage(lang: LanguageCode): void {
  _currentLanguage = lang;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
      document.documentElement.lang = lang;
      document.documentElement.dir = LANGUAGE_MAP[lang]?.dir || 'ltr';
    } catch {
      // Ignore
    }
  }
}

/**
 * Resolve a dot-notated key from a dictionary object.
 */
function resolveKey(dict: Record<string, unknown>, key: string): string | undefined {
  const parts = key.split('.');
  let current: unknown = dict;
  for (const part of parts) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'string' ? current : undefined;
}

/**
 * Interpolate {{var}} or {var} in a translated template.
 */
function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{\{\s*(\w+)\s*\}\}|\{\s*(\w+)\s*\}/g, (match, p1, p2) => {
    const varName = p1 || p2;
    if (varName in params) {
      return String(params[varName]);
    }
    return match;
  });
}

/**
 * Pure translation lookup with fallback to English.
 */
export function translate(
  lang: LanguageCode,
  key: string,
  params?: Record<string, string | number>
): string {
  const dict = dictionaries[lang] || dictionaries[DEFAULT_LANGUAGE];
  let text = resolveKey(dict, key);

  // Fallback to English if missing in target language
  if (text === undefined && lang !== DEFAULT_LANGUAGE) {
    text = resolveKey(dictionaries[DEFAULT_LANGUAGE], key);
  }

  // Graceful fallback if completely missing
  if (text === undefined) {
    const fallback = key.split('.').pop() || key;
    return interpolate(fallback, params);
  }

  return interpolate(text, params);
}

/**
 * Standalone `t` function that uses the globally active language (or explicitly passed language).
 */
export function t(
  key: string,
  params?: Record<string, string | number>,
  lang: LanguageCode = _currentLanguage
): string {
  return translate(lang, key, params);
}

/**
 * Locale-aware date formatter.
 * Accepts (date, options, lang) or (date, lang, options).
 */
export function formatDate(
  isoDate: string | Date | undefined,
  optionsOrLang?: Intl.DateTimeFormatOptions | LanguageCode,
  maybeLangOrOptions?: LanguageCode | Intl.DateTimeFormatOptions
): string {
  if (!isoDate) return '—';
  const d = typeof isoDate === 'string' ? new Date(isoDate) : isoDate;
  if (Number.isNaN(d.getTime())) return typeof isoDate === 'string' ? isoDate : '—';

  let lang: LanguageCode = _currentLanguage;
  let options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  };

  if (typeof optionsOrLang === 'string') {
    lang = optionsOrLang;
    if (maybeLangOrOptions && typeof maybeLangOrOptions === 'object') {
      options = maybeLangOrOptions;
    }
  } else if (optionsOrLang && typeof optionsOrLang === 'object') {
    options = optionsOrLang;
    if (typeof maybeLangOrOptions === 'string') {
      lang = maybeLangOrOptions;
    }
  }

  try {
    return new Intl.DateTimeFormat(lang, options).format(d);
  } catch {
    return d.toLocaleDateString();
  }
}

/**
 * Locale-aware date and time formatter.
 * Accepts (date, options, lang) or (date, lang, options).
 */
export function formatDateTime(
  isoDate: string | Date | undefined,
  optionsOrLang?: Intl.DateTimeFormatOptions | LanguageCode,
  maybeLangOrOptions?: LanguageCode | Intl.DateTimeFormatOptions
): string {
  if (!isoDate) return '—';
  const d = typeof isoDate === 'string' ? new Date(isoDate) : isoDate;
  if (Number.isNaN(d.getTime())) return typeof isoDate === 'string' ? isoDate : '—';

  let lang: LanguageCode = _currentLanguage;
  let options: Intl.DateTimeFormatOptions = {
    dateStyle: 'medium',
    timeStyle: 'short',
  };

  if (typeof optionsOrLang === 'string') {
    lang = optionsOrLang;
    if (maybeLangOrOptions && typeof maybeLangOrOptions === 'object') {
      options = maybeLangOrOptions;
    }
  } else if (optionsOrLang && typeof optionsOrLang === 'object') {
    options = optionsOrLang;
    if (typeof maybeLangOrOptions === 'string') {
      lang = maybeLangOrOptions;
    }
  }

  try {
    return new Intl.DateTimeFormat(lang, options).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export interface I18nContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  formatDate: (date: string | Date | undefined, options?: Intl.DateTimeFormatOptions) => string;
  formatDateTime: (date: string | Date | undefined, options?: Intl.DateTimeFormatOptions) => string;
  supportedLanguages: LanguageMeta[];
  currentLanguageMeta: LanguageMeta;
  dir: 'ltr' | 'rtl';
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(getSavedLanguage);

  useEffect(() => {
    _currentLanguage = language;
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
      document.documentElement.dir = LANGUAGE_MAP[language]?.dir || 'ltr';
    }
  }, [language]);

  const setLanguage = useCallback((lang: LanguageCode) => {
    if (!isValidLanguageCode(lang)) return;
    setLanguageState(lang);
    saveLanguage(lang);
  }, []);

  const tBound = useCallback((key: string, params?: Record<string, string | number>) => {
    return translate(language, key, params);
  }, [language]);

  const formatDateBound = useCallback((date: string | Date | undefined, options?: Intl.DateTimeFormatOptions) => {
    return formatDate(date, options, language);
  }, [language]);

  const formatDateTimeBound = useCallback((date: string | Date | undefined, options?: Intl.DateTimeFormatOptions) => {
    return formatDateTime(date, options, language);
  }, [language]);

  const currentLanguageMeta = useMemo(() => LANGUAGE_MAP[language] || LANGUAGE_MAP[DEFAULT_LANGUAGE], [language]);

  const value = useMemo<I18nContextValue>(() => ({
    language,
    setLanguage,
    t: tBound,
    formatDate: formatDateBound,
    formatDateTime: formatDateTimeBound,
    supportedLanguages: SUPPORTED_LANGUAGES,
    currentLanguageMeta,
    dir: currentLanguageMeta.dir,
  }), [language, setLanguage, tBound, formatDateBound, formatDateTimeBound, currentLanguageMeta]);

  return (
    <I18nContext.Provider value={value}>
      {children}
    </I18nContext.Provider>
  );
}

export function useTranslation() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useTranslation must be used within an I18nProvider');
  }
  return ctx;
}

export * from './config';
