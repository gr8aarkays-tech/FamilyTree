import { useState, type ChangeEvent, type ReactNode } from 'react';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import type { BaseTheme, VisualTheme, ReminderTiming } from '../types';
import { exportBackup, importBackup } from '../services/db';
import type { BackupData } from '../services/db';
import { requestNotificationPermission } from '../services/reminderEngine';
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
      const data: BackupData = JSON.parse(json);
      await importBackup(data);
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
        const data: BackupData = JSON.parse(ev.target?.result as string);
        await importBackup(data);
        window.location.reload();
      } catch {
        setImportError('Invalid backup file. Please try again.');
      }
    };
    reader.readAsText(file);
  }

  async function handleEnableNotifications() {
    const ok = await requestNotificationPermission();
    if (!ok) alert('Notifications were denied. Please enable them in browser settings.');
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
        <h1 className="text-lg font-bold text-gray-800 dark:text-white">Settings</h1>
      </div>

      <div className="p-4 space-y-5 max-w-xl mx-auto pb-24">

        {/* Account */}
        <SettingsSection title="Account">
          {!authConfigured ? (
            <div className="px-4 py-3">
              <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
                Google sign-in is not configured for this build. Set the
                <code className="mx-1 px-1 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-xs">VITE_GOOGLE_CLIENT_ID</code>
                environment variable to enable accounts and tree sharing.
              </p>
            </div>
          ) : user ? (
            <div className={rowClass}>
              <div className="flex items-center gap-3 min-w-0">
                {user.picture ? (
                  <img src={user.picture} alt="" className="w-9 h-9 rounded-full object-cover shrink-0" />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center text-sm font-bold text-blue-600 dark:text-blue-300 shrink-0">
                    {user.email[0]?.toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm text-gray-800 dark:text-gray-200 truncate">{user.name || user.email}</p>
                  {user.name && <p className="text-xs text-gray-400 dark:text-gray-500 truncate">{user.email}</p>}
                </div>
              </div>
              <button onClick={signOut} className="text-sm text-red-500 font-medium hover:underline shrink-0">Sign out</button>
            </div>
          ) : (
            <div className={rowClass}>
              <div>
                <p className={labelClass}>Sign in with Google</p>
                <p className={subLabelClass}>Needed to share trees and sync to Drive</p>
              </div>
              <button
                onClick={handleAuthSignIn}
                disabled={authBusy}
                className="text-sm text-blue-500 font-medium hover:underline disabled:opacity-50 shrink-0"
              >
                {authBusy ? 'Signing in…' : 'Sign in'}
              </button>
            </div>
          )}
          {authError && <div className="px-4 py-2 text-xs text-red-500">{authError}</div>}
        </SettingsSection>

        {/* Appearance */}
        <SettingsSection title="Appearance">
          <div className={rowClass}>
            <div>
              <p className={labelClass}>Base Theme</p>
            </div>
            <select
              value={settings.baseTheme}
              onChange={e => updateSettings({ baseTheme: e.target.value as BaseTheme })}
              className="text-sm rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-1"
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="high-contrast">High Contrast</option>
            </select>
          </div>

          <div className={rowClass}>
            <p className={labelClass}>Visual Theme</p>
            <select
              value={settings.visualTheme}
              onChange={e => updateSettings({ visualTheme: e.target.value as VisualTheme })}
              className="text-sm rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-1"
            >
              {(['classic','elegant','modern','nature','heritage','minimal'] as VisualTheme[]).map(t => (
                <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
              ))}
            </select>
          </div>

          <div className={rowClass}>
            <p className={labelClass}>Male color</p>
            <input type="color" value={settings.maleColor} onChange={e => updateSettings({ maleColor: e.target.value })} className="w-8 h-8 rounded border-0 cursor-pointer" />
          </div>
          <div className={rowClass}>
            <p className={labelClass}>Female color</p>
            <input type="color" value={settings.femaleColor} onChange={e => updateSettings({ femaleColor: e.target.value })} className="w-8 h-8 rounded border-0 cursor-pointer" />
          </div>
          <div className={rowClass}>
            <p className={labelClass}>Other / Unknown color</p>
            <input type="color" value={settings.otherColor} onChange={e => updateSettings({ otherColor: e.target.value })} className="w-8 h-8 rounded border-0 cursor-pointer" />
          </div>
        </SettingsSection>

        {/* Notifications */}
        <SettingsSection title="Notifications">
          <div className={rowClass}>
            <div>
              <p className={labelClass}>Birthday reminders</p>
            </div>
            <Toggle value={settings.birthdayReminders} onChange={v => updateSettings({ birthdayReminders: v })} />
          </div>
          <div className={rowClass}>
            <div>
              <p className={labelClass}>Death anniversary reminders</p>
            </div>
            <Toggle value={settings.deathAnniversaryReminders} onChange={v => updateSettings({ deathAnniversaryReminders: v })} />
          </div>
          <div className={rowClass}>
            <p className={labelClass}>Default timing</p>
            <select
              value={settings.defaultReminderTiming}
              onChange={e => updateSettings({ defaultReminderTiming: e.target.value as ReminderTiming })}
              className="text-sm rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-1"
            >
              <option value="same-day">On the day</option>
              <option value="1-day">1 day before</option>
              <option value="3-days">3 days before</option>
              <option value="7-days">7 days before</option>
            </select>
          </div>
          <div className={rowClass}>
            <div>
              <p className={labelClass}>Browser notifications</p>
              <p className={subLabelClass}>Required for push alerts</p>
            </div>
            <button onClick={handleEnableNotifications} className="text-sm text-blue-500 font-medium hover:underline">
              Enable
            </button>
          </div>
        </SettingsSection>

        {/* Data */}
        <SettingsSection title="Data & Backup">
          <div className={rowClass}>
            <div>
              <p className={labelClass}>Export backup</p>
              <p className={subLabelClass}>Download all family data as JSON</p>
            </div>
            <button onClick={handleExport} className="text-sm text-blue-500 font-medium hover:underline">
              {exportSuccess ? '✓ Exported' : 'Export'}
            </button>
          </div>
          <div className={rowClass}>
            <div>
              <p className={labelClass}>Import backup</p>
              <p className={subLabelClass}>Restore from a JSON backup file</p>
            </div>
            <label className="text-sm text-blue-500 font-medium hover:underline cursor-pointer">
              Import
              <input type="file" accept=".json" className="hidden" onChange={handleImport} />
            </label>
          </div>
          {importError && <div className="px-4 py-2 text-xs text-red-500">{importError}</div>}
        </SettingsSection>

        {/* Google Drive */}
        <SettingsSection title="Google Drive Backup">
          {!driveConfigured ? (
            <div className="px-4 py-3">
              <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
                Google Drive sync is not configured for this build. Set the
                <code className="mx-1 px-1 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-xs">VITE_GOOGLE_CLIENT_ID</code>
                environment variable to a Google OAuth client id to enable cloud backups.
              </p>
            </div>
          ) : (
            <>
              <div className={rowClass}>
                <div>
                  <p className={labelClass}>Google account</p>
                  <p className={subLabelClass}>
                    {driveConnected
                      ? backupInfo?.modifiedTime
                        ? `Last backup ${formatDateTime(backupInfo.modifiedTime)}`
                        : 'Connected'
                      : 'Not connected'}
                  </p>
                </div>
                {driveConnected ? (
                  <button onClick={handleDriveDisconnect} className="text-sm text-red-500 font-medium hover:underline">
                    Disconnect
                  </button>
                ) : (
                  <button
                    onClick={handleDriveConnect}
                    disabled={driveBusy !== ''}
                    className="text-sm text-blue-500 font-medium hover:underline disabled:opacity-50"
                  >
                    {driveBusy === 'connect' ? 'Connecting…' : 'Connect'}
                  </button>
                )}
              </div>

              <div className={rowClass}>
                <div>
                  <p className={labelClass}>Back up now</p>
                  <p className={subLabelClass}>Save all family data to your Drive app folder</p>
                </div>
                <button
                  onClick={handleDriveBackup}
                  disabled={driveBusy !== ''}
                  className="text-sm text-blue-500 font-medium hover:underline disabled:opacity-50"
                >
                  {driveBusy === 'backup' ? 'Backing up…' : 'Back up'}
                </button>
              </div>

              <div className={rowClass}>
                <div>
                  <p className={labelClass}>Restore from Drive</p>
                  <p className={subLabelClass}>Replace local data with the Drive backup</p>
                </div>
                <button
                  onClick={handleDriveRestore}
                  disabled={driveBusy !== ''}
                  className="text-sm text-blue-500 font-medium hover:underline disabled:opacity-50"
                >
                  {driveBusy === 'restore' ? 'Restoring…' : 'Restore'}
                </button>
              </div>

              {settings.lastSyncedAt && (
                <div className={rowClass}>
                  <p className={labelClass}>Last synced</p>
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
        <SettingsSection title="Privacy">
          <div className="px-4 py-3">
            <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
              Your family data is stored on this device only. No data is sent to any server unless you explicitly enable sharing or Google Drive sync.
            </p>
          </div>
        </SettingsSection>

        {/* About */}
        <SettingsSection title="About">
          <div className={rowClass}>
            <p className={labelClass}>Version</p>
            <span className="text-sm text-gray-400">1.0.0</span>
          </div>
          <div className={rowClass}>
            <p className={labelClass}>Storage</p>
            <span className="text-sm text-gray-400">Local device (IndexedDB)</span>
          </div>
        </SettingsSection>
      </div>
    </div>
  );
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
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
      className={`relative w-11 h-6 rounded-full transition-colors ${value ? 'bg-blue-500' : 'bg-gray-200 dark:bg-gray-600'}`}
      role="switch"
      aria-checked={value}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${value ? 'translate-x-5' : ''}`} />
    </button>
  );
}
