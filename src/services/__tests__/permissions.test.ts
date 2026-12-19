import { describe, it, expect } from 'vitest';
import type { AuthUser, FamilyTree, TreeMember, TreeRole } from '../../types';
import { roleFor, canView, canEdit, canManageSharing } from '../permissions';

function makeTree(overrides: Partial<FamilyTree> = {}): FamilyTree {
  return {
    id: 'tree-1',
    ownerId: 'local',
    name: 'Family',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...overrides,
  };
}

function makeMember(overrides: Partial<TreeMember> = {}): TreeMember {
  return {
    id: 'member-1',
    familyTreeId: 'tree-1',
    userId: 'google-1',
    email: 'alice@example.com',
    role: 'viewer',
    invitedAt: '2026-01-01',
    ...overrides,
  };
}

const alice: AuthUser = { id: 'google-1', email: 'alice@example.com', name: 'Alice' };
const bob: AuthUser = { id: 'google-2', email: 'bob@example.com', name: 'Bob' };

describe('roleFor', () => {
  it('treats signed-out users as owners so local trees stay usable', () => {
    expect(roleFor(makeTree(), [], null)).toBe('owner');
  });

  it('treats trees owned by "local" as owned by the signed-in user', () => {
    expect(roleFor(makeTree({ ownerId: 'local' }), [], alice)).toBe('owner');
  });

  it('resolves ownership from the tree ownerId', () => {
    const tree = makeTree({ ownerId: 'google-1' });
    expect(roleFor(tree, [], alice)).toBe('owner');
  });

  it('resolves a member role by account id', () => {
    const member = makeMember({ userId: 'google-2', email: 'bob@example.com', role: 'editor' });
    expect(roleFor(makeTree({ ownerId: 'google-1' }), [member], bob)).toBe('editor');
  });

  it('resolves a member role by email, case-insensitively', () => {
    const member = makeMember({ userId: 'someone-else', email: 'BOB@example.com', role: 'viewer' });
    expect(roleFor(makeTree({ ownerId: 'google-1' }), [member], bob)).toBe('viewer');
  });

  it('returns null when a signed-in user has no membership', () => {
    const tree = makeTree({ ownerId: 'google-99' });
    expect(roleFor(tree, [], alice)).toBeNull();
  });
});

describe('capabilities', () => {
  const roles: TreeRole[] = ['owner', 'editor', 'viewer'];

  it('lets every role view', () => {
    for (const role of roles) expect(canView(role)).toBe(true);
    expect(canView(null)).toBe(false);
  });

  it('lets owners and editors edit', () => {
    expect(canEdit('owner')).toBe(true);
    expect(canEdit('editor')).toBe(true);
    expect(canEdit('viewer')).toBe(false);
    expect(canEdit(null)).toBe(false);
  });

  it('lets only owners manage sharing', () => {
    expect(canManageSharing('owner')).toBe(true);
    expect(canManageSharing('editor')).toBe(false);
    expect(canManageSharing('viewer')).toBe(false);
    expect(canManageSharing(null)).toBe(false);
  });
});
