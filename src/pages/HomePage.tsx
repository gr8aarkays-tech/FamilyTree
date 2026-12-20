import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTree } from '../contexts/TreeContext';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n';
import { roleFor, canEdit, canManageSharing, ROLE_LABELS } from '../services/permissions';
import { getUpcomingReminders } from '../services/reminderEngine';
import { LanguageSelector } from '../components/LanguageSelector';

export default function HomePage() {
  const { trees, removeTree, allReminders, allPersons, allMembers } = useTree();
  const { user } = useAuth();
  const { t, formatDate } = useTranslation();
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  // Collect all reminders across all trees for the dashboard
  const upcoming = getUpcomingReminders(allReminders, allPersons, 7, t);

  return (
    <div className="flex-1 overflow-y-auto">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-700 px-4 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-gray-800 dark:text-white">{t('home.title')}</h1>
          <p className="text-xs text-gray-400 dark:text-gray-500">{t('home.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="md:hidden">
            <LanguageSelector variant="compact" />
          </div>
          <button
            onClick={() => navigate('/trees/new')}
            className="flex items-center gap-1.5 bg-brand-500 text-white px-3 py-2 rounded-xl text-sm font-medium hover:bg-brand-600 transition-colors"
            aria-label={t('treeForm.createTitle')}
          >
            {t('nav.newTree')}
          </button>
        </div>
      </div>

      <div className="p-4 space-y-6 max-w-2xl mx-auto">
        {/* Upcoming reminders */}
        {upcoming.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">{t('home.upcoming')}</h2>
            <div className="space-y-2">
              {upcoming.slice(0, 3).map(u => (
                <div key={u.reminder.id} className="flex items-center gap-3 bg-brand-50 dark:bg-brand-900/20 rounded-xl p-3">
                  <span className="text-2xl">{u.reminder.type === 'birthday' ? '🎂' : '🕯️'}</span>
                  <p className="text-sm text-gray-700 dark:text-gray-300">{u.label}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Family trees */}
        <section>
          <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">{t('home.myFamilyTrees')}</h2>

          {trees.length === 0 ? (
            <div className="text-center py-12 border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-2xl">
              <div className="text-5xl mb-3">🌳</div>
              <p className="text-gray-500 dark:text-gray-400 font-medium">{t('home.noTreesYet')}</p>
              <p className="text-sm text-gray-400 dark:text-gray-500 mt-1 mb-4">{t('home.startBuilding')}</p>
              <button
                onClick={() => navigate('/trees/new')}
                className="px-6 py-3 bg-brand-500 text-white rounded-xl font-medium hover:bg-brand-600 transition-colors"
              >
                {t('home.createMyTree')}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {trees.map(tree => {
                const myRole = roleFor(tree, allMembers, user);
                const memberCount = allMembers.filter(m => m.familyTreeId === tree.id).length;
                const shared = memberCount > 1;
                const showRole = Boolean(user) && myRole !== null && myRole !== 'owner';
                const roleLabel = myRole ? t(`share.${myRole}`) || ROLE_LABELS[myRole] : '';
                return (
                <div
                  key={tree.id}
                  className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-4 shadow-sm hover:shadow-md transition-shadow"
                >
                  {confirmDelete === tree.id ? (
                    <div className="space-y-3">
                      <p className="text-sm text-gray-700 dark:text-gray-300">{t('home.deleteTreePrompt', { name: tree.name })}</p>
                      <div className="flex gap-2">
                        <button onClick={() => setConfirmDelete(null)} className="flex-1 py-2 text-sm rounded-xl border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300">{t('common.cancel')}</button>
                        <button onClick={() => { removeTree(tree.id); setConfirmDelete(null); }} className="flex-1 py-2 text-sm rounded-xl bg-red-500 text-white hover:bg-red-600">{t('common.delete')}</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <button
                        className="flex-1 text-left"
                        onClick={() => navigate(`/trees/${tree.id}`)}
                        aria-label={t('home.openTree', { name: tree.name })}
                      >
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold text-gray-800 dark:text-white">{tree.name}</h3>
                          {showRole && myRole && (
                            <span className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-300">
                              {roleLabel}
                            </span>
                          )}
                        </div>
                        {tree.description && <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-1">{tree.description}</p>}
                        <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                          {t('home.updatedOn', { date: formatDate(tree.updatedAt) })}
                          {shared && <span> · {t('home.sharedWith', { count: memberCount })}</span>}
                        </p>
                      </button>
                      <div className="flex gap-1 shrink-0">
                        {canEdit(myRole) && (
                        <button
                          onClick={() => navigate(`/trees/${tree.id}/edit`)}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                          aria-label={t('treeView.treeSettings')}
                        >✏️</button>
                        )}
                        {canManageSharing(myRole) && (
                        <button
                          onClick={() => setConfirmDelete(tree.id)}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-500"
                          aria-label={t('common.delete')}
                        >🗑️</button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
