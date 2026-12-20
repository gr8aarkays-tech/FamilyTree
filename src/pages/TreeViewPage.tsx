import { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTree } from '../contexts/TreeContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n';
import { TreeVisualization } from '../components/TreeVisualization';
import { PersonDetailsPanel } from '../components/PersonDetailsPanel';
import { PersonForm } from '../components/PersonForm';
import { AddRelativeWizard } from '../components/AddRelativeWizard';
import { ShareDialog } from '../components/ShareDialog';
import { LanguageSelector } from '../components/LanguageSelector';
import { roleFor, canEdit, canManageSharing } from '../services/permissions';
import { buildShareBundle, buildShareUrl } from '../services/sharing';
import {
  isConfigured as isDriveConfigured,
  publishTree, grantAccess, revokeAccess, findSharedTree,
} from '../services/googleDrive';
import type { Person, RelationshipType, TreeRole, TreeViewMode } from '../types';

type SidePanel = 'none' | 'details' | 'add-person' | 'edit-person' | 'add-relative' | 'create-reminder';

export default function TreeViewPage() {
  const { treeId } = useParams<{ treeId: string }>();
  const navigate = useNavigate();
  const {
    currentTree, persons, relationships, reminders, members,
    loadTree, addPerson, updatePerson, removePerson,
    addRelationship, addReminder, setAnchor,
    inviteMember, changeMemberRole, removeMember,
  } = useTree();
  const { settings, updateSettings } = useSettings();
  const { user } = useAuth();
  const { t } = useTranslation();

  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [sidePanel, setSidePanel] = useState<SidePanel>('none');
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const viewModeOptions: { value: TreeViewMode; label: string }[] = useMemo(() => [
    { value: 'classic', label: t('treeView.modes.classic') },
    { value: 'horizontal', label: t('treeView.modes.horizontal') },
    { value: 'radial', label: t('treeView.modes.radial') },
    { value: 'ancestor', label: t('treeView.modes.ancestor') },
    { value: 'descendant', label: t('treeView.modes.descendant') },
    { value: 'compact', label: t('treeView.modes.compact') },
    { value: 'timeline', label: t('treeView.modes.timeline') },
    { value: 'relationship', label: t('treeView.modes.relationship') },
  ], [t]);

  useEffect(() => {
    if (treeId) loadTree(treeId);
  }, [treeId, loadTree]);

  const selectedPerson = persons.find(p => p.id === selectedPersonId) ?? null;

  const role = currentTree ? roleFor(currentTree, members, user) : null;
  const mayEdit = canEdit(role);
  const mayShare = canManageSharing(role);

  /** Publishes the current snapshot to Drive and grants the invitee access. */
  async function handleInvite(email: string, inviteRole: TreeRole): Promise<string | undefined> {
    if (!currentTree) throw new Error('No tree loaded');
    const member = await inviteMember(email, inviteRole);

    if (!isDriveConfigured() || !user) return undefined;

    // Stamp ownership onto the snapshot so recipients resolve their own role
    // from the members list rather than inheriting ownership.
    const snapshot = { ...currentTree, ownerId: user.id };
    const bundleMembers = members.filter(m => m.id !== member.id);
    const hasOwnerRow = bundleMembers.some(
      m => m.userId === user.id || (m.role === 'owner' && m.email.toLowerCase() === user.email.toLowerCase())
    );
    if (!hasOwnerRow) {
      bundleMembers.push({
        id: `owner-${user.id}`,
        familyTreeId: currentTree.id,
        userId: user.id,
        email: user.email,
        name: user.name,
        picture: user.picture,
        role: 'owner',
        invitedAt: new Date().toISOString(),
      });
    }
    bundleMembers.push(member);

    const bundle = buildShareBundle(snapshot, persons, relationships, reminders, bundleMembers);
    const file = await publishTree(currentTree.id, currentTree.name, JSON.stringify(bundle));
    await grantAccess(file.id, email, inviteRole === 'viewer' ? 'reader' : 'writer');
    return buildShareUrl(file.id);
  }

  async function handleRemoveMember(memberId: string) {
    const member = members.find(m => m.id === memberId);
    await removeMember(memberId);
    // Best-effort: revoke the Drive permission as well so the link stops working.
    if (member && currentTree && isDriveConfigured()) {
      try {
        const file = await findSharedTree(currentTree.id);
        if (file) await revokeAccess(file.id, member.email);
      } catch {
        /* permission may already be gone — ignore */
      }
    }
  }

  const handlePersonClick = useCallback((personId: string) => {
    setSelectedPersonId(personId);
    setSidePanel('details');
  }, []);

  async function handleAddPerson(data: Omit<Person, 'id' | 'createdAt' | 'updatedAt' | 'familyTreeId'>) {
    if (!treeId) return;
    await addPerson({ ...data, familyTreeId: treeId });
    setSidePanel('none');
  }

  async function handleEditPerson(data: Omit<Person, 'id' | 'createdAt' | 'updatedAt' | 'familyTreeId'>) {
    if (!editingPerson) return;
    await updatePerson({ ...editingPerson, ...data });
    setEditingPerson(null);
    setSidePanel(selectedPersonId ? 'details' : 'none');
  }

  async function handleDeletePerson() {
    if (!selectedPersonId) return;
    await removePerson(selectedPersonId);
    setSelectedPersonId(null);
    setSidePanel('none');
  }

  async function handleAddRelativeWizard(
    personData: Omit<Person, 'id' | 'createdAt' | 'updatedAt' | 'familyTreeId'>,
    relData: { personAId: string; personBId: string; type: RelationshipType }
  ) {
    if (!treeId) return;
    const newPerson = await addPerson({ ...personData, familyTreeId: treeId });
    // Replace placeholder '__new__' with actual id
    const finalRelData = {
      ...relData,
      personAId: relData.personAId === '__new__' ? newPerson.id : relData.personAId,
      personBId: relData.personBId === '__new__' ? newPerson.id : relData.personBId,
      familyTreeId: treeId,
    };
    await addRelationship(finalRelData);
    setSidePanel('details');
  }

  async function handleLinkExisting(_existingId: string, relData: { personAId: string; personBId: string; type: RelationshipType }) {
    if (!treeId) return;
    await addRelationship({ ...relData, familyTreeId: treeId });
    setSidePanel('details');
  }

  const filteredPersons = search
    ? persons.filter(p =>
        `${p.firstName} ${p.lastName}`.toLowerCase().includes(search.toLowerCase()) ||
        p.email?.toLowerCase().includes(search.toLowerCase()) ||
        p.phone?.includes(search)
      )
    : [];

  if (!currentTree) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="animate-pulse text-gray-400">{t('common.loading')}</div>
      </div>
    );
  }

  if (role === null) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="text-center max-w-sm space-y-3">
          <div className="text-5xl">🔒</div>
          <h1 className="text-lg font-bold text-gray-800 dark:text-white">{t('treeView.noAccessTitle')}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t('treeView.noAccessMessage', { name: currentTree.name })}
          </p>
          <button onClick={() => navigate('/')} className="text-sm text-brand-500 font-medium hover:underline">
            {t('treeView.backToHome')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Top bar */}
      <div className="bg-paper dark:bg-gray-900 border-b border-paper-dark dark:border-gray-700 px-3 py-2 flex items-center gap-2 shrink-0">
        <button onClick={() => navigate('/')} className="text-brand-800 dark:text-gray-200 w-9 h-9 rounded-full border border-brand-100 dark:border-gray-600 hover:bg-brand-50 dark:hover:bg-gray-700 flex items-center justify-center text-lg" aria-label={t('common.back')}>←</button>

        <div className="flex-1 min-w-0"><h1 className="font-bold text-brand-800 dark:text-white text-sm truncate uppercase tracking-wide">{currentTree.name}</h1><p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">{t('treeView.peopleCount', { count: persons.length })}</p></div>

        <select
          value={settings.treeViewMode}
          onChange={e => updateSettings({ treeViewMode: e.target.value as TreeViewMode })}
          className="shrink-0 text-xs font-medium rounded-full border border-brand-200 dark:border-gray-600 bg-brand-50 dark:bg-gray-700 text-brand-800 dark:text-gray-300 px-2.5 py-1.5 max-w-[6.5rem]"
          aria-label={t('treeView.treeViewMode')}
          title={t('treeView.treeViewMode')}
        >
          {viewModeOptions.map(o => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>

        <LanguageSelector variant="compact" className="max-md:hidden" />

        <button onClick={() => setSearchOpen(!searchOpen)} className="w-9 h-9 rounded-full border border-brand-100 dark:border-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-brand-50 dark:hover:bg-gray-700" aria-label={t('treeView.search')} title={t('treeView.search')}>🔍</button>
        {mayShare && (
          <button onClick={() => setShareOpen(true)} className="w-9 h-9 rounded-full border border-brand-100 dark:border-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-brand-50 dark:hover:bg-gray-700" aria-label={t('treeView.shareTree')} title={t('treeView.shareTree')}>👥</button>
        )}
        {mayEdit && (
          <button onClick={() => navigate(`/trees/${treeId}/edit`)} className="w-9 h-9 rounded-full border border-brand-100 dark:border-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-brand-50 dark:hover:bg-gray-700" aria-label={t('treeView.treeSettings')} title={t('treeView.treeSettings')}>⚙️</button>
        )}
      </div>

      {/* Search bar */}
      {searchOpen && (
        <div className="bg-white dark:bg-gray-900 px-4 py-2 border-b border-gray-100 dark:border-gray-700">
          <input
            className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 text-gray-800 dark:text-white px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            placeholder={t('treeView.searchPlaceholder')}
            value={search}
            onChange={e => setSearch(e.target.value)}
            autoFocus
          />
          {search && filteredPersons.length > 0 && (
            <div className="mt-2 rounded-xl border border-gray-100 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg max-h-48 overflow-y-auto">
              {filteredPersons.map(p => (
                <button
                  key={p.id}
                  className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-700 text-left"
                  onClick={() => { handlePersonClick(p.id); setSearch(''); setSearchOpen(false); }}
                >
                  <div className="w-7 h-7 rounded-full bg-brand-100 dark:bg-brand-900 flex items-center justify-center text-xs text-brand-600 dark:text-brand-300 font-bold">{p.firstName[0]}</div>
                  <span className="text-sm text-gray-700 dark:text-gray-300">{p.firstName} {p.lastName}</span>
                </button>
              ))}
            </div>
          )}
          {search && filteredPersons.length === 0 && (
            <p className="text-xs text-gray-400 mt-2 px-1">{t('treeView.noResultsFor', { query: search })}</p>
          )}
        </div>
      )}

      {/* Main content: tree + side panel */}
      <div className="flex-1 flex overflow-hidden">
        {/* Tree visualization */}
        <div className={`flex-1 flex flex-col overflow-hidden ${sidePanel !== 'none' ? 'hidden md:flex' : ''}`}>
          <TreeVisualization
            persons={persons}
            relationships={relationships}
            anchorPersonId={currentTree.anchorPersonId}
            selectedPersonId={selectedPersonId ?? undefined}
            exportName={currentTree.name}
            onPersonClick={handlePersonClick}
            onAddPerson={mayEdit && sidePanel === 'none' ? () => setSidePanel('add-person') : undefined}
          />
        </div>

        {/* Side panel */}
        {sidePanel !== 'none' && (
          <div className="w-full md:w-80 lg:w-96 flex flex-col border-l border-gray-100 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden shrink-0">
            {sidePanel === 'details' && selectedPerson && (
              <PersonDetailsPanel
                person={selectedPerson}
                persons={persons}
                relationships={relationships}
                reminders={reminders}
                anchorPersonId={currentTree.anchorPersonId}
                isAnchor={currentTree.anchorPersonId === selectedPerson.id}
                canEdit={mayEdit}
                onEdit={() => { setEditingPerson(selectedPerson); setSidePanel('edit-person'); }}
                onDelete={handleDeletePerson}
                onSetAnchor={() => { setAnchor(selectedPerson.id); }}
                onAddRelative={() => setSidePanel('add-relative')}
                onCreateReminder={() => setSidePanel('create-reminder')}
                onClose={() => { setSidePanel('none'); setSelectedPersonId(null); }}
                onViewOnTree={() => setSidePanel('none')}
              />
            )}

            {sidePanel === 'add-person' && (
              <div className="flex flex-col h-full overflow-y-auto">
                <div className="p-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between sticky top-0 bg-white dark:bg-gray-800">
                  <h2 className="font-semibold text-gray-800 dark:text-white">{t('treeView.addPerson')}</h2>
                  <button onClick={() => setSidePanel('none')} className="w-8 h-8 rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 text-xl flex items-center justify-center" aria-label={t('common.close')}>✕</button>
                </div>
                <div className="p-4 overflow-y-auto flex-1">
                  <PersonForm onSave={handleAddPerson} onCancel={() => setSidePanel('none')} />
                </div>
              </div>
            )}

            {sidePanel === 'edit-person' && editingPerson && (
              <div className="flex flex-col h-full overflow-y-auto">
                <div className="p-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between sticky top-0 bg-white dark:bg-gray-800">
                  <h2 className="font-semibold text-gray-800 dark:text-white">{t('treeView.editPerson')}</h2>
                  <button onClick={() => setSidePanel('details')} className="w-8 h-8 rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 text-xl flex items-center justify-center" aria-label={t('common.close')}>✕</button>
                </div>
                <div className="p-4 overflow-y-auto flex-1">
                  <PersonForm initial={editingPerson} onSave={handleEditPerson} onCancel={() => setSidePanel('details')} />
                </div>
              </div>
            )}

            {sidePanel === 'add-relative' && selectedPerson && (
              <div className="flex flex-col h-full overflow-y-auto">
                <div className="p-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between sticky top-0 bg-white dark:bg-gray-800">
                  <h2 className="font-semibold text-gray-800 dark:text-white">{t('treeView.addRelation')}</h2>
                  <button onClick={() => setSidePanel('details')} className="w-8 h-8 rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 text-xl flex items-center justify-center" aria-label={t('common.close')}>✕</button>
                </div>
                <div className="p-4 overflow-y-auto flex-1">
                  <AddRelativeWizard
                    currentPerson={selectedPerson}
                    allPersons={persons}
                    relationships={relationships}
                    onSaveNewPerson={handleAddRelativeWizard}
                    onLinkExisting={handleLinkExisting}
                    onCancel={() => setSidePanel('details')}
                  />
                </div>
              </div>
            )}

            {sidePanel === 'create-reminder' && selectedPerson && (
              <CreateReminderPanel
                person={selectedPerson}
                treeId={treeId!}
                onSave={async (type, timing) => {
                  await addReminder({ familyTreeId: treeId!, personId: selectedPerson.id, type, timing, enabled: true });
                  setSidePanel('details');
                }}
                onClose={() => setSidePanel('details')}
              />
            )}
          </div>
        )}
      </div>

      {shareOpen && (
        <ShareDialog
          treeName={currentTree.name}
          members={members}
          user={user}
          canManage={mayShare}
          onInvite={handleInvite}
          onChangeRole={changeMemberRole}
          onRemove={handleRemoveMember}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}

function CreateReminderPanel({ person, treeId: _treeId, onSave, onClose }: {
  person: Person;
  treeId: string;
  onSave: (type: 'birthday' | 'death-anniversary', timing: 'same-day' | '1-day' | '3-days' | '7-days') => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [type, setType] = useState<'birthday' | 'death-anniversary'>('birthday');
  const [timing, setTiming] = useState<'same-day' | '1-day' | '3-days' | '7-days'>('same-day');

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between sticky top-0 bg-white dark:bg-gray-800">
        <h2 className="font-semibold text-gray-800 dark:text-white">{t('reminders.createReminderTitle')}</h2>
        <button onClick={onClose} className="w-8 h-8 rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 text-xl flex items-center justify-center" aria-label={t('common.close')}>✕</button>
      </div>
      <div className="p-4 space-y-4">
        <p className="text-sm text-gray-600 dark:text-gray-300">{t('reminders.forPerson', { name: `${person.firstName} ${person.lastName}`.trim() })}</p>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{t('reminders.reminderType')}</label>
          <div className="flex gap-2">
            <button onClick={() => setType('birthday')} className={`flex-1 py-3 rounded-xl text-sm font-medium border-2 transition-colors ${type === 'birthday' ? 'bg-brand-500 border-brand-500 text-white' : 'border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300'}`}>
              🎂 {t('reminders.birthday')}
            </button>
            <button onClick={() => setType('death-anniversary')} className={`flex-1 py-3 rounded-xl text-sm font-medium border-2 transition-colors ${type === 'death-anniversary' ? 'bg-gray-600 border-gray-600 text-white' : 'border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300'}`}>
              🕯️ {t('reminders.deathAnniversary')}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{t('reminders.remindMe')}</label>
          {(['same-day', '1-day', '3-days', '7-days'] as const).map(timingOpt => (
            <button key={timingOpt} onClick={() => setTiming(timingOpt)} className={`w-full text-left px-4 py-3 rounded-xl mb-1 text-sm transition-colors ${timing === timingOpt ? 'bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400 font-medium' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
              {timingOpt === 'same-day' ? t('reminders.onTheDay') : timingOpt === '1-day' ? t('reminders.oneDayBefore') : timingOpt === '3-days' ? t('reminders.threeDaysBefore') : t('reminders.sevenDaysBefore')}
            </button>
          ))}
        </div>

        <button onClick={() => onSave(type, timing)} className="w-full py-3 rounded-xl bg-brand-500 text-white font-medium hover:bg-brand-600 transition-colors">
          {t('reminders.saveReminder')}
        </button>
      </div>
    </div>
  );
}
