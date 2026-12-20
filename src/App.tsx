import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { I18nProvider, useTranslation } from './i18n';
import { SettingsProvider, useSettings } from './contexts/SettingsContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { TreeProvider, useTree } from './contexts/TreeContext';
import { AppLayout } from './components/AppLayout';
import { InstallBanner } from './components/InstallBanner';
import { getUpcomingReminders, fireNotification } from './services/reminderEngine';

const HomePage       = lazy(() => import('./pages/HomePage'));
const TreesListPage  = lazy(() => import('./pages/TreesListPage'));
const TreeFormPage   = lazy(() => import('./pages/TreeFormPage'));
const TreeViewPage   = lazy(() => import('./pages/TreeViewPage'));
const RemindersPage  = lazy(() => import('./pages/RemindersPage'));
const SettingsPage   = lazy(() => import('./pages/SettingsPage'));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage'));
const SharedTreePage = lazy(() => import('./pages/SharedTreePage'));
const AuthPage       = lazy(() => import('./pages/AuthPage'));

/** Android hardware back: go to the home page first, exit only when already there. */
function AndroidBackHandler() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const pathRef = useRef(pathname);
  useEffect(() => { pathRef.current = pathname; }, [pathname]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handle = CapacitorApp.addListener('backButton', () => {
      if (pathRef.current !== '/') navigate('/', { replace: true });
      else CapacitorApp.exitApp();
    });
    return () => { handle.then(h => h.remove()); };
  }, [navigate]);

  return null;
}

function AppRoutes() {
  const { settings } = useSettings();
  const { allReminders, allPersons } = useTree();
  const { user, firebaseConfigured } = useAuth();
  const { t } = useTranslation();
  const [authSkipped, setAuthSkipped] = useState(false);

  // Fire browser notifications for reminders that come due today.
  // Runs in the foreground on load/whenever reminder data changes; a reminder
  // is notified at most once per day (tracked in localStorage).
  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (!settings.birthdayReminders && !settings.deathAnniversaryReminders) return;

    const due = getUpcomingReminders(allReminders, allPersons, 0, t);
    const todayKey = new Date().toISOString().slice(0, 10);

    for (const u of due) {
      if (u.reminder.type === 'birthday' && !settings.birthdayReminders) continue;
      if (u.reminder.type === 'death-anniversary' && !settings.deathAnniversaryReminders) continue;

      const firedKey = `notif-fired-${u.reminder.id}-${todayKey}`;
      if (localStorage.getItem(firedKey)) continue;

      fireNotification(
        u.reminder.type === 'birthday' ? t('reminders.notifBirthdayTitle') : t('reminders.notifAnniversaryTitle'),
        u.label
      );
      localStorage.setItem(firedKey, '1');
    }
  }, [allReminders, allPersons, settings.birthdayReminders, settings.deathAnniversaryReminders, t]);

  // Auth gate — show login/register FIRST when Firebase is configured and no user.
  // This runs even before onboarding so new users sign in (or skip) before creating a tree.
  if (firebaseConfigured && !user && !authSkipped) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <AuthPage
          onSuccess={() => { /* AuthContext updates user automatically */ }}
          onSkip={() => setAuthSkipped(true)}
        />
      </Suspense>
    );
  }

  // First-time onboarding
  if (!settings.onboardingComplete) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <OnboardingPage />
      </Suspense>
    );
  }

  return (
    <>
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/"              element={<HomePage />} />
            <Route path="/trees"         element={<TreesListPage />} />
            <Route path="/trees/new"     element={<TreeFormPage />} />
            <Route path="/trees/:treeId" element={<TreeViewPage />} />
            <Route path="/trees/:treeId/edit" element={<TreeFormPage />} />
            <Route path="/reminders"     element={<RemindersPage />} />
            <Route path="/settings"      element={<SettingsPage />} />
            <Route path="/shared/:fileId" element={<SharedTreePage />} />
            <Route path="*"              element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
      <InstallBanner />
    </>
  );
}

export default function App() {
  return (
    <HashRouter>
      <AndroidBackHandler />
      <I18nProvider>
        <SettingsProvider>
          <AuthProvider>
            <TreeProvider>
              <AppRoutes />
            </TreeProvider>
          </AuthProvider>
        </SettingsProvider>
      </I18nProvider>
    </HashRouter>
  );
}

function LoadingScreen() {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-center flex-1 bg-gray-50 dark:bg-gray-900">
      <div className="text-center">
        <div className="text-5xl mb-3 animate-pulse">🌳</div>
        <p className="text-gray-400 dark:text-gray-500 text-sm">{t('common.loading')}</p>
      </div>
    </div>
  );
}
