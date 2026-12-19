/**
 * Tree layout engine: turns a normalized person / relationship graph into
 * positioned cards for the different tree view modes.
 *
 * Every layout returns `{ nodes, couples }` where `nodes` are card top-left
 * positions and `couples` are optional highlight boxes drawn around spouses.
 */
import type { Person, Relationship, TreeViewMode } from '../types';
import { buildAdjacency } from './relationshipEngine';
import type { AdjacencyMap } from './relationshipEngine';

export const NODE_W = 148;
export const NODE_H = 100;

export interface LayoutNode {
  person: Person;
  x: number; // top-left of card
  y: number;
  level: number;
}

export interface CoupleBox {
  personAId: string;
  personBId: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutResult {
  nodes: LayoutNode[];
  couples: CoupleBox[];
}

interface Gaps {
  hGap: number;      // gap between sibling groups (vertical layouts)
  vGap: number;      // gap between generations (vertical layouts)
  spouseGap: number; // gap between the two cards of a couple
}

const DEFAULT_GAPS: Gaps = { hGap: 40, vGap: 90, spouseGap: 12 };
const COMPACT_GAPS: Gaps = { hGap: 16, vGap: 44, spouseGap: 6 };

/* Horizontal layout spacing */
const COL_GAP = 100;         // gap between generation columns
const ROW_GAP = 36;          // gap between stacked cards in a column
const STACK_SPOUSE_GAP = 16; // gap between stacked spouses
const TIMELINE_GAP = 32;     // gap between timeline cards

/* Radial layout spacing */
const RING_R = 230; // radius step per generation

const degToRad = (deg: number) => (deg * Math.PI) / 180;

/* ─── Shared helpers ────────────────────────────────────────── */

/** BFS generation levels: parents → level-1, children → level+1, spouses → same. */
function assignLevels(
  rootId: string,
  persons: Person[],
  adj: AdjacencyMap
): Map<string, number> {
  const levelMap = new Map<string, number>();
  levelMap.set(rootId, 0);

  const queue: string[] = [rootId];
  const visited = new Set<string>();

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const cur = levelMap.get(id) ?? 0;
    const a = adj.get(id);
    if (!a) continue;

    for (const pid of a.parents) {
      if (!levelMap.has(pid)) levelMap.set(pid, cur - 1);
      queue.push(pid);
    }
    for (const cid of a.children) {
      if (!levelMap.has(cid)) levelMap.set(cid, cur + 1);
      queue.push(cid);
    }
    for (const sid of a.spouses) {
      if (!levelMap.has(sid)) levelMap.set(sid, cur);
      queue.push(sid);
    }
  }

  // Any person not reached via BFS gets level 0
  for (const p of persons) if (!levelMap.has(p.id)) levelMap.set(p.id, 0);
  return levelMap;
}

type LevelItem =
  | { type: 'single'; id: string }
  | { type: 'couple'; leftId: string; rightId: string };

/**
 * Within each level, pair spouses together and decide their left/right order
 * (used by the vertical layouts). Horizontal / radial layouts reuse the
 * pairing and ignore the left/right orientation.
 */
function groupLevels(
  rootId: string,
  levelMap: Map<string, number>,
  adj: AdjacencyMap,
  personMap: Map<string, Person>
): Map<number, LevelItem[]> {
  const byLevel = new Map<number, string[]>();
  for (const [id, lvl] of levelMap) {
    if (!byLevel.has(lvl)) byLevel.set(lvl, []);
    byLevel.get(lvl)!.push(id);
  }

  const anchorAdj = adj.get(rootId);
  const anchorSpouseId = anchorAdj?.spouses[0];
  const anchorParentIds = new Set(anchorAdj?.parents ?? []);
  const spouseParentIds = new Set(
    anchorSpouseId ? (adj.get(anchorSpouseId)?.parents ?? []) : []
  );

  const levelItems = new Map<number, LevelItem[]>();

  for (const [lvl, ids] of byLevel) {
    const placed = new Set<string>();
    const items: LevelItem[] = [];

    // Anchor-side people come first so couples are picked up in the right order
    const sortedIds = [...ids].sort((a, b) => {
      const aIsAnchorSide = a === rootId || anchorParentIds.has(a);
      const bIsAnchorSide = b === rootId || anchorParentIds.has(b);
      if (aIsAnchorSide && !bIsAnchorSide) return -1;
      if (!aIsAnchorSide && bIsAnchorSide) return 1;
      return 0;
    });

    for (const id of sortedIds) {
      if (placed.has(id)) continue;
      const a = adj.get(id);
      const spouseInLevel = a?.spouses.find(
        sid => ids.includes(sid) && !placed.has(sid)
      );

      if (spouseInLevel) {
        placed.add(id);
        placed.add(spouseInLevel);

        let leftId = id;
        let rightId = spouseInLevel;

        if (lvl === 0) {
          // Anchor level: anchor always left
          if (id !== rootId) { leftId = spouseInLevel; rightId = id; }
        } else if (lvl < 0) {
          // Parent level: anchor's parent left, spouse's parent right
          const idIsAnchorParent = anchorParentIds.has(id) || anchorParentIds.has(spouseInLevel)
            ? anchorParentIds.has(id)
            : true;
          if (!idIsAnchorParent && spouseParentIds.has(id)) {
            leftId = spouseInLevel; rightId = id;
          }
        } else {
          // Children level: male left, female right
          const pA = personMap.get(id);
          const pB = personMap.get(spouseInLevel);
          if (pB?.gender === 'male' && pA?.gender !== 'male') {
            leftId = spouseInLevel; rightId = id;
          }
        }

        items.push({ type: 'couple', leftId, rightId });
      } else {
        placed.add(id);
        items.push({ type: 'single', id });
      }
    }

    levelItems.set(lvl, items);
  }

  return levelItems;
}

