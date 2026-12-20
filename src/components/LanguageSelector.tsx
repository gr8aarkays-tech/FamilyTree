import { useTranslation, type LanguageCode } from '../i18n';

interface LanguageSelectorProps {
  variant?: 'select' | 'buttons' | 'compact';
  className?: string;
}

export function LanguageSelector({ variant = 'select', className = '' }: LanguageSelectorProps) {
  const { language, setLanguage, supportedLanguages } = useTranslation();

  if (variant === 'buttons') {
    return (
      <div className={`grid grid-cols-2 gap-2 ${className}`}>
        {supportedLanguages.map(lang => (
          <button
            key={lang.code}
            type="button"
            onClick={() => setLanguage(lang.code)}
            className={`py-3 px-4 rounded-xl text-sm font-medium border-2 transition-all flex items-center justify-between ${
              language === lang.code
                ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400 font-semibold shadow-sm'
                : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
          >
            <span className="text-base">{lang.nativeName}</span>
            <span className="text-xs text-gray-400 dark:text-gray-500">{lang.name}</span>
          </button>
        ))}
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div className={`relative inline-flex items-center ${className}`}>
        <select
          value={language}
          onChange={e => setLanguage(e.target.value as LanguageCode)}
          className="text-xs rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-1 pr-6 cursor-pointer font-medium focus:outline-none focus:ring-1 focus:ring-brand-500"
          aria-label="Language selection"
        >
          {supportedLanguages.map(lang => (
            <option key={lang.code} value={lang.code}>
              {lang.nativeName}
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute right-1.5 text-[10px] text-gray-400">🌐</span>
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <span className="text-base" aria-hidden="true">🌐</span>
      <select
        value={language}
        onChange={e => setLanguage(e.target.value as LanguageCode)}
        className="text-sm rounded-xl border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-800 dark:text-white px-3 py-2 cursor-pointer font-medium focus:outline-none focus:ring-2 focus:ring-brand-500"
        aria-label="Select application language"
      >
        {supportedLanguages.map(lang => (
          <option key={lang.code} value={lang.code}>
            {lang.nativeName} ({lang.name})
          </option>
        ))}
      </select>
    </div>
  );
}
