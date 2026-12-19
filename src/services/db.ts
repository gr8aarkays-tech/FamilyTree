/**
 * IndexedDB wrapper using the idb library.
 * All family-tree data is stored locally first.
 */
import { openDB } from 'idb';
import type { IDBPDatabase } from 'idb';
import type { Person, Relationship, FamilyTree, Reminder, AppSettings, TreeMember } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { v4 as uuidv4 } from 'uuid';

const DB_NAME = 'family-tree-db';
const DB_VERSION = 2;

type FamilyTreeDB = {
  familyTrees: {
    key: string;
    value: FamilyTree;
    indexes: { 'by-owner': string };
  };
  persons: {
    key: string;
    value: Person;
    indexes: { 'by-tree': string };
  };
  relationships: {
    key: string;
    value: Relationship;
    indexes: { 'by-tree': string };
  };
  reminders: {
    key: string;
    value: Reminder;
    indexes: { 'by-tree': string; 'by-person': string };
  };
  members: {
    key: string;
    value: TreeMember;
    indexes: { 'by-tree': string };
  };
  settings: {
    key: string;
    value: AppSettings & { id: string };
  };
};

let _db: IDBPDatabase<FamilyTreeDB> | null = null;

async function getDb(): Promise<IDBPDatabase<FamilyTreeDB>> {
  if (_db) return _db;
  _db = await openDB<FamilyTreeDB>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        // FamilyTrees
        const treesStore = db.createObjectStore('familyTrees', { keyPath: 'id' });
        treesStore.createIndex('by-owner', 'ownerId');

        // Persons
        const personsStore = db.createObjectStore('persons', { keyPath: 'id' });
        personsStore.createIndex('by-tree', 'familyTreeId');

        // Relationships
        const relStore = db.createObjectStore('relationships', { keyPath: 'id' });
        relStore.createIndex('by-tree', 'familyTreeId');

        // Reminders
        const remStore = db.createObjectStore('reminders', { keyPath: 'id' });
        remStore.createIndex('by-tree', 'familyTreeId');
        remStore.createIndex('by-person', 'personId');

        // Settings (single record, key = 'app')
        db.createObjectStore('settings', { keyPath: 'id' });
      }

      if (oldVersion < 2) {
        // Tree members — role-based sharing
        const membersStore = db.createObjectStore('members', { keyPath: 'id' });
        membersStore.createIndex('by-tree', 'familyTreeId');
      }
    },
  });
  return _db;
}

// ─── FamilyTree CRUD ─────────────────────────────────────────────────────────

export async function getAllTrees(): Promise<FamilyTree[]> {
  const db = await getDb();
  return db.getAll('familyTrees');
}

export async function getTree(id: string): Promise<FamilyTree | undefined> {
  const db = await getDb();
  return db.get('familyTrees', id);
}

export async function saveTree(tree: Omit<FamilyTree, 'id' | 'createdAt' | 'updatedAt'> & Partial<Pick<FamilyTree, 'id' | 'createdAt' | 'updatedAt'>>): Promise<FamilyTree> {
  const db = await getDb();
  const now = new Date().toISOString();
  const record: FamilyTree = {
    id: tree.id ?? uuidv4(),
    createdAt: tree.createdAt ?? now,
    updatedAt: now,
    ownerId: tree.ownerId ?? 'local',
    name: tree.name,
    description: tree.description,
    anchorPersonId: tree.anchorPersonId,
  };
  await db.put('familyTrees', record);
  return record;
}

export async function deleteTree(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['familyTrees', 'persons', 'relationships', 'reminders', 'members'], 'readwrite');
  await Promise.all([
    tx.objectStore('familyTrees').delete(id),
    (async () => {
      const persons = await tx.objectStore('persons').index('by-tree').getAllKeys(id);
      await Promise.all(persons.map(k => tx.objectStore('persons').delete(k)));
    })(),
    (async () => {
      const rels = await tx.objectStore('relationships').index('by-tree').getAllKeys(id);
      await Promise.all(rels.map(k => tx.objectStore('relationships').delete(k)));
    })(),
    (async () => {
      const rems = await tx.objectStore('reminders').index('by-tree').getAllKeys(id);
      await Promise.all(rems.map(k => tx.objectStore('reminders').delete(k)));
    })(),
    (async () => {
      const memberKeys = await tx.objectStore('members').index('by-tree').getAllKeys(id);
      await Promise.all(memberKeys.map(k => tx.objectStore('members').delete(k)));
    })(),
  ]);
  await tx.done;
}

