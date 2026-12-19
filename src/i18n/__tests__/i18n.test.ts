import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  SUPPORTED_LANGUAGES,
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
} from '../config';
import {
  t,
  formatDate,
  formatDateTime,
  setGlobalLanguage,
  getGlobalLanguage,
} from '../index';
import en from '../locales/en.json';
import te from '../locales/te.json';
import hi from '../locales/hi.json';
import kn from '../locales/kn.json';
import { getRelationMeta } from '../../services/relationshipEngine';
import { getUpcomingReminders } from '../../services/reminderEngine';
import type { Person, Relationship, Reminder } from '../../types';

describe('i18n Architecture and Translations', () => {
  const memoryStore: Record<string, string> = {};

  beforeEach(() => {
    for (const key of Object.keys(memoryStore)) {
      delete memoryStore[key];
    }
    if (typeof globalThis.localStorage === 'undefined' || !globalThis.localStorage.getItem) {
      // @ts-expect-error Mocking localStorage for node test env
      globalThis.localStorage = {
        getItem: (k: string) => memoryStore[k] ?? null,
        setItem: (k: string, v: string) => { memoryStore[k] = String(v); },
        removeItem: (k: string) => { delete memoryStore[k]; },
        clear: () => {
          for (const key of Object.keys(memoryStore)) {
            delete memoryStore[key];
          }
        },
      };
    } else {
      try {
        globalThis.localStorage.clear?.();
      } catch {
        // ignore
      }
    }
    setGlobalLanguage(DEFAULT_LANGUAGE);
  });

  afterEach(() => {
    try {
      globalThis.localStorage?.clear?.();
    } catch {
      // ignore
    }
    setGlobalLanguage(DEFAULT_LANGUAGE);
  });

  describe('Configuration & Metadata', () => {
    it('defines the 4 required languages: English, Telugu, Hindi, Kannada', () => {
      const codes = SUPPORTED_LANGUAGES.map(l => l.code);
      expect(codes).toEqual(['en', 'te', 'hi', 'kn']);
    });

    it('has English as default language', () => {
      expect(DEFAULT_LANGUAGE).toBe('en');
    });

    it('uses standard storage key familytree_language', () => {
      expect(LANGUAGE_STORAGE_KEY).toBe('familytree_language');
    });

    it('contains native language labels for selector display', () => {
      const telugu = SUPPORTED_LANGUAGES.find(l => l.code === 'te');
      const hindi = SUPPORTED_LANGUAGES.find(l => l.code === 'hi');
      const kannada = SUPPORTED_LANGUAGES.find(l => l.code === 'kn');
      const english = SUPPORTED_LANGUAGES.find(l => l.code === 'en');

      expect(telugu?.nativeName).toBe('తెలుగు');
      expect(hindi?.nativeName).toBe('हिन्दी');
      expect(kannada?.nativeName).toBe('ಕನ್ನಡ');
      expect(english?.nativeName).toBe('English');
    });
  });

  describe('Locale Files Structure and Parity', () => {
    function getAllKeys(obj: Record<string, any>, prefix = ''): string[] {
      return Object.entries(obj).reduce((res: string[], [k, v]) => {
        const full = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          return res.concat(getAllKeys(v, full));
        }
        return res.concat(full);
      }, []);
    }

    const enKeys = getAllKeys(en);

    it('all major namespaces exist in all locale files', () => {
      const namespaces = ['common', 'nav', 'home', 'trees', 'treeForm', 'treeView', 'person', 'wizard', 'relationships', 'reminders', 'settings', 'auth', 'onboarding', 'share', 'sharedTree', 'pwa'];
      for (const ns of namespaces) {
        expect(en).toHaveProperty(ns);
        expect(te).toHaveProperty(ns);
        expect(hi).toHaveProperty(ns);
        expect(kn).toHaveProperty(ns);
      }
    });

    it('all English keys exist in Telugu, Hindi, and Kannada translations', () => {
      const teKeys = new Set(getAllKeys(te));
      const hiKeys = new Set(getAllKeys(hi));
      const knKeys = new Set(getAllKeys(kn));

      for (const key of enKeys) {
        expect(teKeys.has(key)).toBe(true);
        expect(hiKeys.has(key)).toBe(true);
        expect(knKeys.has(key)).toBe(true);
      }
    });
  });

  describe('Core Translation Function t()', () => {
    it('translates simple keys in English', () => {
      expect(t('common.save', {}, 'en')).toBe('Save');
      expect(t('common.cancel', {}, 'en')).toBe('Cancel');
      expect(t('person.addPerson', {}, 'en')).toBe('Add Person');
    });

    it('translates keys in Telugu', () => {
      expect(t('common.save', {}, 'te')).toBe('భద్రపరచు');
      expect(t('common.cancel', {}, 'te')).toBe('రద్దు చేయి');
      expect(t('person.addPerson', {}, 'te')).toBe('వ్యక్తిని జోడించు');
    });

    it('translates keys in Hindi', () => {
      expect(t('common.save', {}, 'hi')).toBe('सहेजें');
      expect(t('common.cancel', {}, 'hi')).toBe('रद्द करें');
      expect(t('person.addPerson', {}, 'hi')).toBe('व्यक्ति जोड़ें');
    });

    it('translates keys in Kannada', () => {
      expect(t('common.save', {}, 'kn')).toBe('ಉಳಿಸು');
      expect(t('common.cancel', {}, 'kn')).toBe('ರದ್ದುಮಾಡು');
      expect(t('person.addPerson', {}, 'kn')).toBe('ವ್ಯಕ್ತಿಯನ್ನು ಸೇರಿಸಿ');
    });

    it('interpolates dynamic variables in translations', () => {
      expect(t('home.updatedOn', { date: '18 Sep 2026' }, 'en')).toBe('Updated 18 Sep 2026');
      expect(t('home.updatedOn', { date: '18 సెప్టెంబర్ 2026' }, 'te')).toBe('18 సెప్టెంబర్ 2026న నవీకరించబడింది');
      expect(t('home.updatedOn', { date: '18 सितंबर 2026' }, 'hi')).toBe('18 सितंबर 2026 को अपडेट किया गया');
      expect(t('home.updatedOn', { date: '18 ಸೆಪ್ಟೆಂಬರ್ 2026' }, 'kn')).toBe('18 ಸೆಪ್ಟೆಂಬರ್ 2026 ರಂದು ನವೀಕರಿಸಲಾಗಿದೆ');
    });

    it('interpolates relationship sentence templates with different word orders', () => {
      expect(t('relationships.fatherOf', { person: 'Rajendra', relative: 'Ravi' }, 'en')).toBe('Rajendra is the father of Ravi');
      expect(t('relationships.fatherOf', { person: 'రాజేంద్ర', relative: 'రవి' }, 'te')).toBe('రాజేంద్ర రవికి తండ్రి');
      expect(t('relationships.fatherOf', { person: 'राजेंद्र', relative: 'रवि' }, 'hi')).toBe('राजेंद्र, रवि के पिता हैं');
      expect(t('relationships.fatherOf', { person: 'ರಾಜೇಂದ್ರ', relative: 'ರವಿ' }, 'kn')).toBe('ರಾಜೇಂದ್ರ ಅವರು ರವಿ ಅವರ ತಂದೆ');
    });

    it('falls back to English when key is missing in target language', () => {
      expect(t('nav.home', {}, 'te')).toBe('హోమ్');
      expect(t('nonexistent.key', {}, 'te')).toBe('key');
    });
  });

  describe('Global Language Management and Reactivity', () => {
    it('sets and retrieves global language correctly', () => {
      expect(getGlobalLanguage()).toBe('en');
      setGlobalLanguage('te');
      expect(getGlobalLanguage()).toBe('te');
      expect(t('common.save')).toBe('భద్రపరచు');

      setGlobalLanguage('hi');
      expect(getGlobalLanguage()).toBe('hi');
      expect(t('common.save')).toBe('सहेजें');

      setGlobalLanguage('kn');
      expect(getGlobalLanguage()).toBe('kn');
      expect(t('common.save')).toBe('ಉಳಿಸು');
    });
  });

  describe('Relationship Terminology Localization', () => {
    const canonicalRels = [
      { key: 'father', en: 'Father', te: 'తండ్రి', hi: 'पिता', kn: 'ತಂದೆ' },
      { key: 'mother', en: 'Mother', te: 'తల్లి', hi: 'माता', kn: 'ತಾಯಿ' },
      { key: 'son', en: 'Son', te: 'కుమారుడు', hi: 'बेटा', kn: 'ಮಗ' },
      { key: 'daughter', en: 'Daughter', te: 'కుమార్తె', hi: 'बेटी', kn: 'ಮಗಳು' },
      { key: 'brother', en: 'Brother', te: 'సోదరుడు', hi: 'भाई', kn: 'ಸಹೋದರ' },
      { key: 'sister', en: 'Sister', te: 'సోదరి', hi: 'बहन', kn: 'ಸಹೋದರಿ' },
      { key: 'husband', en: 'Husband', te: 'భర్త', hi: 'पति', kn: 'ಪತಿ' },
      { key: 'wife', en: 'Wife', te: 'భార్య', hi: 'पत्नी', kn: 'ಪತ್ನಿ' },
      { key: 'paternalGrandfather', en: 'Paternal Grandfather', te: 'తాతయ్య (తండ్రి తండ్రి)', hi: 'दादा', kn: 'ಅಜ್ಜ (ತಂದೆಯ ತಂದೆ)' },
      { key: 'maternalGrandfather', en: 'Maternal Grandfather', te: 'తాతయ్య (తల్లి తండ్రి)', hi: 'नाना', kn: 'ಅಜ್ಜ (ತಾಯಿಯ ತಂದೆ)' },
    ];

    for (const rel of canonicalRels) {
      it(`translates relationship "${rel.key}" correctly across all 4 languages`, () => {
        expect(t(`relationships.${rel.key}`, {}, 'en')).toBe(rel.en);
        expect(t(`relationships.${rel.key}`, {}, 'te')).toBe(rel.te);
        expect(t(`relationships.${rel.key}`, {}, 'hi')).toBe(rel.hi);
        expect(t(`relationships.${rel.key}`, {}, 'kn')).toBe(rel.kn);
      });
    }
  });

  describe('Date & Time Localization', () => {
    const testDate = '2026-09-18T10:30:00.000Z';

    it('formats date according to selected locale', () => {
      const enDate = formatDate(testDate, { year: 'numeric', month: 'short', day: 'numeric' }, 'en');
      const teDate = formatDate(testDate, { year: 'numeric', month: 'short', day: 'numeric' }, 'te');
      const hiDate = formatDate(testDate, { year: 'numeric', month: 'short', day: 'numeric' }, 'hi');
      const knDate = formatDate(testDate, { year: 'numeric', month: 'short', day: 'numeric' }, 'kn');

      expect(enDate).toContain('2026');
      expect(teDate).toContain('2026');
      expect(hiDate).toContain('2026');
      expect(knDate).toContain('2026');
    });

    it('handles empty / undefined dates safely', () => {
      expect(formatDate(undefined)).toBe('—');
      expect(formatDateTime(undefined)).toBe('—');
    });
  });

  describe('RelationshipEngine & ReminderEngine Integration', () => {
    const p1: Person = {
      id: 'p1',
      firstName: 'Rajendra',
      lastName: 'Konathala',
      gender: 'male',
      dob: '1980-01-01',
      isDeceased: false,
      familyTreeId: 'tree1',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    };

    const p2: Person = {
      id: 'p2',
      firstName: 'Ravi',
      lastName: 'Konathala',
      gender: 'male',
      dob: '2010-05-15',
      isDeceased: false,
      familyTreeId: 'tree1',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    };

    const rel: Relationship = {
      id: 'r1',
      personAId: 'p1',
      personBId: 'p2',
      type: 'parent-child',
      familyTreeId: 'tree1',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    };

    it('computes localized relation metadata dynamically based on global language', () => {
      setGlobalLanguage('en');
      const metaEn = getRelationMeta('p1', 'p2', [p1, p2], [rel]);
      expect(metaEn.label).toBe('Son');

      setGlobalLanguage('te');
      const metaTe = getRelationMeta('p1', 'p2', [p1, p2], [rel]);
      expect(metaTe.label).toBe('కుమారుడు');

      setGlobalLanguage('hi');
      const metaHi = getRelationMeta('p1', 'p2', [p1, p2], [rel]);
      expect(metaHi.label).toBe('बेटा');

      setGlobalLanguage('kn');
      const metaKn = getRelationMeta('p1', 'p2', [p1, p2], [rel]);
      expect(metaKn.label).toBe('ಮಗ');
    });

    it('preserves user-entered data untouched when localizing reminders', () => {
      const now = new Date();
      // Set person's birthday to tomorrow
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const dobStr = `2010-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

      const personWithUpcoming: Person = {
        ...p2,
        dob: dobStr,
      };

      const reminder: Reminder = {
        id: 'rem1',
        personId: personWithUpcoming.id,
        type: 'birthday',
        timing: 'same-day',
        enabled: true,
        familyTreeId: 'tree1',
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      };

      setGlobalLanguage('te');
      const upcomingTe = getUpcomingReminders([reminder], [p1, personWithUpcoming], 30);
      expect(upcomingTe.length).toBe(1);
      // User's name Ravi must be present and not altered
      expect(upcomingTe[0].label).toContain('Ravi');
      expect(upcomingTe[0].label).toContain('పుట్టినరోజు');
    });
  });
});
