import { Fragment, useMemo, useState } from 'react';
import type { Person, Relationship, RelationshipType } from '../types';
import { useTranslation } from '../i18n';

interface AddRelativeWizardProps {
  currentPerson: Person;
  allPersons: Person[];
  relationships: Relationship[];
  onSaveNewPerson: (
    personData: Omit<Person, 'id' | 'createdAt' | 'updatedAt' | 'familyTreeId'>,
    relationship: { personAId: string; personBId: string; type: RelationshipType }
  ) => void;
  onLinkExisting: (
    existingPersonId: string,
    relationship: { personAId: string; personBId: string; type: RelationshipType }
  ) => void;
  onCancel: () => void;
}

type Step = 'choose-relation' | 'select-existing' | 'add-new';

type RelKind = 'parent' | 'child' | 'spouse' | 'sibling';

type RelOption = {
  id: string;
  labelKey: string;
  kind: RelKind;
};

const REL_OPTIONS: RelOption[] = [
  { id: 'father', labelKey: 'wizard.father', kind: 'parent' },
  { id: 'mother', labelKey: 'wizard.mother', kind: 'parent' },
  { id: 'son', labelKey: 'wizard.son', kind: 'child' },
  { id: 'daughter', labelKey: 'wizard.daughter', kind: 'child' },
  { id: 'spouse', labelKey: 'wizard.spousePartner', kind: 'spouse' },
  { id: 'sibling', labelKey: 'wizard.brotherSister', kind: 'sibling' },
];

