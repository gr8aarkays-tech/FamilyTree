import { useState, type ChangeEvent, type ReactNode } from 'react';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n';
import type { BaseTheme, VisualTheme, ReminderTiming } from '../types';
import { exportBackup, importBackup } from '../services/db';
import { requestNotificationPermission } from '../services/reminderEngine';
import { LanguageSelector } from '../components/LanguageSelector';
import {
  isConfigured as isDriveConfigured,
  isConnected as isDriveConnected,
  connect as connectDrive,
  disconnect as disconnectDrive,
  getBackupInfo,
  uploadBackup,
  downloadBackup,
} from '../services/googleDrive';
import type { DriveFile } from '../services/googleDrive';

export default function SettingsPage() {
  const { settings, updateSettings } = useSettings();
  const { user, signIn, signOut, configured: authConfigured } = useAuth();
  const { t, formatDateTime } = useTranslation();

  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [importError, setImportError] = useState('');
  const [exportSuccess, setExportSuccess] = useState(false);
  const [driveConfigured] = useState(() => isDriveConfigured());
  const [driveConnected, setDriveConnected] = useState(() => isDriveConnected());
  const [driveBusy, setDriveBusy] = useState<'' | 'connect' | 'backup' | 'restore'>('');
  const [driveMessage, setDriveMessage] = useState('');
  const [driveError, setDriveError] = useState('');
  const [backupInfo, setBackupInfo] = useState<DriveFile | null>(null);

  async function handleDriveConnect() {
    setDriveBusy('connect');
    setDriveError('');
    setDriveMessage('');
    try {
      await connectDrive();
      setDriveConnected(true);
      setBackupInfo(await getBackupInfo());
      setDriveMessage('Connected to Google Drive');
    } catch (e) {
      setDriveError(e instanceof Error ? e.message : 'Failed to connect');
    } finally {
      setDriveBusy('');
    }
  }

  function handleDriveDisconnect() {
    disconnectDrive();
    setDriveConnected(false);
    setBackupInfo(null);
    setDriveMessage('');
    setDriveError('');
  }

  async function handleDriveBackup() {
    setDriveBusy('backup');
    setDriveError('');
    setDriveMessage('');
    try {
      if (!isDriveConnected()) await connectDrive();
      const data = await exportBackup();
      const file = await uploadBackup(JSON.stringify(data));
      await updateSettings({
        googleDriveSyncEnabled: true,
        lastSyncedAt: file.modifiedTime ?? new Date().toISOString(),
      });
      setDriveConnected(true);
      setBackupInfo(file);
      setDriveMessage('Backed up to Google Drive');
    } catch (e) {
      setDriveError(e instanceof Error ? e.message : 'Backup failed');
    } finally {
      setDriveBusy('');
    }
  }

  async function handleDriveRestore() {
    setDriveBusy('restore');
    setDriveError('');
    setDriveMessage('');
    try {
      if (!isDriveConnected()) await connectDrive();
      const json = await downloadBackup();
      if (!json) {
        setDriveError('No backup found on Google Drive');
        return;
      }
      const rawData = JSON.parse(json);
      await importBackup(rawData);
      window.location.reload();
    } catch (e) {
      setDriveError(e instanceof Error ? e.message : 'Restore failed');
    } finally {
      setDriveBusy('');
    }
  }

  async function handleExport() {
    const data = await exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `family-tree-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportSuccess(true);
    setTimeout(() => setExportSuccess(false), 3000);
  }

  function handleImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async ev => {
      try {
        const rawJson = JSON.parse(ev.target?.result as string);
        await importBackup(rawJson);
        window.location.reload();
      } catch (err) {
        setImportError((err as Error).message || t('settings.invalidBackupFile'));
      }
    };
    reader.readAsText(file);
  }

  async function handleEnableNotifications() {
    const ok = await requestNotificationPermission();
    if (!ok) alert(t('settings.notificationsDenied'));
  }

  async function handleAuthSignIn() {
    setAuthBusy(true);
    setAuthError('');
    try {
      await signIn();
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : 'Sign-in failed');
    } finally {
      setAuthBusy(false);
    }
  }

  const rowClass = 'flex items-center justify-between px-4 py-3 border-b border-gray-50 dark:border-gray-700 last:border-0';
  const labelClass = 'text-sm text-gray-700 dark:text-gray-300';
  const subLabelClass = 'text-xs text-gray-400 dark:text-gray-500 mt-0.5';

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-700 px-4 py-3">
        <h1 className="text-lg font-bold text-gray-800 dark:text-white">{t('settings.title')}</h1>
      </div>

      <div className="p-4 space-y-5 max-w-xl mx-auto pb-24">

        {/* Language Selection */}
        <SettingsSection title={t('settings.languageSection')}>
          <div className="p-4">
            <p className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('settings.language')}</p>
            <p className="text-xs text-gray-400 dark:text-gray-500 mb-3">{t('settings.languageDesc')}</p>
            <LanguageSelector variant="buttons" />
          </div>
        </SettingsSection>

        {/* Account */}
        <SettingsSection title={t('settings.account')}>
          {!authConfigured ? (
            <div className="px-4 py-3">
              <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
                {t('settings.googleNotConfigured')}
              </p>
            </div>
          ) : user ? (
            <div className={rowClass}>
              <div className="flex items-center gap-3 min-w-0">
                {user.picture ? (
                  <img src={user.picture} alt="" className="w-9 h-9 rounded-full object-cover shrink-0" />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-brand-100 dark:bg-brand-900 flex items-center justify-center text-sm font-bold text-brand-600 dark:text-brand-300 shrink-0">
                    {user.email[0]?.toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm text-gray-800 dark:text-gray-200 truncate">{user.name || user.email}</p>
                  {user.name && <p className="text-xs text-gray-400 dark:text-gray-500 truncate">{user.email}</p>}
                </div>
              </div>
              <button onClick={signOut} className="text-sm text-red-500 font-medium hover:underline shrink-0">{t('nav.signOut')}</button>
            </div>
          ) : (
            <div className={rowClass}>
              <div>
                <p className={labelClass}>{t('nav.signInWithGoogle')}</p>
                <p className={subLabelClass}>{t('settings.signInSub')}</p>
              </div>
              <button
                onClick={handleAuthSignIn}
                disabled={authBusy}
                className="text-sm text-brand-500 font-medium hover:underline disabled:opacity-50 shrink-0"
              >
                {authBusy ? t('nav.signingIn') : t('nav.signIn')}
              </button>
            </div>
          )}
          {authError && <div className="px-4 py-2 text-xs text-red-500">{authError}</div>}
        </SettingsSection>

        {/* Appearance */}
        <SettingsSection title={t('settings.appearance')}>
          <div className={rowClass}>
            <div>
              <p className={labelClass}>{t('settings.baseTheme')}</p>
            </div>
            <select
              value={settings.baseTheme}
              onChange={e => updateSettings({ baseTheme: e.target.value as BaseTheme })}
              className="text-sm rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-1"
            >
              <option value="system">{t('settings.system')}</option>
              <option value="light">{t('settings.light')}</option>
              <option value="dark">{t('settings.dark')}</option>
              <option value="high-contrast">{t('settings.highContrast')}</option>
            </select>
          </div>

          <div className={rowClass}>
            <p className={labelClass}>{t('settings.visualTheme')}</p>
            <select
              value={settings.visualTheme}
              onChange={e => updateSettings({ visualTheme: e.target.value as VisualTheme })}
              className="text-sm rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-1"
            >
              {(['classic','elegant','modern','nature','heritage','minimal'] as VisualTheme[]).map(visualThemeOpt => (
                <option key={visualThemeOpt} value={visualThemeOpt}>{t(`settings.${visualThemeOpt}`)}</option>
              ))}
            </select>
          </div>

          <div className={rowClass}>
            <p className={labelClass}>{t('settings.maleColor')}</p>
            <input type="color" value={settings.maleColor} onChange={e => updateSettings({ maleColor: e.target.value })} className="w-8 h-8 rounded border-0 cursor-pointer" />
          </div>
          <div className={rowClass}>
            <p className={labelClass}>{t('settings.femaleColor')}</p>
            <input type="color" value={settings.femaleColor} onChange={e => updateSettings({ femaleColor: e.target.value })} className="w-8 h-8 rounded border-0 cursor-pointer" />
          </div>
          <div className={rowClass}>
            <p className={labelClass}>{t('settings.otherColor')}</p>
            <input type="color" value={settings.otherColor} onChange={e => updateSettings({ otherColor: e.target.value })} className="w-8 h-8 rounded border-0 cursor-pointer" />
          </div>
        </SettingsSection>

        {/* Notifications */}
        <SettingsSection title={t('settings.notifications')}>
          <div className={rowClass}>
            <div>
              <p className={labelClass}>{t('settings.birthdayReminders')}</p>
            </div>
            <Toggle value={settings.birthdayReminders} onChange={v => updateSettings({ birthdayReminders: v })} />
          </div>
          <div className={rowClass}>
            <div>
              <p className={labelClass}>{t('settings.deathAnniversaryReminders')}</p>
            </div>
            <Toggle value={settings.deathAnniversaryReminders} onChange={v => updateSettings({ deathAnniversaryReminders: v })} />
          </div>
          <div className={rowClass}>
            <p className={labelClass}>{t('settings.defaultTiming')}</p>
            <select
              value={settings.defaultReminderTiming}
              onChange={e => updateSettings({ defaultReminderTiming: e.target.value as ReminderTiming })}
              className="text-sm rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-1"
            >
              <option value="same-day">{t('reminders.onTheDay')}</option>
              <option value="1-day">{t('reminders.oneDayBefore')}</option>
              <option value="3-days">{t('reminders.threeDaysBefore')}</option>
              <option value="7-days">{t('reminders.sevenDaysBefore')}</option>
            </select>
          </div>
          <div className={rowClass}>
            <div>
              <p className={labelClass}>{t('settings.browserNotifications')}</p>
              <p className={subLabelClass}>{t('settings.browserNotificationsSub')}</p>
            </div>
            <button onClick={handleEnableNotifications} className="text-sm text-brand-500 font-medium hover:underline">
              {t('settings.enable')}
            </button>
          </div>
        </SettingsSection>

        {/* Data */}
        <SettingsSection title={t('settings.dataBackup')}>
          <div className={rowClass}>
            <div>
              <p className={labelClass}>{t('settings.exportBackup')}</p>
              <p className={subLabelClass}>{t('settings.exportBackupSub')}</p>
            </div>
            <button onClick={handleExport} className="text-sm text-brand-500 font-medium hover:underline">
              {exportSuccess ? t('settings.exported') : t('common.export')}
            </button>
          </div>
          <div className={rowClass}>
            <div>
              <p className={labelClass}>{t('settings.importBackup')}</p>
              <p className={subLabelClass}>{t('settings.importBackupSub')}</p>
            </div>
            <label className="text-sm text-brand-500 font-medium hover:underline cursor-pointer">
              {t('common.import')}
              <input type="file" accept=".json" className="hidden" onChange={handleImport} />
            </label>
          </div>
          {importError && <div className="px-4 py-2 text-xs text-red-500">{importError}</div>}
        </SettingsSection>

        {/* Google Drive */}
        <SettingsSection title={t('settings.googleDriveBackup')}>
          {!driveConfigured ? (
            <div className="px-4 py-3">
              <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
                {t('settings.driveNotConfigured')}
              </p>
            </div>
          ) : (
            <>
              <div className={rowClass}>
                <div>
                  <p className={labelClass}>{t('settings.googleAccount')}</p>
                  <p className={subLabelClass}>
                    {driveConnected
                      ? backupInfo?.modifiedTime
                        ? t('settings.lastBackup', { time: formatDateTime(backupInfo.modifiedTime) })
                        : t('settings.connected')
                      : t('settings.notConnected')}
                  </p>
                </div>
                {driveConnected ? (
                  <button onClick={handleDriveDisconnect} className="text-sm text-red-500 font-medium hover:underline">
                    {t('settings.disconnect')}
                  </button>
                ) : (
                  <button
                    onClick={handleDriveConnect}
                    disabled={driveBusy !== ''}
                    className="text-sm text-brand-500 font-medium hover:underline disabled:opacity-50"
                  >
                    {driveBusy === 'connect' ? t('settings.connecting') : t('settings.connect')}
                  </button>
                )}
              </div>

              <div className={rowClass}>
                <div>
                  <p className={labelClass}>{t('settings.backUpNow')}</p>
                  <p className={subLabelClass}>{t('settings.backUpNowSub')}</p>
                </div>
                <button
                  onClick={handleDriveBackup}
                  disabled={driveBusy !== ''}
                  className="text-sm text-brand-500 font-medium hover:underline disabled:opacity-50"
                >
                  {driveBusy === 'backup' ? t('settings.backingUp') : t('settings.backUp')}
                </button>
              </div>

              <div className={rowClass}>
                <div>
                  <p className={labelClass}>{t('settings.restoreFromDrive')}</p>
                  <p className={subLabelClass}>{t('settings.restoreFromDriveSub')}</p>
                </div>
                <button
                  onClick={handleDriveRestore}
                  disabled={driveBusy !== ''}
                  className="text-sm text-brand-500 font-medium hover:underline disabled:opacity-50"
                >
                  {driveBusy === 'restore' ? t('settings.restoring') : t('settings.restore')}
                </button>
              </div>

              {settings.lastSyncedAt && (
                <div className={rowClass}>
                  <p className={labelClass}>{t('settings.lastSynced')}</p>
                  <span className="text-sm text-gray-400">{formatDateTime(settings.lastSyncedAt)}</span>
                </div>
              )}

              {driveMessage && (
                <div className="px-4 py-2 text-xs text-green-600 dark:text-green-400">{driveMessage}</div>
              )}
              {driveError && <div className="px-4 py-2 text-xs text-red-500">{driveError}</div>}
            </>
          )}
        </SettingsSection>

        {/* Privacy */}
        <SettingsSection title={t('settings.privacy')}>
          <div className="px-4 py-3">
            <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
              {t('settings.privacyText')}
            </p>
          </div>
        </SettingsSection>

        {/* About */}
        <SettingsSection title={t('settings.about')}>
          <div className={rowClass}>
            <p className={labelClass}>{t('settings.version')}</p>
            <span className="text-sm text-gray-400">1.0.0</span>
          </div>
          <div className={rowClass}>
            <p className={labelClass}>{t('settings.storage')}</p>
            <span className="text-sm text-gray-400">{t('settings.localStorage')}</span>
          </div>
        </SettingsSection>
      </div>
    </div>
  );
}

function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-2 px-1">{title}</h2>
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 overflow-hidden">
        {children}
      </div>
    </div>
  );
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!value)}
      className={`relative w-11 h-6 rounded-full transition-colors ${value ? 'bg-brand-500' : 'bg-gray-200 dark:bg-gray-600'}`}
      role="switch"
      aria-checked={value}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${value ? 'translate-x-5' : ''}`} />
    </button>
  );
}
