import { readCloudKey } from '../../persistence/cloudClient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../../app/store';
import { eveningJournal, taskReminderAt, toDateKey } from '../../domain';
import {
  hasNativeReminders,
  notificationPermission,
  listenForCheckInReminder,
  showBrowserReminder,
  syncNativeReminders,
  type Reminder,
} from '../../native/taskNotifications';
import { FOCUS_EVENT, FOCUS_STORAGE, readFocus, remainingTime, saveFocus, startFocusPhase } from './focusTimer';

import { CHECK_IN_BODY, CHECK_IN_EVENT, CHECK_IN_SETTING, CHECK_IN_TITLE, checkInHref, readCheckInTime } from './checkIn';

const DELIVERED_KEY = 'life-galaxy:delivered-reminders';
const DAY_MS = 86_400_000;
let delivered: Record<string, number> = {};

function takeDueReminders(items: Reminder[], now: number) {
  const due = items.filter((item) => item.at <= now && item.at > now - DAY_MS);
  if (!due.length) return [];
  let previous = delivered;
  try {
    previous = { ...delivered, ...(JSON.parse(localStorage.getItem(DELIVERED_KEY) ?? '{}') ?? {}) };
  } catch {
    // Keep serving reminders if the previous delivery cache cannot be read.
  }
  const unseen = due.filter((item) => previous[item.key] !== item.at);
  if (unseen.length) {
    const recent = Object.fromEntries(Object.entries(previous).filter(([, at]) => at > now - DAY_MS));
    for (const item of unseen) recent[item.key] = item.at;
    delivered = recent;
    try {
      localStorage.setItem(DELIVERED_KEY, JSON.stringify(recent));
    } catch {
      // The current tab can still deduplicate delivery in memory.
    }
  }
  return unseen;
}

