import { describe, it, expect } from 'vitest';
import type { Person, Gender, Relationship, RelationshipType } from '../../types';
import {
  buildAdjacency,
  getRelationMeta,
  getRelationshipLabel,
  getImmediateRelatives,
  getSiblings,
} from '../relationshipEngine';

let seq = 0;

function makePerson(id: string, gender: Gender, firstName = id, lastName = 'Family'): Person {
  return {
    id,
    familyTreeId: 'tree-1',
    firstName,
    lastName,
    gender,
    isDeceased: false,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  };
}

function makeRel(personAId: string, personBId: string, type: RelationshipType): Relationship {
  seq += 1;
  return {
    id: `rel-${seq}`,
    familyTreeId: 'tree-1',
    personAId,
    personBId,
    type,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  };
}

describe('buildAdjacency', () => {
  it('records parent/child and spouse edges in both directions', () => {
    const rels = [
      makeRel('dad', 'me', 'parent-child'),
      makeRel('mom', 'me', 'parent-child'),
      makeRel('dad', 'mom', 'spouse'),
    ];
    const adj = buildAdjacency(rels);

    expect([...adj.get('me')!.parents].sort()).toEqual(['dad', 'mom']);
    expect(adj.get('dad')!.children).toEqual(['me']);
    expect(adj.get('mom')!.children).toEqual(['me']);
    expect(adj.get('dad')!.spouses).toEqual(['mom']);
    expect(adj.get('mom')!.spouses).toEqual(['dad']);
  });
});

describe('getRelationMeta (nuclear family)', () => {
  const dad = makePerson('dad', 'male', 'Dad');
  const mom = makePerson('mom', 'female', 'Mom');
  const me = makePerson('me', 'male', 'Me');
  const wife = makePerson('wife', 'female', 'Wife');
  const son = makePerson('son', 'male', 'Son');
  const sis = makePerson('sis', 'female', 'Sis');
  const pg = makePerson('pg', 'male', 'PG'); // paternal grandfather
  const mg = makePerson('mg', 'female', 'MG'); // maternal grandmother
  const zoe = makePerson('zoe', 'other', 'Zoe'); // disconnected
  const persons = [dad, mom, me, wife, son, sis, pg, mg, zoe];
  const rels = [
    makeRel('dad', 'me', 'parent-child'),
    makeRel('mom', 'me', 'parent-child'),
    makeRel('dad', 'mom', 'spouse'),
    makeRel('me', 'wife', 'spouse'),
    makeRel('me', 'son', 'parent-child'),
    makeRel('dad', 'sis', 'parent-child'),
    makeRel('mom', 'sis', 'parent-child'),
    makeRel('pg', 'dad', 'parent-child'),
    makeRel('mg', 'mom', 'parent-child'),
  ];

  it('labels the anchor as self', () => {
    expect(getRelationMeta('me', 'me', persons, rels).category).toBe('self');
    expect(getRelationMeta(undefined, 'me', persons, rels).category).toBe('self');
  });

  it('labels spouses by gender', () => {
    expect(getRelationMeta('me', 'wife', persons, rels).label).toBe('Wife');
    expect(getRelationMeta('wife', 'me', persons, rels).label).toBe('Husband');
    expect(getRelationMeta('me', 'wife', persons, rels).category).toBe('spouse');
  });

  it('labels children by gender', () => {
    expect(getRelationMeta('me', 'son', persons, rels).label).toBe('Son');
    expect(getRelationMeta('me', 'son', persons, rels).category).toBe('child');
  });

  it('labels parents by gender', () => {
    expect(getRelationMeta('me', 'dad', persons, rels).label).toBe('Father');
    expect(getRelationMeta('me', 'mom', persons, rels).label).toBe('Mother');
  });

  it('labels siblings by gender', () => {
    expect(getRelationMeta('me', 'sis', persons, rels).label).toBe('Sister');
    expect(getRelationMeta('me', 'sis', persons, rels).category).toBe('sibling');
  });

  it('distinguishes paternal and maternal grandparents', () => {
    expect(getRelationMeta('me', 'pg', persons, rels).label).toBe('Paternal Grandfather');
    expect(getRelationMeta('me', 'pg', persons, rels).category).toBe('paternal-grandparent');
    expect(getRelationMeta('me', 'mg', persons, rels).label).toBe('Maternal Grandmother');
    expect(getRelationMeta('me', 'mg', persons, rels).category).toBe('maternal-grandparent');
  });

  it('falls back to "other" for unknown or disconnected targets', () => {
    expect(getRelationMeta('me', 'ghost', persons, rels).category).toBe('other');
    expect(getRelationMeta('me', 'zoe', persons, rels).label).toBe('Relative');
  });
});

