import { useState, type FormEvent } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n';
import { LanguageSelector } from '../components/LanguageSelector';

type AuthMode = 'login' | 'register' | 'reset';

interface AuthPageProps {
  /** Called after successful sign-in / registration */
  onSuccess: () => void;
  /** Optional — show a "Continue without account" link */
  onSkip?: () => void;
}

export default function AuthPage({ onSuccess, onSkip }: AuthPageProps) {
  const { signInWithGoogle, signInEmail, registerEmail, sendPasswordReset, firebaseConfigured } = useAuth();
  const { t } = useTranslation();

  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resetSent, setResetSent] = useState(false);

  const inputClass = 'w-full rounded-2xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-white px-4 py-4 text-base focus:outline-none focus:border-brand-400';

  function friendlyError(e: unknown): string {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes('email-already-in-use')) return t('auth.emailAlreadyInUse');
    if (msg.includes('invalid-email')) return t('auth.invalidEmail');
    if (msg.includes('weak-password')) return t('auth.weakPassword');
    if (msg.includes('user-not-found') || msg.includes('wrong-password') || msg.includes('invalid-credential'))
      return t('auth.incorrectCredentials');
    if (msg.includes('too-many-requests')) return t('auth.tooManyAttempts');
    if (msg.includes('popup-closed-by-user')) return t('auth.popupClosed');
    return msg;
  }

  async function handleGoogleSignIn() {
    setBusy(true);
    setError('');
    try {
      await signInWithGoogle();
      onSuccess();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (mode === 'reset') {
      if (!email.trim()) { setError(t('auth.enterEmail')); return; }
      setBusy(true);
      try {
        await sendPasswordReset(email.trim());
        setResetSent(true);
      } catch (err) {
        setError(friendlyError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'register') {
      if (!name.trim()) { setError(t('auth.enterName')); return; }
      if (!email.trim()) { setError(t('auth.invalidEmail')); return; }
      if (password.length < 6) { setError(t('auth.weakPassword')); return; }
      if (password !== confirmPassword) { setError(t('auth.passwordsDoNotMatch')); return; }
      setBusy(true);
      try {
        await registerEmail(email.trim(), password, name.trim());
        onSuccess();
      } catch (err) {
        setError(friendlyError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    // login
    if (!email.trim()) { setError(t('auth.invalidEmail')); return; }
    if (!password) { setError(t('auth.enterPassword')); return; }
    setBusy(true);
    try {
      await signInEmail(email.trim(), password);
      onSuccess();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 bg-gradient-to-b from-brand-50 to-white dark:from-gray-900 dark:to-gray-800 min-h-full overflow-y-auto relative">
      {/* Top right language switch */}
      <div className="absolute top-4 right-4 z-10">
        <LanguageSelector variant="compact" />
      </div>

      <div className="w-full max-w-sm space-y-5">

        {/* Logo */}
        <div className="text-center">
          <div className="text-6xl mb-3">🌳</div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-white">{t('auth.appTitle')}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {mode === 'login' && t('auth.signInToContinue')}
            {mode === 'register' && t('auth.createAccount')}
            {mode === 'reset' && t('auth.resetPassword')}
          </p>
        </div>

        {/* Google button */}
        {mode !== 'reset' && firebaseConfigured && (
          <>
            <button
              onClick={handleGoogleSignIn}
              disabled={busy}
              className="w-full py-4 rounded-2xl border-2 border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 font-semibold text-base flex items-center justify-center gap-3 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 bg-white dark:bg-gray-800"
            >
              <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
              </svg>
              {busy ? t('nav.signingIn') : t('auth.continueWithGoogle')}
            </button>

            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-gray-200 dark:bg-gray-600" />
              <span className="text-xs text-gray-400 dark:text-gray-500">{t('auth.or')}</span>
              <div className="flex-1 h-px bg-gray-200 dark:bg-gray-600" />
            </div>
          </>
        )}

        {/* Reset password success */}
        {mode === 'reset' && resetSent && (
          <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700 rounded-2xl p-4 text-sm text-green-700 dark:text-green-300 text-center">
            {t('auth.resetEmailSent')}
          </div>
        )}

        {/* Form */}
        {!(mode === 'reset' && resetSent) && (
          <form onSubmit={handleSubmit} className="space-y-3" noValidate>
            {mode === 'register' && (
              <input
                className={inputClass}
                type="text"
                placeholder={t('auth.yourName')}
                value={name}
                onChange={e => setName(e.target.value)}
                autoFocus
              />
            )}
            <input
              className={inputClass}
              type="email"
              placeholder={t('auth.emailAddress')}
              value={email}
              onChange={e => setEmail(e.target.value)}
              autoFocus={mode !== 'register'}
            />
            {mode !== 'reset' && (
              <input
                className={inputClass}
                type="password"
                placeholder={t('auth.password')}
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            )}
            {mode === 'register' && (
              <input
                className={inputClass}
                type="password"
                placeholder={t('auth.confirmPassword')}
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
              />
            )}

            {error && (
              <p className="text-sm text-red-500 text-center">{error}</p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-4 rounded-2xl bg-brand-500 text-white font-semibold text-base hover:bg-brand-600 transition-colors disabled:opacity-50 shadow-md"
            >
              {busy ? '…' : mode === 'login' ? t('auth.signIn') : mode === 'register' ? t('auth.createAccountBtn') : t('auth.sendResetEmail')}
            </button>
          </form>
        )}

        {/* Mode switchers */}
        <div className="space-y-2 text-center">
          {mode === 'login' && (
            <>
              <button onClick={() => { setMode('register'); setError(''); }} className="text-sm text-brand-500 font-medium hover:underline block w-full">
                {t('auth.noAccountRegister')}
              </button>
              <button onClick={() => { setMode('reset'); setError(''); }} className="text-sm text-gray-400 hover:underline block w-full">
                {t('auth.forgotPassword')}
              </button>
            </>
          )}
          {mode === 'register' && (
            <button onClick={() => { setMode('login'); setError(''); }} className="text-sm text-brand-500 font-medium hover:underline block w-full">
              {t('auth.haveAccountSignIn')}
            </button>
          )}
          {mode === 'reset' && (
            <button onClick={() => { setMode('login'); setError(''); setResetSent(false); }} className="text-sm text-brand-500 font-medium hover:underline block w-full">
              {t('auth.backToSignIn')}
            </button>
          )}
        </div>

        {/* Skip */}
        {onSkip && (
          <button onClick={onSkip} className="w-full text-sm text-gray-400 hover:underline py-2">
            {t('auth.continueWithoutAccount')}
          </button>
        )}
      </div>
    </div>
  );
}