export function TaskTools() {
  const { data, saveItem } = useData();
  const reviewInFlight = useRef<string | null>(null);
  const [session, setSession] = useState(readFocus);
  const [now, setNow] = useState(Date.now);
  const [notice, setNotice] = useState<Reminder[]>([]);
  const [checkInTime, setCheckInTime] = useState(readCheckInTime);
  const day = toDateKey(new Date(now));
  const [permission, setPermission] = useState('');
  const [scheduleError, setScheduleError] = useState('');
  const tasks = data?.tasks;
  const focusTask = tasks?.find((task) => task.id === session?.taskId && task.status === 'planned');
  const reminders = useMemo(() => {
    const items: Reminder[] = [];
    for (const task of tasks ?? []) {
      const at = taskReminderAt(task);
      if (at !== null) items.push({ key: `task:${task.id}`, at, title: 'Напоминание о задаче', body: task.title });
    }
    if (checkInTime) {
      items.push({ key: 'daily-check-in', at: new Date(day + 'T' + checkInTime).getTime(),
        title: CHECK_IN_TITLE, body: CHECK_IN_BODY, dailyAt: checkInTime, href: checkInHref(day) });
    }
    if (session?.endsAt && focusTask) {
      items.push({
        key: `pomodoro:${session.taskId}:${session.phase}`,
        at: session.endsAt,
        title: session.phase === 'focus' ? 'Pomodoro завершён' : 'Перерыв завершён',
        body: focusTask.title,
      });
    }
    return items;
  }, [tasks, session, focusTask, day, checkInTime]);

  useEffect(() => {
    function refresh() {
      setSession(readFocus());
      setCheckInTime(readCheckInTime());
      setNow(Date.now());
    }
    function onStorage(event: StorageEvent) {
      if (event.key === FOCUS_STORAGE || event.key === CHECK_IN_SETTING || event.key === null) refresh();
    }
    window.addEventListener(FOCUS_EVENT, refresh);
    window.addEventListener(CHECK_IN_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(FOCUS_EVENT, refresh);
      window.removeEventListener(CHECK_IN_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (!hasNativeReminders) return;
    const listener = listenForCheckInReminder(() => { window.location.hash = checkInHref(); }).catch(() => undefined);
    return () => { void listener.then(handle => handle?.remove()).catch(() => undefined); };
  }, []);

  useEffect(() => {
    if (data && session && !focusTask) saveFocus(null);
  }, [data, session, focusTask]);

  useEffect(() => {
    if (!data) return;
    let active = true;
    const check = () => {
      void notificationPermission().then((value) => {
        if (active) setPermission(value);
      }).catch(() => {
        if (active) setPermission('unavailable');
      });
    };
    check();
    window.addEventListener('focus', check);
    return () => {
      active = false;
      window.removeEventListener('focus', check);
    };
  }, [Boolean(data)]);

  useEffect(() => {
    if (!tasks || !hasNativeReminders) return;
    let active = true;
    function sync() {
      void syncNativeReminders(reminders).then(() => {
        if (active) setScheduleError('');
      }).catch(() => {
        if (active) setScheduleError('Не удалось обновить системные напоминания.');
      });
    }
    sync();
    window.addEventListener('focus', sync);
    return () => {
      active = false;
      window.removeEventListener('focus', sync);
    };
  }, [tasks, reminders, permission]);

  useEffect(() => {
    if (!session?.endsAt && !reminders.length) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (hasNativeReminders && permission === 'granted') return;
      const due = takeDueReminders(reminders, time);
      if (due.length) {
        setNotice(previous => [...previous.filter(item => !due.some(next => next.key === item.key)), ...due]);
        for (const item of due) void showBrowserReminder(item).catch(() => undefined);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [reminders, session?.endsAt, permission]);

  useEffect(() => {
    if (!data || !checkInTime || readCloudKey()) return;
    const run = () => {
      const current = new Date();
      const date = toDateKey(current);
      if (current.getTime() < new Date(date + 'T' + checkInTime).getTime() || reviewInFlight.current === date ||
          data.notes.some(note => note.journalKind === 'review' && note.occurredOn === date)) return;
      const review = eveningJournal(data, date);
      if (!review) return;
      reviewInFlight.current = date;
      void saveItem('notes', review).catch(() => { reviewInFlight.current = null; });
    };
    run();
    const timer = window.setInterval(run, 15_000);
    window.addEventListener('focus', run);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', run); };
  }, [data, checkInTime, saveItem]);

  const checkInLink = notice.find(item => item.href)?.href;
  const seconds = session ? Math.ceil(remainingTime(session, now) / 1000) : 0;
  const needsPermission = reminders.some((item) => (item.dailyAt || item.at > now)) && permission !== 'granted';
  if (!data || (!notice.length && !needsPermission && !scheduleError && (!session || !focusTask))) return null;

  async function enableNotifications() {
    try {
      setPermission(await notificationPermission(true));
    } catch {
      setPermission('unavailable');
    }
  }

  return (
    <section className="lg-card daily-stack task-tools" aria-label="Концентрация и напоминания">
      {notice.length > 0 && (
        <div className="lg-row">
          <div role="status">
            {notice.map(item => <p key={item.key}>{item.title} {item.body}</p>)}
          </div>
          {checkInLink && (
            <a className="lg-btn lg-btn-sm" href={checkInLink} onClick={() => setNotice([])}>Рассказать агенту</a>
          )}
          <button type="button" className="lg-btn lg-btn-sm" onClick={() => setNotice([])}>Закрыть сообщение</button>
        </div>
      )}
      {scheduleError && <p role="alert">{scheduleError}</p>}
      {needsPermission && permission && (
        <div className="lg-row">
          <p className="lg-muted lg-small">
            {permission === 'denied' || permission === 'unavailable'
              ? 'Системные уведомления недоступны. Напоминания видны в открытом приложении.'
              : 'Разрешите системные уведомления для напоминаний.'}
          </p>
          {permission !== 'denied' && permission !== 'unavailable' && (
            <button type="button" className="lg-btn lg-btn-sm" onClick={() => void enableNotifications()}>
              Разрешить уведомления
            </button>
          )}
        </div>
      )}
      {session && focusTask && (
        <div id="task-focus" className="daily-stack" tabIndex={-1}>
          <strong className="daily-break">Pomodoro · {focusTask.title}</strong>
          <p className="lg-small">
            {session.phase === 'focus' ? 'Концентрация' : 'Перерыв'} · {seconds === 0 ? 'Завершён' : (
              <span role="timer" className="lg-focus-clock">
                {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
              </span>
            )}
          </p>
          <div className="lg-row">
            {seconds === 0 ? (
              <button type="button" className="lg-btn lg-btn-sm"
                onClick={() => startFocusPhase(session.taskId, session.phase === 'focus' ? 'break' : 'focus')}>
                {session.phase === 'focus' ? 'Начать перерыв' : 'Начать Pomodoro'}
              </button>
            ) : session.endsAt === null ? (
              <button type="button" className="lg-btn lg-btn-sm"
                onClick={() => saveFocus({ ...session, endsAt: Date.now() + session.remainingMs })}>
                Продолжить
              </button>
            ) : (
              <button type="button" className="lg-btn lg-btn-sm"
                onClick={() => saveFocus({ ...session, endsAt: null, remainingMs: remainingTime(session, Date.now()) })}>
                Пауза
              </button>
            )}
            <button type="button" className="lg-btn lg-btn-sm" onClick={() => saveFocus(null)}>Сбросить таймер</button>
          </div>
        </div>
      )}
    </section>
  );
}
