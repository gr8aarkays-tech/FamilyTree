import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import type { FamilyTree, Person, Relationship, Reminder, TreeMember, TreeRole } from '../types';
import {
  getAllTrees, getTree, saveTree, deleteTree,
  getPersonsByTree, getAllPersons, savePerson, deletePerson,
  getRelationshipsByTree, saveRelationship, deleteRelationship,
  getRemindersByTree, getAllReminders, saveReminder, deleteReminder,
  getMembersByTree, getAllMembers, saveMember, deleteMember,
} from '../services/db';
import { getCurrentUser } from '../services/auth';

interface TreeContextValue {
  trees: FamilyTree[];
  currentTree: FamilyTree | null;
  persons: Person[];
  relationships: Relationship[];
  reminders: Reminder[];
  /** Members (roles) of the currently loaded tree */
  members: TreeMember[];
  /** Persons across all trees — used by the dashboard / reminders pages */
  allPersons: Person[];
  /** Reminders across all trees — used by the dashboard / reminders pages */
  allReminders: Reminder[];
  /** Members across all trees — used to show roles in tree lists */
  allMembers: TreeMember[];
  loadTree: (id: string) => Promise<void>;
  refreshTrees: () => Promise<void>;
  refreshCurrent: () => Promise<void>;
  // CRUD helpers
  createTree: (data: Omit<FamilyTree, 'id' | 'createdAt' | 'updatedAt'>) => Promise<FamilyTree>;
  updateTree: (data: FamilyTree) => Promise<FamilyTree>;
  removeTree: (id: string) => Promise<void>;
  addPerson: (data: Omit<Person, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Person>;
  updatePerson: (data: Person) => Promise<Person>;
  removePerson: (id: string) => Promise<void>;
  addRelationship: (data: Omit<Relationship, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Relationship>;
  removeRelationship: (id: string) => Promise<void>;
  addReminder: (data: Omit<Reminder, 'id' | 'createdAt'>) => Promise<Reminder>;
  updateReminder: (data: Reminder) => Promise<Reminder>;
  removeReminder: (id: string) => Promise<void>;
  setAnchor: (personId: string) => Promise<void>;
  inviteMember: (email: string, role: TreeRole) => Promise<TreeMember>;
  changeMemberRole: (memberId: string, role: TreeRole) => Promise<void>;
  removeMember: (memberId: string) => Promise<void>;
}

const TreeContext = createContext<TreeContextValue | null>(null);

export function TreeProvider({ children }: { children: ReactNode }) {
  const [trees, setTrees] = useState<FamilyTree[]>([]);
  const [currentTree, setCurrentTree] = useState<FamilyTree | null>(null);
  const [persons, setPersons] = useState<Person[]>([]);
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [members, setMembers] = useState<TreeMember[]>([]);
  const [allPersons, setAllPersons] = useState<Person[]>([]);
  const [allReminders, setAllReminders] = useState<Reminder[]>([]);
  const [allMembers, setAllMembers] = useState<TreeMember[]>([]);

  const refreshTrees = useCallback(async () => {
    const all = await getAllTrees();
    all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    setTrees(all);
  }, []);

  const reloadGlobalData = useCallback(async () => {
    const [p, r, m] = await Promise.all([getAllPersons(), getAllReminders(), getAllMembers()]);
    setAllPersons(p);
    setAllReminders(r);
    setAllMembers(m);
  }, []);

  useEffect(() => { refreshTrees(); reloadGlobalData(); }, [refreshTrees, reloadGlobalData]);

  const loadTree = useCallback(async (id: string) => {
    const [tree, pArr, rArr, remArr, memArr] = await Promise.all([
      getTree(id),
      getPersonsByTree(id),
      getRelationshipsByTree(id),
      getRemindersByTree(id),
      getMembersByTree(id),
    ]);
    if (!tree) return;
    setCurrentTree(tree);
    setPersons(pArr);
    setRelationships(rArr);
    setReminders(remArr);
    setMembers(memArr);
  }, []);

  const refreshCurrent = useCallback(async () => {
    if (!currentTree) return;
    await loadTree(currentTree.id);
  }, [currentTree, loadTree]);

  const createTree = useCallback(async (data: Omit<FamilyTree, 'id' | 'createdAt' | 'updatedAt'>) => {
    const user = getCurrentUser();
    // Trees created while signed in belong to the signed-in account.
    const t = await saveTree({ ...data, ownerId: user?.id ?? data.ownerId });
    if (user) {
      await saveMember({
        familyTreeId: t.id,
        userId: user.id,
        email: user.email,
        name: user.name,
        picture: user.picture,
        role: 'owner',
        invitedBy: user.id,
      });
    }
    await refreshTrees();
    await reloadGlobalData();
    return t;
  }, [refreshTrees, reloadGlobalData]);

  const updateTree = useCallback(async (data: FamilyTree) => {
    const t = await saveTree(data);
    setCurrentTree(t);
    await refreshTrees();
    return t;
  }, [refreshTrees]);

  const removeTree = useCallback(async (id: string) => {
    await deleteTree(id);
    if (currentTree?.id === id) {
      setCurrentTree(null);
      setPersons([]);
      setRelationships([]);
      setReminders([]);
      setMembers([]);
    }
    await refreshTrees();
    await reloadGlobalData();
  }, [currentTree, refreshTrees, reloadGlobalData]);

  const inviteMember = useCallback(async (email: string, role: TreeRole) => {
    if (!currentTree) throw new Error('No tree loaded');
    const user = getCurrentUser();
    const m = await saveMember({
      familyTreeId: currentTree.id,
      userId: email,
      email,
      role,
      invitedBy: user?.id,
    });
    setMembers(prev => [...prev, m]);
    await reloadGlobalData();
    return m;
  }, [currentTree, reloadGlobalData]);

  const changeMemberRole = useCallback(async (memberId: string, role: TreeRole) => {
    const existing = members.find(m => m.id === memberId);
    if (!existing) return;
    const m = await saveMember({ ...existing, role });
    setMembers(prev => prev.map(x => x.id === m.id ? m : x));
    await reloadGlobalData();
  }, [members, reloadGlobalData]);

  const removeMemberById = useCallback(async (memberId: string) => {
    await deleteMember(memberId);
    setMembers(prev => prev.filter(m => m.id !== memberId));
    await reloadGlobalData();
  }, [reloadGlobalData]);

  const addPerson = useCallback(async (data: Omit<Person, 'id' | 'createdAt' | 'updatedAt'>) => {
    const p = await savePerson(data);
    setPersons(prev => [...prev, p]);
    if (currentTree) {
      await saveTree({ ...currentTree, updatedAt: new Date().toISOString() });
    }
    await reloadGlobalData();
    return p;
  }, [currentTree, reloadGlobalData]);

  const updatePerson = useCallback(async (data: Person) => {
    const p = await savePerson(data);
    setPersons(prev => prev.map(x => x.id === p.id ? p : x));
    await reloadGlobalData();
    return p;
  }, [reloadGlobalData]);

  const removePerson = useCallback(async (id: string) => {
    if (!currentTree) return;
    await deletePerson(id, currentTree.id);
    setPersons(prev => prev.filter(p => p.id !== id));
    setRelationships(prev => prev.filter(r => r.personAId !== id && r.personBId !== id));
    setReminders(prev => prev.filter(r => r.personId !== id));
    await reloadGlobalData();
  }, [currentTree, reloadGlobalData]);

  const addRelationship = useCallback(async (data: Omit<Relationship, 'id' | 'createdAt' | 'updatedAt'>) => {
    const r = await saveRelationship(data);
    setRelationships(prev => [...prev, r]);
    return r;
  }, []);

  const removeRelationship = useCallback(async (id: string) => {
    await deleteRelationship(id);
    setRelationships(prev => prev.filter(r => r.id !== id));
  }, []);

  const addReminder = useCallback(async (data: Omit<Reminder, 'id' | 'createdAt'>) => {
    const r = await saveReminder(data);
    setReminders(prev => [...prev, r]);
    await reloadGlobalData();
    return r;
  }, [reloadGlobalData]);

  const updateReminder = useCallback(async (data: Reminder) => {
    const r = await saveReminder(data);
    setReminders(prev => prev.map(x => x.id === r.id ? r : x));
    await reloadGlobalData();
    return r;
  }, [reloadGlobalData]);

  const removeReminder = useCallback(async (id: string) => {
    await deleteReminder(id);
    setReminders(prev => prev.filter(r => r.id !== id));
    await reloadGlobalData();
  }, [reloadGlobalData]);

  const setAnchor = useCallback(async (personId: string) => {
    if (!currentTree) return;
    const updated = await saveTree({ ...currentTree, anchorPersonId: personId });
    setCurrentTree(updated);
    await refreshTrees();
  }, [currentTree, refreshTrees]);

  return (
    <TreeContext.Provider value={{
      trees, currentTree, persons, relationships, reminders, members,
      allPersons, allReminders, allMembers,
      loadTree, refreshTrees, refreshCurrent,
      createTree, updateTree, removeTree,
      addPerson, updatePerson, removePerson,
      addRelationship, removeRelationship,
      addReminder, updateReminder, removeReminder,
      setAnchor,
      inviteMember, changeMemberRole, removeMember: removeMemberById,
    }}>
      {children}
    </TreeContext.Provider>
  );
}

export function useTree() {
  const ctx = useContext(TreeContext);
  if (!ctx) throw new Error('useTree must be used within TreeProvider');
  return ctx;
}
