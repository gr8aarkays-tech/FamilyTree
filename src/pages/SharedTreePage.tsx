import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTree } from '../contexts/TreeContext';
import { useTranslation } from '../i18n';
import {
  isConfigured as isDriveConfigured,
  downloadSharedTree,
} from '../services/googleDrive';
import { parseShareBundle } from '../services/sharing';
import {
  saveTree, savePerson, saveRelationship, saveReminder, saveMember,
} from '../services/db';

type Status = 'idle' | 'loading' | 'importing' | 'done' | 'error';

/**
 * Opens a shared tree snapshot published to Drive by another account.
 * The recipient must be signed in and have been granted access to the file.
 */
export default function SharedTreePage() {
  const { fileId } = useParams<{ fileId: string }>();
  const navigate = useNavigate();
  const { user, signIn, configured: authConfigured } = useAuth();
  const { refreshTrees, loadTree } = useTree();
  const { t } = useTranslation();

  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!fileId || !user || status !== 'idle') return;
    let cancelled = false;

    (async () => {
      setStatus('loading');
      try {
        const json = await downloadSharedTree(fileId);
        if (cancelled) return;
        const bundle = parseShareBundle(json);

        setStatus('importing');
        await saveTree(bundle.tree);
        await Promise.all(bundle.persons.map(p => savePerson(p)));
        await Promise.all(bundle.relationships.map(r => saveRelationship(r)));
        await Promise.all(bundle.reminders.map(r => saveReminder(r)));
        await Promise.all(bundle.members.map(m => saveMember(m)));
        await refreshTrees();
        await loadTree(bundle.tree.id);
        if (cancelled) return;
        setStatus('done');
        navigate(`/trees/${bundle.tree.id}`);
      } catch (e) {
        if (cancelled) return;
        setStatus('error');
        setError(e instanceof Error ? e.message : 'Could not open the shared tree');
      }
    })();

    return () => { cancelled = true; };
  }, [fileId, user, status, refreshTrees, loadTree, navigate]);

  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <div className="w-full max-w-sm text-center space-y-4">
        <div className="text-5xl">🔗</div>
        <h1 className="text-lg font-bold text-gray-800 dark:text-white">{t('sharedTree.title')}</h1>

        {!isDriveConfigured() || !authConfigured ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t('sharedTree.driveNotConfigured')}
          </p>
        ) : !user ? (
          <>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t('sharedTree.signInPrompt')}
            </p>
            <button
              onClick={() => signIn().catch(e => setError(e instanceof Error ? e.message : 'Sign-in failed'))}
              className="px-5 py-3 rounded-xl bg-brand-500 text-white font-medium hover:bg-brand-600"
            >
              {t('sharedTree.signInWithGoogle')}
            </button>
            {error && <p className="text-xs text-red-500">{error}</p>}
          </>
        ) : status === 'error' ? (
          <>
            <p className="text-sm text-red-500">{error}</p>
            <button onClick={() => navigate('/')} className="text-sm text-brand-500 font-medium hover:underline">
              {t('sharedTree.backToHome')}
            </button>
          </>
        ) : (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {status === 'loading' ? t('sharedTree.downloading')
              : status === 'importing' ? t('sharedTree.importing')
              : t('sharedTree.saving')}
          </p>
        )}
      </div>
    </div>
  );
}