/* ─── Vertical layout (classic / compact / ancestor / descendant / focus) ── */

function layoutVertical(
  rootId: string,
  persons: Person[],
  relationships: Relationship[],
  gaps: Gaps
): LayoutResult {
  if (persons.length === 0) return { nodes: [], couples: [] };

  const adj = buildAdjacency(relationships);
  const personMap = new Map(persons.map(p => [p.id, p]));
  const levelMap = assignLevels(rootId, persons, adj);
  const levelItems = groupLevels(rootId, levelMap, adj, personMap);

  /* X positions per level (centred around 0) */
  const xMap = new Map<string, number>();
  const itemWidth = (item: LevelItem) =>
    item.type === 'single' ? NODE_W : NODE_W * 2 + gaps.spouseGap;

  for (const [, items] of levelItems) {
    let totalW = 0;
    items.forEach((item, i) => {
      totalW += itemWidth(item);
      if (i < items.length - 1) totalW += gaps.hGap;
    });

    let curX = -totalW / 2;
    for (const item of items) {
      if (item.type === 'single') {
        xMap.set(item.id, curX);
        curX += NODE_W + gaps.hGap;
      } else {
        xMap.set(item.leftId, curX);
        xMap.set(item.rightId, curX + NODE_W + gaps.spouseGap);
        curX += NODE_W * 2 + gaps.spouseGap + gaps.hGap;
      }
    }
  }

  const sortedLevels = [...levelItems.keys()].sort((a, b) => a - b);
  const levelToRow = new Map(sortedLevels.map((lvl, i) => [lvl, i]));

  const nodes: LayoutNode[] = [];
  const couples: CoupleBox[] = [];
  const processedCouples = new Set<string>();

  for (const [lvl, items] of levelItems) {
    const rowIdx = levelToRow.get(lvl)!;
    const y = rowIdx * (NODE_H + gaps.vGap);

    for (const item of items) {
      if (item.type === 'single') {
        const p = personMap.get(item.id);
        if (p) nodes.push({ person: p, x: xMap.get(item.id)!, y, level: lvl });
      } else {
        const pL = personMap.get(item.leftId);
        const pR = personMap.get(item.rightId);
        const lx = xMap.get(item.leftId)!;
        const rx = xMap.get(item.rightId)!;

        if (pL) nodes.push({ person: pL, x: lx, y, level: lvl });
        if (pR) nodes.push({ person: pR, x: rx, y, level: lvl });

        const coupleKey = [item.leftId, item.rightId].sort().join('|');
        if (!processedCouples.has(coupleKey)) {
          processedCouples.add(coupleKey);
          couples.push({
            personAId: item.leftId,
            personBId: item.rightId,
            x: Math.min(lx, rx) - 8,
            y: y - 8,
            width: Math.abs(rx - lx) + NODE_W + 16,
            height: NODE_H + 16,
          });
        }
      }
    }
  }

  return { nodes, couples };
}

/* ─── Horizontal layout (generations as columns, left → right) ── */