describe('getRelationMeta (extended family)', () => {
  it('identifies a paternal uncle (parent → parent → child)', () => {
    const me = makePerson('me', 'male');
    const dad = makePerson('dad', 'male');
    const pg = makePerson('pg', 'male');
    const uncle = makePerson('uncle', 'male');
    const persons = [me, dad, pg, uncle];
    const rels = [
      makeRel('dad', 'me', 'parent-child'),
      makeRel('pg', 'dad', 'parent-child'),
      makeRel('pg', 'uncle', 'parent-child'),
    ];
    const meta = getRelationMeta('me', 'uncle', persons, rels);
    expect(meta.label).toBe('Paternal Uncle');
    expect(meta.category).toBe('paternal-uncle-aunt');
  });

  it('identifies a maternal aunt', () => {
    const me = makePerson('me', 'male');
    const mom = makePerson('mom', 'female');
    const mgp = makePerson('mgp', 'female');
    const aunt = makePerson('aunt', 'female');
    const persons = [me, mom, mgp, aunt];
    const rels = [
      makeRel('mom', 'me', 'parent-child'),
      makeRel('mgp', 'mom', 'parent-child'),
      makeRel('mgp', 'aunt', 'parent-child'),
    ];
    const meta = getRelationMeta('me', 'aunt', persons, rels);
    expect(meta.label).toBe('Maternal Aunt');
    expect(meta.category).toBe('maternal-uncle-aunt');
  });

  it('identifies a paternal cousin', () => {
    const me = makePerson('me', 'male');
    const dad = makePerson('dad', 'male');
    const pg = makePerson('pg', 'male');
    const uncle = makePerson('uncle', 'male');
    const cousin = makePerson('cousin', 'male');
    const persons = [me, dad, pg, uncle, cousin];
    const rels = [
      makeRel('dad', 'me', 'parent-child'),
      makeRel('pg', 'dad', 'parent-child'),
      makeRel('pg', 'uncle', 'parent-child'),
      makeRel('uncle', 'cousin', 'parent-child'),
    ];
    const meta = getRelationMeta('me', 'cousin', persons, rels);
    expect(meta.label).toBe('Paternal Cousin');
    expect(meta.category).toBe('paternal-cousin');
  });

  it('identifies a father-in-law', () => {
    const me = makePerson('me', 'male');
    const wife = makePerson('wife', 'female');
    const fil = makePerson('fil', 'male');
    const persons = [me, wife, fil];
    const rels = [
      makeRel('me', 'wife', 'spouse'),
      makeRel('fil', 'wife', 'parent-child'),
    ];
    const meta = getRelationMeta('me', 'fil', persons, rels);
    expect(meta.label).toBe('Father-in-law');
    expect(meta.category).toBe('in-law');
  });

  it('identifies a grandson', () => {
    const me = makePerson('me', 'male');
    const son = makePerson('son', 'male');
    const gk = makePerson('gk', 'male');
    const persons = [me, son, gk];
    const rels = [
      makeRel('me', 'son', 'parent-child'),
      makeRel('son', 'gk', 'parent-child'),
    ];
    expect(getRelationMeta('me', 'gk', persons, rels).label).toBe('Grandson');
  });

  it('identifies a nephew (parent → child → child)', () => {
    const me = makePerson('me', 'male');
    const dad = makePerson('dad', 'male');
    const sis = makePerson('sis', 'female');
    const nep = makePerson('nep', 'male');
    const persons = [me, dad, sis, nep];
    const rels = [
      makeRel('dad', 'me', 'parent-child'),
      makeRel('dad', 'sis', 'parent-child'),
      makeRel('sis', 'nep', 'parent-child'),
    ];
    expect(getRelationMeta('me', 'nep', persons, rels).label).toBe('Nephew');
  });
});

describe('getRelationshipLabel', () => {
  const me = makePerson('me', 'male');
  const dad = makePerson('dad', 'male');
  const persons = [me, dad];
  const rels = [makeRel('dad', 'me', 'parent-child')];

  it('returns "Me" for the anchor itself', () => {
    expect(getRelationshipLabel('me', 'me', persons, rels)).toBe('Me');
  });

  it('returns the relation label for other people', () => {
    expect(getRelationshipLabel('me', 'dad', persons, rels)).toBe('Father');
  });
});

describe('getImmediateRelatives', () => {
  it('returns parents, spouse and children with labels', () => {
    const dad = makePerson('dad', 'male');
    const mom = makePerson('mom', 'female');
    const me = makePerson('me', 'male');
    const wife = makePerson('wife', 'female');
    const son = makePerson('son', 'male');
    const persons = [dad, mom, me, wife, son];
    const rels = [
      makeRel('dad', 'me', 'parent-child'),
      makeRel('mom', 'me', 'parent-child'),
      makeRel('me', 'wife', 'spouse'),
      makeRel('me', 'son', 'parent-child'),
    ];

    const relatives = getImmediateRelatives('me', persons, rels);
    const byId = Object.fromEntries(relatives.map(r => [r.person.id, r.label]));
    expect(byId).toEqual({
      dad: 'Father',
      mom: 'Mother',
      wife: 'Wife',
      son: 'Son',
    });
  });
});

describe('getSiblings', () => {
  it('returns people who share a parent, excluding the person themselves', () => {
    const rels = [
      makeRel('dad', 'me', 'parent-child'),
      makeRel('mom', 'me', 'parent-child'),
      makeRel('dad', 'sis', 'parent-child'),
      makeRel('mom', 'sis', 'parent-child'),
    ];
    expect(getSiblings('me', rels)).toEqual(['sis']);
    expect(getSiblings('sis', rels)).toEqual(['me']);
  });

  it('returns an empty list for only children', () => {
    const rels = [makeRel('dad', 'me', 'parent-child')];
    expect(getSiblings('me', rels)).toEqual([]);
  });
});
