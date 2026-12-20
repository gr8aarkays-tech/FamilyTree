import { useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTree } from '../contexts/TreeContext';
import { useSettings } from '../contexts/SettingsContext';
import { useTranslation } from '../i18n';
import { LanguageSelector } from '../components/LanguageSelector';

type Step = 'welcome' | 'tree-name' | 'your-name';

export default function OnboardingPage() {
  const { createTree, updateTree, addPerson } = useTree();
  const { updateSettings } = useSettings();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [step, setStep] = useState<Step>('welcome');
  const [treeName, setTreeName] = useState('My Family');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');

  async function handleStart() {
    if (!treeName.trim()) return;
    const tree = await createTree({ name: treeName.trim(), ownerId: 'local' });

    if (firstName.trim()) {
      const person = await addPerson({
        familyTreeId: tree.id,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        gender: 'other',
        isDeceased: false,
      });
      // currentTree isn't loaded yet, so save the anchor on the new tree directly
      await updateTree({ ...tree, anchorPersonId: person.id });
    }

    await updateSettings({ onboardingComplete: true });
    navigate(`/trees/${tree.id}`);
  }

  async function handleImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { importBackup } = await import('../services/db');
      const text = await file.text();
      await importBackup(JSON.parse(text));
      await updateSettings({ onboardingComplete: true });
      window.location.reload();
    } catch {
      alert(t('onboarding.invalidBackup'));
    }
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 bg-gradient-to-b from-brand-50 to-white dark:from-gray-900 dark:to-gray-800 min-h-full overflow-y-auto relative">
      {/* Top right language switch */}
      <div className="absolute top-4 right-4 z-10">
        <LanguageSelector variant="compact" />
      </div>

      <div className="w-full max-w-sm space-y-6">

        {step === 'welcome' && (
          <>
            <div className="text-center">
              <div className="text-7xl mb-4">🌳</div>
              <h1 className="text-2xl font-bold text-gray-800 dark:text-white">{t('onboarding.welcomeTitle')}</h1>
              <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm leading-relaxed whitespace-pre-line">
                {t('onboarding.welcomeSubtitle')}
              </p>
            </div>
            <button
              onClick={() => setStep('tree-name')}
              className="w-full py-4 rounded-2xl bg-brand-500 text-white font-semibold text-base hover:bg-brand-600 transition-colors shadow-md"
            >
              {t('onboarding.createMyTree')}
            </button>
            <label className="w-full py-4 rounded-2xl border-2 border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 font-semibold text-base text-center block cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors">
              {t('onboarding.importExisting')}
              <input type="file" accept=".json" className="hidden" onChange={handleImport} />
            </label>
          </>
        )}

        {step === 'tree-name' && (
          <>
            <div className="text-center">
              <h2 className="text-xl font-bold text-gray-800 dark:text-white">{t('onboarding.nameYourTree')}</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{t('onboarding.multipleTreesLater')}</p>
            </div>
            <input
              className="w-full rounded-2xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-white px-4 py-4 text-base focus:outline-none focus:border-brand-400"
              placeholder={t('onboarding.treeNamePlaceholder')}
              value={treeName}
              onChange={e => setTreeName(e.target.value)}
              autoFocus
            />
            <button
              onClick={() => setStep('your-name')}
              disabled={!treeName.trim()}
              className="w-full py-4 rounded-2xl bg-brand-500 text-white font-semibold text-base hover:bg-brand-600 disabled:opacity-50 transition-colors"
            >
              {t('onboarding.continue')}
            </button>
          </>
        )}

        {step === 'your-name' && (
          <>
            <div className="text-center">
              <h2 className="text-xl font-bold text-gray-800 dark:text-white">{t('onboarding.whoAreYou')}</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{t('onboarding.anchorExplanation')}</p>
            </div>
            <div className="space-y-3">
              <input
                className="w-full rounded-2xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-white px-4 py-4 text-base focus:outline-none focus:border-brand-400"
                placeholder={t('onboarding.firstName')}
                value={firstName}
                onChange={e => setFirstName(e.target.value)}
                autoFocus
              />
              <input
                className="w-full rounded-2xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-white px-4 py-4 text-base focus:outline-none focus:border-brand-400"
                placeholder={t('onboarding.lastName')}
                value={lastName}
                onChange={e => setLastName(e.target.value)}
              />
            </div>
            <button
              onClick={handleStart}
              disabled={!firstName.trim()}
              className="w-full py-4 rounded-2xl bg-brand-500 text-white font-semibold text-base hover:bg-brand-600 disabled:opacity-50 transition-colors"
            >
              {t('onboarding.startBuildingTree')}
            </button>
            <button onClick={() => handleStart()} className="w-full text-sm text-gray-400 hover:underline py-2">
              {t('onboarding.skipAddLater')}
            </button>
          </>
        )}

      </div>
    </div>
  );
}
