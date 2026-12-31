import { Capacitor } from '@capacitor/core';
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';

export interface Reminder {
  key: string;
  at: number;
  title: string;
  body: string;
  dailyAt?: string;
  href?: string;
}

export const hasNativeReminders = Capacitor.getPlatform() === 'android';

export async function notificationPermission(request = false) {
  if (hasNativeReminders) {
    const { display } = request
      ? await LocalNotifications.requestPermissions()
      : await LocalNotifications.checkPermissions();
    return display;
  }
  if (typeof Notification === 'undefined') return 'unavailable';
  if (request && Notification.permission === 'default') return Notification.requestPermission();
  return Notification.permission;
}

let nativeQueue = Promise.resolve();

export function syncNativeReminders(reminders: Reminder[]): Promise<void> {
  const update = nativeQueue.catch(() => undefined).then(async () => {
    if (!hasNativeReminders) return;
    const permission = await notificationPermission();
    const wanted = new Map(
      reminders.filter((item) => permission === 'granted' && (item.dailyAt || item.at > Date.now()))
        .sort((a, b) => a.at - b.at)
        .slice(0, 200)
        .map((item) => [item.key, item]),
    );
    const { notifications } = await LocalNotifications.getPending();
    const remove: { id: number }[] = [];
    const usedIds = new Set(notifications.map((item) => item.id));
    for (const notification of notifications) {
      const extra = notification.extra;
      if (extra?.owner !== 'life-galaxy-reminders') continue;
      const desired = wanted.get(extra.key);
      if (desired && (desired.dailyAt ? extra.dailyAt === desired.dailyAt : extra.at === desired.at) &&
          notification.title === desired.title && notification.body === desired.body) {
        wanted.delete(desired.key);
      } else {
        remove.push({ id: notification.id });
      }
    }
    if (remove.length) await LocalNotifications.cancel({ notifications: remove });

    let id = 1;
    const schedule: LocalNotificationSchema[] = [];
    for (const item of wanted.values()) {
      if (!item.dailyAt && item.at <= Date.now()) continue;
      const [hour, minute] = item.dailyAt?.split(':').map(Number) ?? [];
      while (usedIds.has(id)) id += 1;
      schedule.push({
        id: id++,
        title: item.title,
        body: item.body,
        schedule: item.dailyAt ? { on: { hour, minute, second: 0 } } : { at: new Date(item.at), allowWhileIdle: true },
        extra: { owner: 'life-galaxy-reminders', key: item.key, at: item.at, dailyAt: item.dailyAt, openCheckIn: Boolean(item.dailyAt) },
      });
    }
    if (schedule.length) await LocalNotifications.schedule({ notifications: schedule });
  });
  nativeQueue = update;
  return update;
}

export function listenForCheckInReminder(open: () => void) {
  return LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
    if (notification.extra?.owner === 'life-galaxy-reminders' && notification.extra.openCheckIn) open();
  });
}

export async function showBrowserReminder(item: Reminder): Promise<void> {
  if (hasNativeReminders || await notificationPermission() !== 'granted') return;
  const registration = await navigator.serviceWorker?.getRegistration();
  const options = { body: item.body, tag: item.key, data: item.href ? { lifeGalaxyHref: item.href } : undefined };
  if (registration?.active) await registration.showNotification(item.title, options);
  else {
    const notification = new Notification(item.title, options);
    const href = item.href;
    if (href) notification.onclick = () => {
      window.focus();
      window.location.hash = href;
      notification.close();
    };
  }
}