// ─── Person CRUD ─────────────────────────────────────────────────────────────

export async function getPersonsByTree(treeId: string): Promise<Person[]> {
  const db = await getDb();
  return db.getAllFromIndex('persons', 'by-tree', treeId);
}

export async function getAllPersons(): Promise<Person[]> {
  const db = await getDb();
  return db.getAll('persons');
}

export async function getPerson(id: string): Promise<Person | undefined> {
  const db = await getDb();
  return db.get('persons', id);
}

export async function savePerson(person: Omit<Person, 'id' | 'createdAt' | 'updatedAt'> & Partial<Pick<Person, 'id' | 'createdAt' | 'updatedAt'>>): Promise<Person> {
  const db = await getDb();
  const now = new Date().toISOString();
  const record: Person = {
    id: person.id ?? uuidv4(),
    createdAt: person.createdAt ?? now,
    updatedAt: now,
    familyTreeId: person.familyTreeId,
    firstName: person.firstName,
    lastName: person.lastName,
    gender: person.gender,
    dob: person.dob,
    dod: person.dod,
    isDeceased: person.isDeceased,
    phone: person.phone,
    email: person.email,
    photo: person.photo,
    notes: person.notes,
  };
  await db.put('persons', record);
  return record;
}

export async function deletePerson(id: string, treeId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['persons', 'relationships', 'reminders'], 'readwrite');
  await tx.objectStore('persons').delete(id);
  const rels = await tx.objectStore('relationships').index('by-tree').getAll(treeId);
  await Promise.all(
    rels.filter(r => r.personAId === id || r.personBId === id)
      .map(r => tx.objectStore('relationships').delete(r.id))
  );
  const rems = await tx.objectStore('reminders').index('by-person').getAllKeys(id);
  await Promise.all(rems.map(k => tx.objectStore('reminders').delete(k)));
  await tx.done;
}

// ─── Relationship CRUD ───────────────────────────────────────────────────────

export async function getRelationshipsByTree(treeId: string): Promise<Relationship[]> {
  const db = await getDb();
  return db.getAllFromIndex('relationships', 'by-tree', treeId);
}

export async function saveRelationship(rel: Omit<Relationship, 'id' | 'createdAt' | 'updatedAt'> & Partial<Pick<Relationship, 'id' | 'createdAt' | 'updatedAt'>>): Promise<Relationship> {
  const db = await getDb();
  const now = new Date().toISOString();
  const record: Relationship = {
    id: rel.id ?? uuidv4(),
    createdAt: rel.createdAt ?? now,
    updatedAt: now,
    familyTreeId: rel.familyTreeId,
    personAId: rel.personAId,
    personBId: rel.personBId,
    type: rel.type,
  };
  await db.put('relationships', record);
  return record;
}

export async function deleteRelationship(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('relationships', id);
}

// ─── Reminder CRUD ───────────────────────────────────────────────────────────

export async function getRemindersByTree(treeId: string): Promise<Reminder[]> {
  const db = await getDb();
  return db.getAllFromIndex('reminders', 'by-tree', treeId);
}

export async function getAllReminders(): Promise<Reminder[]> {
  const db = await getDb();
  return db.getAll('reminders');
}

export async function getRemindersByPerson(personId: string): Promise<Reminder[]> {
  const db = await getDb();
  return db.getAllFromIndex('reminders', 'by-person', personId);
}

