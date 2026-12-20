import { useNavigate } from 'react-router-dom';
import { useTree } from '../contexts/TreeContext';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n';
import { roleFor, ROLE_LABELS } from '../services/permissions';
import { LanguageSelector } from '../components/LanguageSelector';

export default function TreesListPage() {
  const { trees, allMembers } = useTree();
  const { user } = useAuth();
  const { t, formatDate } = useTranslation();
  const navigate = useNavigate();

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-700 px-4 py-3 flex items-center justify-between">
        <h1 className="text-lg font-bold text-gray-800 dark:text-white">{t('trees.title')}</h1>
        <div className="flex items-center gap-2">
          <div className="md:hidden">
            <LanguageSelector variant="compact" />
          </div>
          <button
            onClick={() => navigate('/trees/new')}
            className="flex items-center gap-1.5 bg-brand-500 text-white px-3 py-2 rounded-xl text-sm font-medium hover:bg-brand-600 transition-colors"
          >
            {t('nav.newTree')}
          </button>
        </div>
      </div>

      <div className="p-4 space-y-3 max-w-xl mx-auto">
        {trees.length === 0 ? (
          <div className="text-center py-16">
            <div className="text-5xl mb-3">🌳</div>
            <p className="text-gray-500 dark:text-gray-400">{t('trees.noTreesYet')}</p>
            <button onClick={() => navigate('/trees/new')} className="mt-4 px-6 py-3 bg-brand-500 text-white rounded-xl font-medium hover:bg-brand-600 transition-colors">
              {t('trees.createFirstTree')}
            </button>
          </div>
        ) : (
          trees.map(tree => {
            const myRole = roleFor(tree, allMembers, user);
            const memberCount = allMembers.filter(m => m.familyTreeId === tree.id).length;
            const shared = memberCount > 1;
            const showRole = Boolean(user) && myRole !== null && myRole !== 'owner';
            const roleLabel = myRole ? t(`share.${myRole}`) || ROLE_LABELS[myRole] : '';
            return (
              <button
                key={tree.id}
                className="w-full text-left bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-4 shadow-sm hover:shadow-md transition-shadow"
                onClick={() => navigate(`/trees/${tree.id}`)}
              >
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-gray-800 dark:text-white truncate">{tree.name}</h3>
                      {showRole && myRole && (
                        <span className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-300">
                          {roleLabel}
                        </span>
                      )}
                    </div>
                    {tree.description && <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-1">{tree.description}</p>}
                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                      {t('trees.updatedOn', { date: formatDate(tree.updatedAt) })}
                      {shared && <span> · {t('trees.sharedWith', { count: memberCount })}</span>}
                    </p>
                  </div>
                  <span className="text-gray-300 dark:text-gray-600 text-xl shrink-0">›</span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
