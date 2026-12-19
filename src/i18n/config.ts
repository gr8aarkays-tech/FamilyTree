export type LanguageCode = 'en' | 'te' | 'hi' | 'kn';

export interface LanguageMeta {
  code: LanguageCode;
  name: string;        // English name e.g. "Telugu"
  nativeName: string;  // Native name e.g. "తెలుగు"
  dir: 'ltr' | 'rtl';
}

export const DEFAULT_LANGUAGE: LanguageCode = 'en';
export const LANGUAGE_STORAGE_KEY = 'familytree_language';

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', dir: 'ltr' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', dir: 'ltr' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', dir: 'ltr' },
];

export const LANGUAGE_MAP: Record<LanguageCode, LanguageMeta> = {
  en: SUPPORTED_LANGUAGES[0],
  te: SUPPORTED_LANGUAGES[1],
  hi: SUPPORTED_LANGUAGES[2],
  kn: SUPPORTED_LANGUAGES[3],
};

export function isValidLanguageCode(code: unknown): code is LanguageCode {
  return typeof code === 'string' && code in LANGUAGE_MAP;
}
