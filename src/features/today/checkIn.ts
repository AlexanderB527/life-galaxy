import { isReminderTime, toDateKey } from '../../domain';

export const CHECK_IN_SETTING = 'life-galaxy:check-in-time';
export const CHECK_IN_EVENT = 'life-galaxy:check-in-change';
export const CHECK_IN_TITLE = 'Как прошёл день?';
export const CHECK_IN_BODY = 'Расскажите агенту, что удалось сделать и какой результат получили.';

export function readCheckInTime(): string {
  try {
    const time = localStorage.getItem(CHECK_IN_SETTING);
    return isReminderTime(time) ? time : '';
  } catch {
    return '';
  }
}

export function saveCheckInTime(time: string) {
  if (time && !isReminderTime(time)) return;
  if (time) localStorage.setItem(CHECK_IN_SETTING, time);
  else localStorage.removeItem(CHECK_IN_SETTING);
  window.dispatchEvent(new Event(CHECK_IN_EVENT));
}

export function checkInHref(date = toDateKey()): string {
  return '#/galaxy?checkIn=' + date;
}
