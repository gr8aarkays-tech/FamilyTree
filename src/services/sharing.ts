/**
 * Sharing helpers: a self-contained snapshot of a single tree, plus the
 * link format used to hand it to another Google account via Drive.
 */
import type { FamilyTree, Person, Relationship, Reminder, TreeMember } from '../types';

export const SHARE_BUNDLE_VERSION = 1;

export interface SharedTreeBundle {
  bundleVersion: number;
  sharedAt: string;
  tree: FamilyTree;
  persons: Person[];
  relationships: Relationship[];
  reminders: Reminder[];
  members: TreeMember[];
}

export function buildShareBundle(
  tree: FamilyTree,
  persons: Person[],
  relationships: Relationship[],
  reminders: Reminder[],
  members: TreeMember[]
): SharedTreeBundle {
  return {
    bundleVersion: SHARE_BUNDLE_VERSION,
    sharedAt: new Date().toISOString(),
    tree,
    persons,
    relationships,
    reminders,
    members,
  };
}

/** HashRouter URL a collaborator opens to pull the shared snapshot. */
export function buildShareUrl(fileId: string): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#/shared/${fileId}`;
}

export function parseShareBundle(json: string): SharedTreeBundle {
  const data = JSON.parse(json) as Partial<SharedTreeBundle>;
  if (!data?.tree?.id || !Array.isArray(data.persons)) {
    throw new Error('This file is not a Family Tree share');
  }
  return {
    bundleVersion: data.bundleVersion ?? SHARE_BUNDLE_VERSION,
    sharedAt: data.sharedAt ?? new Date().toISOString(),
    tree: data.tree,
    persons: data.persons,
    relationships: data.relationships ?? [],
    reminders: data.reminders ?? [],
    members: data.members ?? [],
  };
}