export async function saveReminder(rem: Omit<Reminder, 'id' | 'createdAt'> & Partial<Pick<Reminder, 'id' | 'createdAt'>>): Promise<Reminder> {
  const db = await getDb();
  const record: Reminder = {
    id: rem.id ?? uuidv4(),
    createdAt: rem.createdAt ?? new Date().toISOString(),
    familyTreeId: rem.familyTreeId,
    personId: rem.personId,
    type: rem.type,
    timing: rem.timing,
    enabled: rem.enabled,
  };
  await db.put('reminders', record);
  return record;
}

export async function deleteReminder(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('reminders', id);
}

// ─── Tree member CRUD ────────────────────────────────────────────────────────

export async function getMembersByTree(treeId: string): Promise<TreeMember[]> {
  const db = await getDb();
  return db.getAllFromIndex('members', 'by-tree', treeId);
}

export async function getAllMembers(): Promise<TreeMember[]> {
  const db = await getDb();
  return db.getAll('members');
}

export async function saveMember(member: Omit<TreeMember, 'id' | 'invitedAt'> & Partial<Pick<TreeMember, 'id' | 'invitedAt'>>): Promise<TreeMember> {
  const db = await getDb();
  const record: TreeMember = {
    id: member.id ?? uuidv4(),
    invitedAt: member.invitedAt ?? new Date().toISOString(),
    familyTreeId: member.familyTreeId,
    userId: member.userId,
    email: member.email,
    name: member.name,
    picture: member.picture,
    role: member.role,
    invitedBy: member.invitedBy,
  };
  await db.put('members', record);
  return record;
}

export async function deleteMember(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('members', id);
}

// ─── Settings ────────────────────────────────────────────────────────────────

export async function getSettings(): Promise<AppSettings> {
  const db = await getDb();
  const row = await db.get('settings', 'app');
  if (!row) return { ...DEFAULT_SETTINGS };
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id: _id, ...rest } = row;
  return rest as AppSettings;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDb();
  await db.put('settings', { ...settings, id: 'app' });
}

// ─── Backup / Restore & Validation ───────────────────────────────────────────

export interface BackupData {
  version: number;
  exportedAt: string;
  trees: FamilyTree[];
  persons: Person[];
  relationships: Relationship[];
  reminders: Reminder[];
  members: TreeMember[];
  settings: AppSettings;
}

function isSafeString(val: unknown, maxLen = 1000): val is string {
  return typeof val === 'string' && val.length <= maxLen;
}

function isValidIsoDate(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  return !isNaN(Date.parse(val));
}

