import { cloudRequest, readCloudKey, saveCloudKey } from '../../persistence/cloudClient';
import { useEffect, useState, type ChangeEvent } from 'react';
import { useData } from '../../app/store';
import { toDateKey, validateBackup, type Backup } from '../../domain';
import { saveBackupJson } from '../../native/backupFiles';
import { getBrowserStorageInfo, requestPersistentStorage } from '../../persistence/browserStorage';
import { UpdatePanel } from '../updates/UpdatePanel';
import { AiAgentsSection } from './AiAgentsSection';
import { DotGoalsImport } from './DotGoalsImport';
import { APP_VERSION } from '../updates/version';
import '../today/daily-ui.css';

interface PendingImport {
  raw: unknown;
  fileName: string;
  backup: Backup;
}

interface StatusMessage {
  kind: 'error' | 'success';
  text: string;
}

interface StorageInfo {
  supported: boolean;
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
}

interface StorageNote {
  kind: 'status' | 'alert';
  text: string;
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

function formatBytes(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'нет данных';
  const format = (number: number) => number.toFixed(1).replace('.', ',');
  if (value < 1024) return `${Math.round(value)} Б`;
  if (value < 1024 * 1024) return `${format(value / 1024)} КБ`;
  if (value < 1024 * 1024 * 1024) return `${format(value / (1024 * 1024))} МБ`;
  return `${format(value / (1024 * 1024 * 1024))} ГБ`;
}

function CloudSettings() {
  const [connected, setConnected] = useState(() => Boolean(readCloudKey()));
  const [key, setKey] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onStatus = (event: Event) => setMessage((event as CustomEvent<string>).detail);
    window.addEventListener('life-galaxy-cloud-status', onStatus);
    return () => window.removeEventListener('life-galaxy-cloud-status', onStatus);
  }, []);

  return (
    <section className="lg-card daily-stack" aria-labelledby="cloud-settings-title">
      <h2 id="cloud-settings-title">Общий прогресс</h2>
      <p>Подключите один ключ Life Galaxy на ваших устройствах. Цели и прогресс будут синхронизироваться с Яндексом.</p>
      {connected ? (
        <button type="button" className="lg-btn" onClick={() => {
          saveCloudKey('');
          setConnected(false);
          setMessage('Синхронизация отключена.');
        }}>Отключить синхронизацию</button>
      ) : (
        <form className="daily-stack" onSubmit={async event => {
          event.preventDefault();
          setBusy(true);
          try {
            await cloudRequest(key.trim(), '/api/sync');
            saveCloudKey(key.trim());
            setKey('');
            setConnected(true);
            setMessage('Синхронизация подключена.');
          } catch (error) {
            setMessage(error instanceof Error ? error.message : 'Не удалось подключить синхронизацию.');
          } finally {
            setBusy(false);
          }
        }}>
          <label htmlFor="cloud-access-key">Ключ Life Galaxy</label>
          <input id="cloud-access-key" className="lg-input" type="password" autoComplete="off" value={key}
            onChange={event => setKey(event.target.value)} />
          <button type="submit" className="lg-btn" disabled={busy || !key.trim()}>Подключить синхронизацию</button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}

export function SettingsPage() {
  const { data, exportBackup, importBackup } = useData();
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [busy, setBusy] = useState(false);

  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);
  const [storageLoading, setStorageLoading] = useState(true);
  const [storageBusy, setStorageBusy] = useState(false);
  const [storageNote, setStorageNote] = useState<StorageNote | null>(null);

  useEffect(() => {
    if (!pending) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPending(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [pending]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const info = await getBrowserStorageInfo();
        if (!cancelled) setStorageInfo(info);
      } catch (error) {
        if (!cancelled) {
          setStorageNote({
            kind: 'alert',
            text: `Не удалось получить сведения о хранилище: ${errorText(error, 'неизвестная ошибка')}`,
          });
        }
      } finally {
        if (!cancelled) setStorageLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handlePersistStorage() {
    setStorageBusy(true);
    setStorageNote(null);
    try {
      const granted = await requestPersistentStorage();
      let info: StorageInfo | null = null;
      try {
        info = await getBrowserStorageInfo();
        setStorageInfo(info);
      } catch {
        // The persist result below is still meaningful even if re-reading usage failed.
      }
      const persisted = info ? info.persisted : granted;
      if (persisted === true || granted) {
        setStorageNote({
          kind: 'status',
          text: 'Данные защищены от автоматической очистки браузером.',
        });
      } else {
        setStorageNote({
          kind: 'status',
          text: 'Браузер не предоставил постоянное хранилище: данные могут быть удалены при очистке данных сайта. Делайте резервные копии.',
        });
      }
    } catch (error) {
      setStorageNote({
        kind: 'alert',
        text: `Не удалось запросить постоянное хранилище: ${errorText(error, 'неизвестная ошибка')}`,
      });
    } finally {
      setStorageBusy(false);
    }
  }

  if (!data) return null;

  const counts: { label: string; value: number }[] = [
    { label: 'Сферы', value: data.spheres.length },
    { label: 'Цели', value: data.goals.length },
    { label: 'Измерения', value: data.measurements.length },
    { label: 'Задачи', value: data.tasks.length },
    { label: 'Привычки', value: data.habits.length },
    { label: 'Дни привычек', value: data.habitDays.length },
    { label: 'Заметки', value: data.notes.length },
  ];

  async function handleExport() {
    setStatus(null);
    setBusy(true);
    try {
      const backup = await exportBackup();
      const json = JSON.stringify(backup, null, 2);
      const fileName = `life-galaxy-backup-${toDateKey()}.json`;
      // On web the helper returns 'web' without touching native plugins; on Android it saves and opens Share.
      const nativeResult = await saveBackupJson(fileName, json);
      if (nativeResult === 'shared') {
        setStatus({
          kind: 'success',
          text: 'Резервная копия сохранена. Выберите, куда сохранить или отправить файл.',
        });
        return;
      }
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus({
        kind: 'success',
        text: 'Резервная копия экспортирована: файл JSON скачан.',
      });
    } catch (error) {
      setStatus({
        kind: 'error',
        text: `Не удалось экспортировать резервную копию: ${errorText(error, 'неизвестная ошибка')}`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setPending(null);
    setStatus(null);
    try {
      const text = await file.text();
      input.value = '';
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        setStatus({
          kind: 'error',
          text: 'Файл не является корректным JSON. Существующие данные не изменены.',
        });
        return;
      }
      const validation = validateBackup(raw);
      if (!validation.ok) {
        const details = validation.errors.slice(0, 6).join('; ');
        setStatus({
          kind: 'error',
          text: `Файл резервной копии не прошёл проверку: ${details || 'неизвестный формат'}. Существующие данные не изменены.`,
        });
        return;
      }
      setPending({ raw, fileName: file.name, backup: validation.backup });
    } catch (error) {
      input.value = '';
      setStatus({
        kind: 'error',
        text: `Не удалось прочитать файл: ${errorText(error, 'неизвестная ошибка')}. Существующие данные не изменены.`,
      });
    }
  }

  async function handleImportConfirm() {
    if (!pending) return;
    const raw = pending.raw;
    setPending(null);
    setStatus(null);
    setBusy(true);
    try {
      await importBackup(raw);
      setStatus({
        kind: 'success',
        text: 'Импорт выполнен. Данные восстановлены из резервной копии.',
      });
    } catch (error) {
      setStatus({
        kind: 'error',
        text: `Не удалось импортировать резервную копию: ${errorText(error, 'неизвестная ошибка')}. Существующие данные не изменены.`,
      });
    } finally {
      setBusy(false);
    }
  }

  function handleImportCancel() {
    setPending(null);
    setStatus({ kind: 'success', text: 'Импорт отменён. Существующие данные не изменены.' });
  }

  const storageUsageText =
    storageInfo && storageInfo.supported
      ? `Использовано: ${formatBytes(storageInfo.usage)} из ${formatBytes(storageInfo.quota)}`
      : 'Использование хранилища: нет данных';
  const storagePersistedText =
    storageInfo?.persisted === true
      ? 'Постоянное хранилище: включено'
      : storageInfo?.persisted === false
        ? 'Постоянное хранилище: не включено'
        : 'Постоянное хранилище: нет данных';
  const canPersist =
    typeof navigator !== 'undefined' &&
    typeof (navigator.storage as StorageManager | undefined)?.persist === 'function';
  const storageStatusText = storageNote
    ? storageNote.text
    : storageLoading
      ? 'Проверяем хранилище…'
      : storageInfo?.supported
        ? storageInfo.persisted === true
          ? 'Постоянное хранилище включено: данные защищены от автоматической очистки.'
          : 'Постоянное хранилище ещё не запрашивалось.'
        : 'Постоянное хранилище недоступно в этом браузере.';

  const pendingCounts = pending
    ? [
        ['сфер', pending.backup.data.spheres.length],
        ['целей', pending.backup.data.goals.length],
        ['измерений', pending.backup.data.measurements.length],
        ['задач', pending.backup.data.tasks.length],
        ['привычек', pending.backup.data.habits.length],
        ['дней привычек', pending.backup.data.habitDays.length],
        ['заметок', pending.backup.data.notes.length],
        ['обзоров', pending.backup.data.reviews?.length ?? 0],
      ]
    : [];

  return (
    <section className="lg-page daily-ui" aria-labelledby="settings-title">
      <div className="lg-page-head">
        <div>
          <h1 id="settings-title">Настройки</h1>
          <p className="lg-page-subtitle">Данные, резервная копия и обновления приложения</p>
        </div>
        <p className="lg-muted lg-small" data-testid="app-version">
          Версия приложения: {APP_VERSION}
        </p>
      </div>

      <section className="lg-card daily-stack" aria-labelledby="settings-data-title">
        <h2 id="settings-data-title">Данные в профиле</h2>
        <p className="lg-muted lg-small">
          Все данные хранятся локально на устройстве. Экспорт создаёт резервную копию в формате JSON.
        </p>
        <dl className="daily-counts" data-testid="backup-counts">
          {counts.map((item) => (
            <div key={item.label} className="daily-count">
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="lg-card daily-stack" aria-labelledby="backup-title">
        <h2 id="backup-title">Резервная копия</h2>
        <div className="daily-stack">
          <h3>Экспорт</h3>
          <p className="lg-muted lg-small">Скачайте файл JSON со всеми сферами, целями, измерениями, задачами, привычками и заметками.</p>
          <div className="daily-form-actions">
            <button
              type="button"
              className="lg-btn lg-btn-primary"
              data-testid="backup-export"
              onClick={() => void handleExport()}
              disabled={busy}
            >
              Экспортировать бэкап
            </button>
          </div>
        </div>

        <hr className="lg-divider" />

        <div className="daily-stack">
          <h3>Импорт</h3>
          <p className="lg-muted lg-small">
            Импорт заменяет текущие данные содержимым файла. Перед заменой появится запрос подтверждения.
          </p>
          <div className="lg-field">
            <label htmlFor="backup-import-input">Файл резервной копии (JSON)</label>
            <input
              id="backup-import-input"
              data-testid="backup-import-input"
              className="lg-input"
              type="file"
              accept=".json,application/json"
              onChange={(event) => void handleFileChange(event)}
              disabled={busy}
            />
          </div>

          {status ? (
            <p
              data-testid="backup-status"
              role={status.kind === 'error' ? 'alert' : 'status'}
              aria-live={status.kind === 'error' ? 'assertive' : 'polite'}
              className={status.kind === 'error' ? 'lg-error' : 'lg-small'}
            >
              {status.text}
            </p>
          ) : null}

          {pending ? (
            <div
              className="lg-card-soft daily-confirm-inline"
              role="dialog"
              aria-labelledby="backup-confirm-title"
              data-testid="backup-import-confirm-box"
            >
              <h3 id="backup-confirm-title">Подтвердите импорт</h3>
              <p className="lg-small daily-break">
                Файл «{pending.fileName}» прошёл проверку. Текущие данные будут заменены данными из файла:{' '}
                {pendingCounts.map(([label, value]) => `${String(label)}: ${String(value)}`).join(', ')}.
              </p>
              <div className="daily-form-actions">
                <button
                  type="button"
                  className="lg-btn lg-btn-primary"
                  data-testid="backup-import-confirm"
                  onClick={() => void handleImportConfirm()}
                  disabled={busy}
                >
                  Импортировать
                </button>
                <button
                  type="button"
                  className="lg-btn"
                  data-testid="backup-import-cancel"
                  onClick={handleImportCancel}
                  disabled={busy}
                >
                  Отмена
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <CloudSettings />
      <AiAgentsSection />
      <DotGoalsImport />

      <section className="lg-card daily-stack" data-testid="web-portal-info" aria-labelledby="web-portal-title">
        <h2 id="web-portal-title">Веб-портал в браузере</h2>
        <p className="lg-small">
          Данные хранятся локально в этом браузере (IndexedDB) и не отправляются на сервер. Здесь нет синхронизации
          между устройствами и браузерами: изменения не переносятся автоматически.
        </p>
        <p className="lg-muted lg-small">
          Для переноса на другое устройство или в другое приложение используйте экспорт и импорт резервной копии.
          Чтобы открывать Life Galaxy как приложение, установите его как PWA через меню браузера («Установить
          приложение» или «Добавить на главный экран»).
        </p>
        <p className="lg-small" data-testid="storage-usage">
          {storageUsageText}
        </p>
        <p className="lg-muted lg-small">{storagePersistedText}</p>
        {storageInfo?.supported && canPersist && storageInfo.persisted !== true ? (
          <div className="daily-form-actions">
            <button
              type="button"
              className="lg-btn"
              data-testid="storage-persist"
              onClick={() => void handlePersistStorage()}
              disabled={storageBusy}
            >
              Защитить данные от очистки
            </button>
          </div>
        ) : null}
        <p
          data-testid="storage-status"
          role={storageNote?.kind === 'alert' ? 'alert' : 'status'}
          aria-live={storageNote?.kind === 'alert' ? 'assertive' : 'polite'}
          className={storageNote?.kind === 'alert' ? 'lg-error' : 'lg-small'}
        >
          {storageStatusText}
        </p>
      </section>

      <UpdatePanel />
    </section>
  );
}