export function AddRelativeWizard({
  currentPerson, allPersons, relationships, onSaveNewPerson, onLinkExisting, onCancel,
}: AddRelativeWizardProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>('choose-relation');
  const [selectedRel, setSelectedRel] = useState<RelOption | null>(null);
  const [existingId, setExistingId] = useState('');

  // A sibling is expressed by sharing a parent. Use the current person's first
  // existing parent; siblings can't be added until a parent exists.
  const sharedParentId = useMemo(
    () => relationships.find(r => r.type === 'parent-child' && r.personBId === currentPerson.id)?.personAId,
    [relationships, currentPerson.id]
  );

  // Simple new person fields (minimal)
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('other');
  const [dob, setDob] = useState('');

  function buildRelationship(otherPersonId: string): { personAId: string; personBId: string; type: RelationshipType } | null {
    if (!selectedRel) return null;
    switch (selectedRel.kind) {
      case 'spouse':
        return { personAId: currentPerson.id, personBId: otherPersonId, type: 'spouse' };
      case 'child':
        // current person is the parent of the other person
        return { personAId: currentPerson.id, personBId: otherPersonId, type: 'parent-child' };
      case 'parent':
        // the other person is the parent of the current person
        return { personAId: otherPersonId, personBId: currentPerson.id, type: 'parent-child' };
      case 'sibling':
        // the other person becomes a child of the shared parent
        if (!sharedParentId) return null;
        return { personAId: sharedParentId, personBId: otherPersonId, type: 'parent-child' };
    }
  }

  function handleSaveNew() {
    if (!firstName.trim() || !selectedRel) return;
    const rel = buildRelationship('__new__');
    if (!rel) return;
    onSaveNewPerson(
      { firstName: firstName.trim(), lastName: lastName.trim(), gender, dob: dob || undefined, isDeceased: false },
      { ...rel, personBId: rel.personAId === currentPerson.id ? '__new__' : rel.personBId }
    );
  }

  function handleLinkExisting() {
    if (!existingId || !selectedRel) return;
    const rel = buildRelationship(existingId);
    if (!rel) return;
    onLinkExisting(existingId, rel);
  }

  const inputClass = 'w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500';
  const labelClass = 'block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1';

  return (
    <div className="space-y-4">
      {/* Step indicator */}
      <div className="flex items-center gap-1 text-xs text-gray-400">
        {['choose-relation', step === 'select-existing' ? 'select-existing' : 'add-new'].map((s, i) => (
          <Fragment key={s}>
            <span className={step === s ? 'text-brand-500 font-medium' : ''}>{i + 1}</span>
            {i < 1 && <span>›</span>}
          </Fragment>
        ))}
      </div>

      {/* Step 1: choose relationship & whether new or existing */}
      {step === 'choose-relation' && (
        <div className="space-y-4">
          <div>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              {t('wizard.addRelationFor')} <strong>{currentPerson.firstName} {currentPerson.lastName}</strong>
            </p>
            <p className="text-xs text-gray-400 mt-1">{t('wizard.selectRelationType')}</p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {REL_OPTIONS.map(opt => {
              const disabled = opt.kind === 'sibling' && !sharedParentId;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setSelectedRel(opt)}
                  className={`py-3 px-3 rounded-xl border-2 text-sm transition-colors text-left font-medium ${
                    disabled
                      ? 'border-gray-100 dark:border-gray-700 text-gray-300 dark:text-gray-600 cursor-not-allowed'
                      : selectedRel?.id === opt.id
                      ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400'
                      : 'border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:border-brand-300 hover:bg-brand-50/50 dark:hover:bg-brand-900/10'
                  }`}
                >
                  {t(opt.labelKey)}
                </button>
              );
            })}
          </div>

          {!sharedParentId && (
            <p className="text-xs text-gray-400 dark:text-gray-500">
              {t('wizard.siblingTip', { name: currentPerson.firstName })}
            </p>
          )}

          {selectedRel && (
            <div className="pt-2 border-t border-gray-100 dark:border-gray-700 space-y-2">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{t('wizard.chooseSource')}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('add-new')}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-brand-500 text-white font-medium hover:bg-brand-600 text-sm transition-colors"
                >
                  {t('wizard.addNewPerson')}
                </button>
                {allPersons.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setStep('select-existing')}
                    className="flex-1 py-2.5 px-3 rounded-xl border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 font-medium hover:bg-gray-50 dark:hover:bg-gray-700 text-sm transition-colors"
                  >
                    {t('wizard.linkExisting')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 3a: select existing */}
      {step === 'select-existing' && (
        <div className="space-y-3">
          <p className="text-sm text-gray-600 dark:text-gray-300">{t('wizard.selectExistingPerson')}</p>
          <select
            className={inputClass}
            value={existingId}
            onChange={e => setExistingId(e.target.value)}
          >
            <option value="">{t('wizard.selectPersonPlaceholder')}</option>
            {allPersons
              .filter(p => p.id !== currentPerson.id)
              .map(p => (
                <option key={p.id} value={p.id}>{p.firstName} {p.lastName}</option>
              ))}
          </select>
          <div className="flex gap-3">
            <button onClick={() => setStep('choose-relation')} className="flex-1 py-3 rounded-xl border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 font-medium">{t('wizard.back')}</button>
            <button
              onClick={handleLinkExisting}
              disabled={!existingId}
              className="flex-1 py-3 rounded-xl bg-brand-500 text-white font-medium hover:bg-brand-600 disabled:opacity-50 transition-colors"
            >
              {t('wizard.link')}
            </button>
          </div>
        </div>
      )}

      {/* Step 3b: add new */}
      {step === 'add-new' && (
        <div className="space-y-3">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t('wizard.addingRelationOf', { relation: selectedRel ? t(selectedRel.labelKey) : '', name: currentPerson.firstName })}
          </p>
          <div>
            <label className={labelClass}>{t('person.firstName')} *</label>
            <input className={inputClass} value={firstName} onChange={e => setFirstName(e.target.value)} autoFocus />
          </div>
          <div>
            <label className={labelClass}>{t('person.lastName')}</label>
            <input className={inputClass} value={lastName} onChange={e => setLastName(e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>{t('person.gender')}</label>
            <div className="flex gap-2">
              {(['male', 'female', 'other'] as const).map(g => (
                <button key={g} type="button" onClick={() => setGender(g)}
                  className={`flex-1 py-2 rounded-lg text-sm border-2 transition-colors ${gender === g ? (g === 'male' ? 'bg-blue-500 border-blue-500 text-white' : g === 'female' ? 'bg-pink-500 border-pink-500 text-white' : 'bg-gray-500 border-gray-500 text-white') : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300'}`}>
                  {g === 'male' ? t('person.maleSymbol') : g === 'female' ? t('person.femaleSymbol') : t('person.otherSymbol')}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={labelClass}>{t('person.dob')}</label>
            <input type="date" className={inputClass} value={dob} onChange={e => setDob(e.target.value)} />
          </div>
          <div className="flex gap-3">
            <button onClick={() => setStep('choose-relation')} className="flex-1 py-3 rounded-xl border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 font-medium">{t('wizard.back')}</button>
            <button
              onClick={handleSaveNew}
              disabled={!firstName.trim()}
              className="flex-1 py-3 rounded-xl bg-brand-500 text-white font-medium hover:bg-brand-600 disabled:opacity-50 transition-colors"
            >
              {t('person.addPerson')}
            </button>
          </div>
        </div>
      )}

      <button onClick={onCancel} className="w-full text-sm text-gray-400 hover:underline">{t('common.cancel')}</button>
    </div>
  );
}