function layoutHorizontal(
  rootId: string,
  persons: Person[],
  relationships: Relationship[]
): LayoutResult {
  if (persons.length === 0) return { nodes: [], couples: [] };

  const adj = buildAdjacency(relationships);
  const personMap = new Map(persons.map(p => [p.id, p]));
  const levelMap = assignLevels(rootId, persons, adj);
  const levelItems = groupLevels(rootId, levelMap, adj, personMap);

  const sortedLevels = [...levelItems.keys()].sort((a, b) => a - b);
  const levelToCol = new Map(sortedLevels.map((lvl, i) => [lvl, i]));

  const nodes: LayoutNode[] = [];
  const couples: CoupleBox[] = [];
  const processedCouples = new Set<string>();

  for (const [lvl, items] of levelItems) {
    const colIdx = levelToCol.get(lvl)!;
    const x = colIdx * (NODE_W + COL_GAP);

    // Stack items vertically, centred around 0
    let totalH = 0;
    items.forEach((item, i) => {
      totalH += item.type === 'single' ? NODE_H : NODE_H * 2 + STACK_SPOUSE_GAP;
      if (i < items.length - 1) totalH += ROW_GAP;
    });

    let curY = -totalH / 2;
    for (const item of items) {
      if (item.type === 'single') {
        const p = personMap.get(item.id);
        if (p) nodes.push({ person: p, x, y: curY, level: lvl });
        curY += NODE_H + ROW_GAP;
      } else {
        const pA = personMap.get(item.leftId);
        const pB = personMap.get(item.rightId);
        if (pA) nodes.push({ person: pA, x, y: curY, level: lvl });
        if (pB) nodes.push({ person: pB, x, y: curY + NODE_H + STACK_SPOUSE_GAP, level: lvl });

        const coupleKey = [item.leftId, item.rightId].sort().join('|');
        if (!processedCouples.has(coupleKey)) {
          processedCouples.add(coupleKey);
          couples.push({
            personAId: item.leftId,
            personBId: item.rightId,
            x: x - 8,
            y: curY - 8,
            width: NODE_W + 16,
            height: NODE_H * 2 + STACK_SPOUSE_GAP + 16,
          });
        }
        curY += NODE_H * 2 + STACK_SPOUSE_GAP + ROW_GAP;
      }
    }
  }

  return { nodes, couples };
}

/* ─── Timeline layout (single row ordered by date of birth) ── */

function birthTime(p: Person): number {
  const t = p.dob ? Date.parse(p.dob) : NaN;
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

function layoutTimeline(persons: Person[]): LayoutResult {
  const sorted = [...persons].sort((a, b) => {
    const da = birthTime(a);
    const db = birthTime(b);
    if (da !== db) return da - db;
    return `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`);
  });

  const nodes = sorted.map((p, i) => ({
    person: p,
    x: i * (NODE_W + TIMELINE_GAP),
    y: 0,
    level: 0,
  }));

  return { nodes, couples: [] };
}

/* ─── Radial layout (anchor at centre, generations on rings) ── */

function layoutRadial(
  rootId: string,
  persons: Person[],
  relationships: Relationship[]
): LayoutResult {
  if (persons.length === 0) return { nodes: [], couples: [] };

  const adj = buildAdjacency(relationships);
  const personMap = new Map(persons.map(p => [p.id, p]));
  const levelMap = assignLevels(rootId, persons, adj);

  const byLevel = new Map<number, string[]>();
  for (const [id, lvl] of levelMap) {
    if (!byLevel.has(lvl)) byLevel.set(lvl, []);
    byLevel.get(lvl)!.push(id);
  }

  const nodes: LayoutNode[] = [];
  const centers = new Map<string, { cx: number; cy: number }>();

  const addNode = (id: string, cx: number, cy: number, level: number) => {
    const p = personMap.get(id);
    if (!p) return;
    nodes.push({ person: p, x: cx - NODE_W / 2, y: cy - NODE_H / 2, level });
    centers.set(id, { cx, cy });
  };

  /* Level 0: anchor (+ spouses) clustered at the centre */
  const level0 = byLevel.get(0) ?? [];
  const ordered0 = [rootId, ...level0.filter(id => id !== rootId)];
  ordered0.forEach((id, i) => {
    const offset = (i - (ordered0.length - 1) / 2) * (NODE_W + 16);
    addNode(id, offset, 0, 0);
  });

  /* Average x of the already-placed inner relatives, used to order a ring
     so that family branches stay grouped together. */
  const innerX = (id: string, key: 'parents' | 'children'): number => {
    const inner = adj.get(id)?.[key] ?? [];
    let sx = 0;
    let n = 0;
    for (const iid of inner) {
      const c = centers.get(iid);
      if (c) { sx += c.cx; n++; }
    }
    return n ? sx / n : 0;
  };

  /* Descendants fan out across the lower half */
  const descLevels = [...byLevel.keys()].filter(l => l > 0).sort((a, b) => a - b);
  for (const lvl of descLevels) {
    const ids = [...(byLevel.get(lvl) ?? [])].sort(
      (a, b) => innerX(a, 'parents') - innerX(b, 'parents')
    );
    const r = lvl * RING_R;
    ids.forEach((id, i) => {
      const t = ids.length === 1 ? 0.5 : i / (ids.length - 1);
      // t=0 → left (155°), t=1 → right (25°)
      const ang = degToRad(155 - t * 130);
      addNode(id, Math.cos(ang) * r, Math.sin(ang) * r, lvl);
    });
  }

  /* Ancestors fan out across the upper half */
  const ancLevels = [...byLevel.keys()].filter(l => l < 0).sort((a, b) => b - a);
  for (const lvl of ancLevels) {
    const ids = [...(byLevel.get(lvl) ?? [])].sort(
      (a, b) => innerX(a, 'children') - innerX(b, 'children')
    );
    const r = Math.abs(lvl) * RING_R;
    ids.forEach((id, i) => {
      const t = ids.length === 1 ? 0.5 : i / (ids.length - 1);
      // t=0 → left (205°), t=1 → right (335°)
      const ang = degToRad(205 + t * 130);
      addNode(id, Math.cos(ang) * r, Math.sin(ang) * r, lvl);
    });
  }

  return { nodes, couples: [] };
}

