import { useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTree } from '../contexts/TreeContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';


type Step = 'welcome' | 'tree-name' | 'your-name' | 'done';

export default function OnboardingPage() {
  const { createTree, addPerson, setAnchor } = useTree();
  const { updateSettings } = useSettings();
  const { user, signIn, configured: authConfigured } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<Step>('welcome');
  const [treeName, setTreeName] = useState('My Family');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [_importFile, setImportFile] = useState<File | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  async function handleGoogleSignIn() {
    setAuthBusy(true);
    setAuthError('');
    try {
      await signIn();
      // Stay on onboarding — user still needs to create their first tree.
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : 'Sign-in failed');
    } finally {
      setAuthBusy(false);
    }
  }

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
      await setAnchor(person.id);
    }

    await updateSettings({ onboardingComplete: true });
    navigate(`/trees/${tree.id}`);
  }

  async function handleImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFile(file);
    try {
      const { importBackup } = await import('../services/db');
      const text = await file.text();
      await importBackup(JSON.parse(text));
      await updateSettings({ onboardingComplete: true });
      window.location.reload();
    } catch {
      alert('Invalid backup file. Please try a valid family-tree-backup.json file.');
    }
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 bg-gradient-to-b from-blue-50 to-white dark:from-gray-900 dark:to-gray-800 min-h-screen">
      <div className="w-full max-w-sm space-y-6">

        {step === 'welcome' && (
          <>
            <div className="text-center">
              <div className="text-7xl mb-4">🌳</div>
              <h1 className="text-2xl font-bold text-gray-800 dark:text-white">Welcome to Family Tree</h1>
              <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm leading-relaxed">
                Build and preserve your family history.<br />
                Your data stays on your device.
              </p>
            </div>
            <button
              onClick={() => setStep('tree-name')}
              className="w-full py-4 rounded-2xl bg-blue-500 text-white font-semibold text-base hover:bg-blue-600 transition-colors shadow-md"
            >
              Create My Family Tree
            </button>
            <label className="w-full py-4 rounded-2xl border-2 border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 font-semibold text-base text-center block cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors">
              Import Existing Tree
              <input type="file" accept=".json" className="hidden" onChange={handleImport} />
            </label>

            {authConfigured && (
              <>
                <div className="flex items-center gap-3">
                  <div className="flex-1 h-px bg-gray-200 dark:bg-gray-600" />
                  <span className="text-xs text-gray-400 dark:text-gray-500">or</span>
                  <div className="flex-1 h-px bg-gray-200 dark:bg-gray-600" />
                </div>

                {user ? (
                  <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700">
                    {user.picture
                      ? <img src={user.picture} alt="" className="w-8 h-8 rounded-full object-cover shrink-0" />
                      : <div className="w-8 h-8 rounded-full bg-green-200 dark:bg-green-800 flex items-center justify-center text-xs font-bold text-green-700 dark:text-green-300 shrink-0">{user.email[0]?.toUpperCase()}</div>
                    }
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{user.name || user.email}</p>
                      <p className="text-xs text-green-600 dark:text-green-400">Signed in with Google ✓</p>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      onClick={handleGoogleSignIn}
                      disabled={authBusy}
                      className="w-full py-4 rounded-2xl border-2 border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 font-semibold text-base flex items-center justify-center gap-3 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
                    >
                      <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                        <path fill="none" d="M0 0h48v48H0z"/>
                      </svg>
                      {authBusy ? 'Signing in…' : 'Continue with Google'}
                    </button>
                    {authError && <p className="text-xs text-red-500 text-center -mt-2">{authError}</p>}
                  </>
                )}
              </>
            )}
          </>
        )}

        {step === 'tree-name' && (
          <>
            <div className="text-center">
              <h2 className="text-xl font-bold text-gray-800 dark:text-white">Name Your Family Tree</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">You can create multiple trees later</p>
            </div>
            <input
              className="w-full rounded-2xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-white px-4 py-4 text-base focus:outline-none focus:border-blue-400"
              placeholder="e.g. My Family, The Smiths…"
              value={treeName}
              onChange={e => setTreeName(e.target.value)}
              autoFocus
            />
            <button
              onClick={() => setStep('your-name')}
              disabled={!treeName.trim()}
              className="w-full py-4 rounded-2xl bg-blue-500 text-white font-semibold text-base hover:bg-blue-600 disabled:opacity-50 transition-colors"
            >
              Continue →
            </button>
          </>
        )}

        {step === 'your-name' && (
          <>
            <div className="text-center">
              <h2 className="text-xl font-bold text-gray-800 dark:text-white">Who are you?</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">You'll be the anchor "Me" person</p>
            </div>
            <div className="space-y-3">
              <input
                className="w-full rounded-2xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-white px-4 py-4 text-base focus:outline-none focus:border-blue-400"
                placeholder="First name"
                value={firstName}
                onChange={e => setFirstName(e.target.value)}
                autoFocus
              />
              <input
                className="w-full rounded-2xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-white px-4 py-4 text-base focus:outline-none focus:border-blue-400"
                placeholder="Last name"
                value={lastName}
                onChange={e => setLastName(e.target.value)}
              />
            </div>
            <button
              onClick={handleStart}
              disabled={!firstName.trim()}
              className="w-full py-4 rounded-2xl bg-blue-500 text-white font-semibold text-base hover:bg-blue-600 disabled:opacity-50 transition-colors"
            >
              Start Building My Tree 🌳
            </button>
            <button onClick={() => handleStart()} className="w-full text-sm text-gray-400 hover:underline py-2">
              Skip — I'll add myself later
            </button>
          </>
        )}
      </div>
    </div>
  );
}
