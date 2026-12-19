import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Person, Reminder, ReminderTiming, ReminderType } from '../../types';
import { getUpcomingReminders } from '../reminderEngine';

let rid = 0;

function makePerson(
  id: string,
  opts: { dob?: string; dod?: string; firstName?: string } = {}
): Person {
  return {
    id,
    familyTreeId: 'tree-1',
    firstName: opts.firstName ?? 'Ravi',
    lastName: 'K',
    gender: 'male',
    dob: opts.dob,
    dod: opts.dod,
    isDeceased: Boolean(opts.dod),
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  };
}

function makeReminder(
  personId: string,
  type: ReminderType,
  timing: ReminderTiming = 'same-day',
  enabled = true
): Reminder {
  rid += 1;
  return {
    id: `rem-${rid}`,
    familyTreeId: 'tree-1',
    personId,
    type,
    timing,
    enabled,
    createdAt: '2026-01-01',
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 4, 15)); // 15 May 2026
});

afterEach(() => {
  vi.useRealTimers();
});

describe('getUpcomingReminders – birthdays', () => {
  it('fires a same-day birthday reminder today', () => {
    const p = makePerson('p1', { dob: '1990-05-15' });
    const res = getUpcomingReminders([makeReminder('p1', 'birthday')], [p]);

    expect(res).toHaveLength(1);
    expect(res[0].daysUntil).toBe(0);
    expect(res[0].year).toBe(2026);
    expect(res[0].label).toBe("Today is Ravi's 36th birthday");
  });

  it('reports an upcoming birthday with a countdown label', () => {
    const p = makePerson('p1', { dob: '1990-05-20' });
    const res = getUpcomingReminders([makeReminder('p1', 'birthday')], [p]);

    expect(res).toHaveLength(1);
    expect(res[0].daysUntil).toBe(5);
    expect(res[0].label).toBe("Ravi's 36th birthday in 5 days");
  });

  it('uses singular "day" when one day away', () => {
    const p = makePerson('p1', { dob: '1990-05-16' });
    const res = getUpcomingReminders([makeReminder('p1', 'birthday')], [p]);
    expect(res[0].label).toBe("Ravi's 36th birthday in 1 day");
  });

  it('excludes events outside the window', () => {
    const p = makePerson('p1', { dob: '1990-08-01' });
    expect(getUpcomingReminders([makeReminder('p1', 'birthday')], [p], 30)).toHaveLength(0);
  });

  it('rolls over to next year for a January birthday in late December', () => {
    vi.setSystemTime(new Date(2026, 11, 31)); // 31 Dec 2026
    const p = makePerson('p1', { dob: '1990-01-01' });
    const res = getUpcomingReminders([makeReminder('p1', 'birthday')], [p]);

    expect(res).toHaveLength(1);
    expect(res[0].year).toBe(2027);
    expect(res[0].daysUntil).toBe(1);
    expect(res[0].label).toBe("Ravi's 37th birthday in 1 day");
  });
});

describe('getUpcomingReminders – ordinals', () => {
  it.each([
    ['2025-05-15', "Today is Ravi's 1st birthday"],
    ['2023-05-15', "Today is Ravi's 3rd birthday"],
    ['2016-05-15', "Today is Ravi's 10th birthday"],
    ['2015-05-15', "Today is Ravi's 11th birthday"],
    ['2005-05-15', "Today is Ravi's 21st birthday"],
  ])('formats %s as "%s"', (dob, expected) => {
    const p = makePerson('p1', { dob });
    const res = getUpcomingReminders([makeReminder('p1', 'birthday')], [p]);
    expect(res[0].label).toBe(expected);
  });
});

describe('getUpcomingReminders – death anniversaries', () => {
  it('labels a same-day death anniversary', () => {
    const p = makePerson('p1', { dod: '2000-05-15' });
    const res = getUpcomingReminders([makeReminder('p1', 'death-anniversary')], [p]);

    expect(res).toHaveLength(1);
    expect(res[0].daysUntil).toBe(0);
    expect(res[0].label).toBe('Today is the 26th death anniversary of Ravi');
  });

  it('ignores a death anniversary when no date of death is set', () => {
    const p = makePerson('p1', { dob: '1990-05-15' });
    expect(getUpcomingReminders([makeReminder('p1', 'death-anniversary')], [p])).toHaveLength(0);
  });
});

describe('getUpcomingReminders – filtering and timing', () => {
  it('skips disabled reminders', () => {
    const p = makePerson('p1', { dob: '1990-05-15' });
    const res = getUpcomingReminders([makeReminder('p1', 'birthday', 'same-day', false)], [p]);
    expect(res).toHaveLength(0);
  });

  it('skips reminders for unknown persons', () => {
    const p = makePerson('p1', { dob: '1990-05-15' });
    expect(getUpcomingReminders([makeReminder('ghost', 'birthday')], [p])).toHaveLength(0);
  });

  it('skips birthdays of people without a date of birth', () => {
    const p = makePerson('p1');
    expect(getUpcomingReminders([makeReminder('p1', 'birthday')], [p])).toHaveLength(0);
  });

  it('advances the notify date by the reminder timing offset', () => {
    // Birthday is 22 May; a 7-day reminder should notify today (15 May)
    const p = makePerson('p1', { dob: '1990-05-22' });
    const res = getUpcomingReminders([makeReminder('p1', 'birthday', '7-days')], [p]);

    expect(res).toHaveLength(1);
    expect(res[0].daysUntil).toBe(0);            // days until it notifies
    expect(res[0].eventDate.getDate()).toBe(22); // daysUntil tracks the notify date, not the event
  });

  it('sorts results by days until notification', () => {
    const a = makePerson('a', { dob: '1990-05-25', firstName: 'A' });
    const b = makePerson('b', { dob: '1990-05-18', firstName: 'B' });
    const res = getUpcomingReminders(
      [makeReminder('a', 'birthday'), makeReminder('b', 'birthday')],
      [a, b]
    );
    expect(res.map(r => r.person.firstName)).toEqual(['B', 'A']);
  });
});
