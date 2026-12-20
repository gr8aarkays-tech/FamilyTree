import { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n';
import { LanguageSelector } from './LanguageSelector';

export function AppLayout() {
  const { t } = useTranslation();
  const location = useLocation();
  // Hide bottom nav when inside a tree view (showing full-screen canvas)
  const insideTree = /^\/trees\/[^/]+(?:\/|$)/.test(location.pathname) && !location.pathname.endsWith('/edit');

  const navItems = [
    { to: '/',           label: t('nav.home'),      icon: '🏠' },
    { to: '/trees',      label: t('nav.trees'),     icon: '🌳' },
    { to: '/reminders',  label: t('nav.reminders'), icon: '🔔' },
    { to: '/settings',   label: t('nav.settings'),  icon: '⚙️' },
  ];

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-paper dark:bg-gray-900 overflow-hidden">
      {/* Online/Offline indicator */}
      <OnlineStatus />

      {/* Page content */}
      <main className="flex-1 flex flex-col overflow-hidden">
        <Outlet />
      </main>

      {/* Bottom navigation (mobile) */}
      {!insideTree && (
        <nav className="shrink-0 bg-white dark:bg-gray-900 border-t border-gray-100 dark:border-gray-700 safe-area-inset-bottom md:hidden" aria-label="Bottom navigation">
          <div className="flex">
            {navItems.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex-1 flex flex-col items-center justify-center py-2 gap-0.5 transition-colors ${
                    isActive
                      ? 'text-brand-500'
                      : 'text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-400'
                  }`
                }
                aria-label={item.label}
              >
                <span className="text-xl leading-none">{item.icon}</span>
                <span className="text-[10px] font-medium">{item.label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      )}

      {/* Desktop left sidebar */}
      {!insideTree && (
        <aside className="hidden md:flex fixed left-0 top-0 bottom-0 w-56 bg-white dark:bg-gray-900 border-r border-gray-100 dark:border-gray-700 flex-col py-6 px-3 z-20">
          <div className="px-3 mb-6">
            <h1 className="text-lg font-bold text-gray-800 dark:text-white">🌳 {t('nav.appTitle')}</h1>
          </div>
          <nav className="space-y-1 flex-1">
            {navItems.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400'
                      : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'
                  }`
                }
              >
                <span className="text-lg">{item.icon}</span>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="px-3 mb-3">
            <LanguageSelector variant="compact" className="w-full justify-between" />
          </div>
          <AccountBox />
        </aside>
      )}

      {/* Desktop content offset */}
      {!insideTree && (
        <style>{`@media (min-width: 768px) { main { margin-left: 224px; } }`}</style>
      )}
    </div>
  );
}

function AccountBox() {
  const { user, signIn, signOut, configured } = useAuth();
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!configured) return null;

  if (!user) {
    return (
      <div className="mt-2 px-1">
        <button
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await signIn();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Sign-in failed');
            } finally {
              setBusy(false);
            }
          }}
          disabled={busy}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50"
        >
          <span>🔐</span> {busy ? t('nav.signingIn') : t('nav.signInWithGoogle')}
        </button>
        {error && <p className="text-[11px] text-red-500 mt-1 px-1">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-2 flex items-center gap-2 px-1">
      {user.picture ? (
        <img src={user.picture} alt="" className="w-8 h-8 rounded-full object-cover shrink-0" />
      ) : (
        <div className="w-8 h-8 rounded-full bg-brand-100 dark:bg-brand-900 flex items-center justify-center text-xs font-bold text-brand-600 dark:text-brand-300 shrink-0">
          {user.email[0]?.toUpperCase()}
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-gray-800 dark:text-gray-200 truncate">{user.name || user.email}</p>
        <button onClick={signOut} className="text-[11px] text-gray-400 hover:text-red-500">{t('nav.signOut')}</button>
      </div>
    </div>
  );
}

function OnlineStatus() {
  const { t } = useTranslation();
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  if (online) return null;

  return (
    <div className="bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-700 px-4 py-1.5 flex items-center gap-2" role="status" aria-live="polite">
      <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
      <span className="text-xs text-amber-700 dark:text-amber-300">{t('common.offlineNotice')}</span>
    </div>
  );
}
