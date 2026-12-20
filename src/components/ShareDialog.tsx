import { useState } from 'react';
import type { AuthUser, TreeMember, TreeRole } from '../types';
import { useTranslation } from '../i18n';

interface ShareDialogProps {
  treeName: string;
  members: TreeMember[];
  user: AuthUser | null;
  canManage: boolean;
  onInvite: (email: string, role: TreeRole) => Promise<string | undefined>;
  onChangeRole: (memberId: string, role: TreeRole) => void;
  onRemove: (memberId: string) => void;
  onClose: () => void;
}

const ROLES: TreeRole[] = ['viewer', 'editor', 'owner'];

export function ShareDialog({
  treeName, members, user, canManage, onInvite, onChangeRole, onRemove, onClose,
}: ShareDialogProps) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TreeRole>('viewer');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const owner = members.find(m => m.role === 'owner');

  const roleLabels: Record<TreeRole, string> = {
    owner: t('share.owner'),
    editor: t('share.editor'),
    viewer: t('share.viewer'),
  };

  const roleDescriptions: Record<TreeRole, string> = {
    owner: t('share.ownerDesc'),
    editor: t('share.editorDesc'),
    viewer: t('share.viewerDesc'),
  };

  async function handleInvite() {
    const address = email.trim();
    if (!address || !address.includes('@')) {
      setError(t('share.enterValidEmail'));
      return;
    }
    if (members.some(m => m.email.toLowerCase() === address.toLowerCase())) {
      setError(t('share.alreadyHasAccess'));
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const link = await onInvite(address, role);
      setEmail('');
      setMessage(link ? t('share.inviteSent') : t('share.memberAdded'));
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={t('treeView.shareTree')}>
      <div className="w-full max-w-md max-h-[85vh] flex flex-col bg-white dark:bg-gray-800 rounded-2xl shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-gray-800 dark:text-white">{t('share.shareTreeTitle', { name: treeName })}</h2>
            <p className="text-xs text-gray-400 dark:text-gray-500">
              {members.length === 1 ? t('share.personHasAccess') : t('share.peopleHaveAccess', { count: members.length })}
            </p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 text-xl flex items-center justify-center" aria-label={t('common.close')}>✕</button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {canManage && (
            <div className="p-4 border-b border-gray-100 dark:border-gray-700 space-y-2">
              {!user && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  {t('share.signInPrompt')}
                </p>
              )}
              <div className="flex gap-2">
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder={t('share.emailPlaceholder')}
                  className="flex-1 min-w-0 rounded-xl border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-800 dark:text-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
                <select
                  value={role}
                  onChange={e => setRole(e.target.value as TreeRole)}
                  className="shrink-0 rounded-xl border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-2 text-sm"
                  aria-label={t('share.role')}
                >
                  {ROLES.map(r => <option key={r} value={r}>{roleLabels[r]}</option>)}
                </select>
                <button
                  onClick={handleInvite}
                  disabled={busy || !user}
                  className="shrink-0 px-3 py-2 rounded-xl bg-brand-500 text-white text-sm font-medium hover:bg-brand-600 disabled:opacity-50"
                >
                  {busy ? '…' : t('share.invite')}
                </button>
              </div>
              <p className="text-xs text-gray-400 dark:text-gray-500">{roleDescriptions[role]}</p>
              {error && <p className="text-xs text-red-500">{error}</p>}
              {message && <p className="text-xs text-green-600 dark:text-green-400">{message}</p>}
            </div>
          )}

          <ul className="divide-y divide-gray-50 dark:divide-gray-700">
            {members.map(m => {
              const isYou = Boolean(user) && (m.userId === user!.id || m.email.toLowerCase() === user!.email.toLowerCase());
              return (
                <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="w-8 h-8 rounded-full bg-brand-100 dark:bg-brand-900 flex items-center justify-center text-xs font-bold text-brand-600 dark:text-brand-300 overflow-hidden shrink-0">
                    {m.picture
                      ? <img src={m.picture} alt="" className="w-full h-full object-cover" />
                      : m.email[0]?.toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-800 dark:text-gray-200 truncate">
                      {m.name || m.email}{isYou && <span className="text-gray-400">{t('share.you')}</span>}
                    </p>
                    {m.name && <p className="text-xs text-gray-400 dark:text-gray-500 truncate">{m.email}</p>}
                  </div>
                  {canManage && m.id !== owner?.id ? (
                    <>
                      <select
                        value={m.role}
                        onChange={e => onChangeRole(m.id, e.target.value as TreeRole)}
                        className="text-xs rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-1 py-1"
                        aria-label={`Role for ${m.email}`}
                      >
                        {ROLES.map(r => <option key={r} value={r}>{roleLabels[r]}</option>)}
                      </select>
                      <button
                        onClick={() => onRemove(m.id)}
                        className="text-xs text-red-500 font-medium hover:underline"
                      >
                        {t('share.remove')}
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-gray-400 dark:text-gray-500">{roleLabels[m.role]}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
