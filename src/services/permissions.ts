/**
 * Role-based access helpers for family trees.
 *
 * Roles live in the `members` store, keyed per (tree, account). Trees created
 * before signing in are owned by 'local' and stay fully usable offline.
 */
import type { AuthUser, FamilyTree, TreeMember, TreeRole } from '../types';

export const ROLE_LABELS: Record<TreeRole, string> = {
  owner: 'Owner',
  editor: 'Editor',
  viewer: 'Viewer',
};

export const ROLE_DESCRIPTIONS: Record<TreeRole, string> = {
  owner: 'Full access, can invite people and delete the tree',
  editor: 'Can add, edit and remove people and relationships',
  viewer: 'Read-only access',
};

function isSameAccount(member: TreeMember, user: AuthUser): boolean {
  return member.userId === user.id
    || member.email.toLowerCase() === user.email.toLowerCase();
}

/** The signed-in user's role on a tree, or null when they have no access. */
export function roleFor(
  tree: FamilyTree,
  members: TreeMember[],
  user: AuthUser | null
): TreeRole | null {
  // Offline-first: without an account every local tree remains fully usable.
  if (!user) return 'owner';
  if (tree.ownerId === 'local' || tree.ownerId === user.id) return 'owner';
  const member = members.find(m => m.familyTreeId === tree.id && isSameAccount(m, user));
  return member?.role ?? null;
}

export function canView(role: TreeRole | null): boolean {
  return role !== null;
}

/** Owners and editors may modify tree content. */
export function canEdit(role: TreeRole | null): boolean {
  return role === 'owner' || role === 'editor';
}

/** Only owners may invite people, change roles or delete the tree. */
export function canManageSharing(role: TreeRole | null): boolean {
  return role === 'owner';
}
