/**
 * Reminder engine: checks upcoming birthdays / death anniversaries.
 */
import type { Person, Reminder, ReminderTiming } from '../types';
import { t as defaultTranslator } from '../i18n';

export interface UpcomingReminder {
  reminder: Reminder;
  person: Person;
  eventDate: Date;
  daysUntil: number;
  label: string;   // e.g. "Today is Ravi's 45th Birthday"
  year: number;    // the year of the occurrence
}

type TranslatorFn = (key: string, params?: Record<string, string | number>) => string;

function timingDays(timing: ReminderTiming): number {
  switch (timing) {
    case 'same-day': return 0;
    case '1-day': return 1;
    case '3-days': return 3;
    case '7-days': return 7;
  }
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Returns reminders that fire within the next `windowDays` days */
export function getUpcomingReminders(
  reminders: Reminder[],
  persons: Person[],
  windowDays = 30,
  translate: TranslatorFn = defaultTranslator
): UpcomingReminder[] {
  const personMap = new Map(persons.map(p => [p.id, p]));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const results: UpcomingReminder[] = [];

  for (const reminder of reminders) {
    if (!reminder.enabled) continue;
    const person = personMap.get(reminder.personId);
    if (!person) continue;

    const dateStr = reminder.type === 'birthday' ? person.dob : person.dod;
    if (!dateStr) continue;

    const eventBase = new Date(dateStr);
    if (isNaN(eventBase.getTime())) continue;

    // Find the next occurrence this year or next year
    const thisYear = today.getFullYear();
    for (const year of [thisYear, thisYear + 1]) {
      const occurrence = new Date(year, eventBase.getMonth(), eventBase.getDate());
      occurrence.setHours(0, 0, 0, 0);

      const notifyDate = new Date(occurrence);
      notifyDate.setDate(occurrence.getDate() - timingDays(reminder.timing));
      notifyDate.setHours(0, 0, 0, 0);

      const daysUntilNotify = Math.round((notifyDate.getTime() - today.getTime()) / 86400000);
      if (daysUntilNotify >= 0 && daysUntilNotify <= windowDays) {
        const yearsElapsed = year - eventBase.getFullYear();
        const ord = ordinal(yearsElapsed);
        let label = '';
        if (reminder.type === 'birthday') {
          label = daysUntilNotify === 0
            ? translate('reminders.todayBirthdayLabel', { name: person.firstName, ordinal: ord })
            : translate('reminders.futureBirthdayLabel', {
                name: person.firstName,
                ordinal: ord,
                days: daysUntilNotify,
                s: daysUntilNotify === 1 ? '' : 's',
              });
        } else {
          label = daysUntilNotify === 0
            ? translate('reminders.todayAnniversaryLabel', { name: person.firstName, ordinal: ord })
            : translate('reminders.futureAnniversaryLabel', {
                name: person.firstName,
                ordinal: ord,
                days: daysUntilNotify,
                s: daysUntilNotify === 1 ? '' : 's',
              });
        }
        results.push({ reminder, person, eventDate: occurrence, daysUntil: daysUntilNotify, label, year });
        break; // only add once
      }
    }
  }

  results.sort((a, b) => a.daysUntil - b.daysUntil);
  return results;
}

/** Request browser notification permission and schedule a local notification if permitted */
export async function requestNotificationPermission(): Promise<boolean> {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const result = await Notification.requestPermission();
  return result === 'granted';
}

export function fireNotification(title: string, body: string, icon = `${import.meta.env.BASE_URL}icons/icon-192.svg`): void {
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    new Notification(title, { body, icon });
  }
}