export function validateBackupData(raw: unknown): BackupData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid backup format: root must be an object.');
  }

  const keys = Object.keys(raw);
  if (keys.includes('__proto__') || keys.includes('constructor') || keys.includes('prototype')) {
    throw new Error('Malformed backup file: prototype pollution attempt detected.');
  }

  const obj = raw as Record<string, unknown>;
  const version = typeof obj.version === 'number' && obj.version > 0 ? obj.version : 1;
  const exportedAt = isValidIsoDate(obj.exportedAt) ? (obj.exportedAt as string) : new Date().toISOString();

  if (!Array.isArray(obj.trees)) throw new Error('Invalid backup file: "trees" must be an array.');
  if (!Array.isArray(obj.persons)) throw new Error('Invalid backup file: "persons" must be an array.');
  if (!Array.isArray(obj.relationships)) throw new Error('Invalid backup file: "relationships" must be an array.');
  if (!Array.isArray(obj.reminders)) throw new Error('Invalid backup file: "reminders" must be an array.');

  const trees: FamilyTree[] = obj.trees.map((t, i) => {
    if (!t || typeof t !== 'object') throw new Error(`Invalid tree record at index ${i}`);
    const rec = t as Record<string, unknown>;
    if (!isSafeString(rec.id, 100)) throw new Error(`Invalid or missing tree id at index ${i}`);
    if (!isSafeString(rec.name, 100) || rec.name.trim().length === 0) throw new Error(`Invalid tree name at index ${i}`);
    return {
      id: rec.id as string,
      ownerId: isSafeString(rec.ownerId, 100) ? (rec.ownerId as string) : 'local',
      name: (rec.name as string).trim(),
      description: isSafeString(rec.description, 1000) ? (rec.description as string) : undefined,
      createdAt: isValidIsoDate(rec.createdAt) ? (rec.createdAt as string) : new Date().toISOString(),
      updatedAt: isValidIsoDate(rec.updatedAt) ? (rec.updatedAt as string) : new Date().toISOString(),
      anchorPersonId: isSafeString(rec.anchorPersonId, 100) ? (rec.anchorPersonId as string) : undefined,
    };
  });

  const validGenders = new Set(['male', 'female', 'other']);
  const persons: Person[] = obj.persons.map((p, i) => {
    if (!p || typeof p !== 'object') throw new Error(`Invalid person record at index ${i}`);
    const rec = p as Record<string, unknown>;
    if (!isSafeString(rec.id, 100)) throw new Error(`Invalid person id at index ${i}`);
    if (!isSafeString(rec.familyTreeId, 100)) throw new Error(`Invalid person familyTreeId at index ${i}`);
    if (!isSafeString(rec.firstName, 100) || rec.firstName.trim().length === 0) throw new Error(`Missing firstName at person index ${i}`);
    if (!isSafeString(rec.lastName, 100)) throw new Error(`Missing lastName at person index ${i}`);
    const gender = typeof rec.gender === 'string' && validGenders.has(rec.gender) ? (rec.gender as Person['gender']) : 'other';

    return {
      id: rec.id as string,
      familyTreeId: rec.familyTreeId as string,
      firstName: (rec.firstName as string).trim(),
      lastName: (rec.lastName as string).trim(),
      gender,
      dob: isSafeString(rec.dob, 30) ? (rec.dob as string) : undefined,
      dod: isSafeString(rec.dod, 30) ? (rec.dod as string) : undefined,
      isDeceased: Boolean(rec.isDeceased),
      phone: isSafeString(rec.phone, 30) ? (rec.phone as string) : undefined,
      email: isSafeString(rec.email, 120) ? (rec.email as string) : undefined,
      photo: isSafeString(rec.photo, 2000000) && (rec.photo as string).startsWith('data:image/') ? (rec.photo as string) : undefined,
      notes: isSafeString(rec.notes, 10000) ? (rec.notes as string) : undefined,
      createdAt: isValidIsoDate(rec.createdAt) ? (rec.createdAt as string) : new Date().toISOString(),
      updatedAt: isValidIsoDate(rec.updatedAt) ? (rec.updatedAt as string) : new Date().toISOString(),
    };
  });

  const validRelTypes = new Set(['parent-child', 'spouse']);
  const relationships: Relationship[] = obj.relationships.map((r, i) => {
    if (!r || typeof r !== 'object') throw new Error(`Invalid relationship record at index ${i}`);
    const rec = r as Record<string, unknown>;
    if (!isSafeString(rec.id, 100) || !isSafeString(rec.familyTreeId, 100) || !isSafeString(rec.personAId, 100) || !isSafeString(rec.personBId, 100)) {
      throw new Error(`Invalid IDs in relationship record at index ${i}`);
    }
    const type = typeof rec.type === 'string' && validRelTypes.has(rec.type) ? (rec.type as Relationship['type']) : 'parent-child';
    return {
      id: rec.id as string,
      familyTreeId: rec.familyTreeId as string,
      personAId: rec.personAId as string,
      personBId: rec.personBId as string,
      type,
      createdAt: isValidIsoDate(rec.createdAt) ? (rec.createdAt as string) : new Date().toISOString(),
      updatedAt: isValidIsoDate(rec.updatedAt) ? (rec.updatedAt as string) : new Date().toISOString(),
    };
  });

  const validRemTypes = new Set(['birthday', 'death-anniversary']);
  const validTimings = new Set(['same-day', '1-day', '3-days', '7-days']);
  const reminders: Reminder[] = obj.reminders.map((rem, i) => {
    if (!rem || typeof rem !== 'object') throw new Error(`Invalid reminder record at index ${i}`);
    const rec = rem as Record<string, unknown>;
    if (!isSafeString(rec.id, 100) || !isSafeString(rec.familyTreeId, 100) || !isSafeString(rec.personId, 100)) {
      throw new Error(`Invalid IDs in reminder record at index ${i}`);
    }
    const type = typeof rec.type === 'string' && validRemTypes.has(rec.type) ? (rec.type as Reminder['type']) : 'birthday';
    const timing = typeof rec.timing === 'string' && validTimings.has(rec.timing) ? (rec.timing as Reminder['timing']) : 'same-day';
    return {
      id: rec.id as string,
      familyTreeId: rec.familyTreeId as string,
      personId: rec.personId as string,
      type,
      timing,
      enabled: Boolean(rec.enabled),
      createdAt: isValidIsoDate(rec.createdAt) ? (rec.createdAt as string) : new Date().toISOString(),
    };
  });

  const validRoles = new Set(['admin', 'editor', 'viewer']);
  const members: TreeMember[] = Array.isArray(obj.members)
    ? obj.members.map((m, i) => {
        if (!m || typeof m !== 'object') throw new Error(`Invalid member at index ${i}`);
        const rec = m as Record<string, unknown>;
        return {
          id: isSafeString(rec.id, 100) ? (rec.id as string) : uuidv4(),
          familyTreeId: isSafeString(rec.familyTreeId, 100) ? (rec.familyTreeId as string) : '',
          userId: isSafeString(rec.userId, 100) ? (rec.userId as string) : '',
          email: isSafeString(rec.email, 120) ? (rec.email as string) : '',
          name: isSafeString(rec.name, 100) ? (rec.name as string) : '',
          picture: isSafeString(rec.picture, 1000) ? (rec.picture as string) : undefined,
          role: typeof rec.role === 'string' && validRoles.has(rec.role) ? (rec.role as TreeMember['role']) : 'viewer',
          invitedBy: isSafeString(rec.invitedBy, 100) ? (rec.invitedBy as string) : '',
          invitedAt: isValidIsoDate(rec.invitedAt) ? (rec.invitedAt as string) : new Date().toISOString(),
        };
      })
    : [];

  const rawSettings = (obj.settings && typeof obj.settings === 'object') ? (obj.settings as Partial<AppSettings>) : {};
  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...rawSettings,
    baseTheme: typeof rawSettings.baseTheme === 'string' ? rawSettings.baseTheme : DEFAULT_SETTINGS.baseTheme,
    visualTheme: typeof rawSettings.visualTheme === 'string' ? rawSettings.visualTheme : DEFAULT_SETTINGS.visualTheme,
    treeViewMode: typeof rawSettings.treeViewMode === 'string' ? rawSettings.treeViewMode : DEFAULT_SETTINGS.treeViewMode,
  };

  return {
    version,
    exportedAt,
    trees,
    persons,
    relationships,
    reminders,
    members,
    settings,
  };
}

export async function exportBackup(): Promise<BackupData> {
  const db = await getDb();
  const [trees, persons, relationships, reminders, members, settings] = await Promise.all([
    db.getAll('familyTrees'),
    db.getAll('persons'),
    db.getAll('relationships'),
    db.getAll('reminders'),
    db.getAll('members'),
    getSettings(),
  ]);
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    trees,
    persons,
    relationships,
    reminders,
    members,
    settings,
  };
}

export async function importBackup(rawData: unknown): Promise<void> {
  const data = validateBackupData(rawData);
  const db = await getDb();
  const tx = db.transaction(['familyTrees', 'persons', 'relationships', 'reminders', 'members', 'settings'], 'readwrite');
  await Promise.all([
    ...data.trees.map(t => tx.objectStore('familyTrees').put(t)),
    ...data.persons.map(p => tx.objectStore('persons').put(p)),
    ...data.relationships.map(r => tx.objectStore('relationships').put(r)),
    ...data.reminders.map(r => tx.objectStore('reminders').put(r)),
    // `members` is absent from version-1 backups
    ...(data.members ?? []).map(m => tx.objectStore('members').put(m)),
    tx.objectStore('settings').put({ ...data.settings, id: 'app' }),
  ]);
  await tx.done;
}