/* ─── Graph filtering for the focused views ─────────────────── */

/** Anchor + all of its ancestors (up) or descendants (down), plus spouses. */
function collectLineage(
  rootId: string,
  adj: AdjacencyMap,
  dir: 'up' | 'down'
): Set<string> {
  const keep = new Set<string>();
  const stack = [rootId];

  while (stack.length) {
    const id = stack.pop()!;
    if (keep.has(id)) continue;
    keep.add(id);
    const a = adj.get(id);
    if (!a) continue;
    const next = dir === 'up' ? a.parents : a.children;
    for (const n of next) if (!keep.has(n)) stack.push(n);
  }

  // Include spouses so couples still render
  for (const id of [...keep]) {
    const a = adj.get(id);
    if (a) for (const s of a.spouses) keep.add(s);
  }
  return keep;
}

/** Anchor + parents, spouse(s), children and siblings. */
function collectImmediateFamily(rootId: string, adj: AdjacencyMap): Set<string> {
  const keep = new Set<string>([rootId]);
  const a = adj.get(rootId);
  if (!a) return keep;

  for (const id of [...a.parents, ...a.children, ...a.spouses]) keep.add(id);

  // Siblings: other children of any of the anchor's parents
  for (const pid of a.parents) {
    const pa = adj.get(pid);
    if (pa) for (const sib of pa.children) keep.add(sib);
  }
  return keep;
}

function subset(
  persons: Person[],
  relationships: Relationship[],
  keep: Set<string>
): { persons: Person[]; relationships: Relationship[] } {
  return {
    persons: persons.filter(p => keep.has(p.id)),
    relationships: relationships.filter(
      r => keep.has(r.personAId) && keep.has(r.personBId)
    ),
  };
}

/* ─── Public dispatcher ─────────────────────────────────────── */

export function computeTreeLayout(
  mode: TreeViewMode,
  anchorId: string | undefined,
  persons: Person[],
  relationships: Relationship[]
): LayoutResult {
  if (persons.length === 0) return { nodes: [], couples: [] };

  const rootId = anchorId ?? persons[0].id;

  if (mode === 'timeline') return layoutTimeline(persons);
  if (mode === 'radial') return layoutRadial(rootId, persons, relationships);
  if (mode === 'horizontal') return layoutHorizontal(rootId, persons, relationships);

  if (mode === 'ancestor' || mode === 'descendant' || mode === 'relationship') {
    const adj = buildAdjacency(relationships);
    const keep =
      mode === 'relationship'
        ? collectImmediateFamily(rootId, adj)
        : collectLineage(rootId, adj, mode === 'ancestor' ? 'up' : 'down');
    const s = subset(persons, relationships, keep);
    const gaps = mode === 'relationship' ? COMPACT_GAPS : DEFAULT_GAPS;
    return layoutVertical(rootId, s.persons, s.relationships, gaps);
  }

  // classic | compact
  return layoutVertical(
    rootId,
    persons,
    relationships,
    mode === 'compact' ? COMPACT_GAPS : DEFAULT_GAPS
  );
}
