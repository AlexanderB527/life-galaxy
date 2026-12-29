import { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginListenerHandle } from '@capacitor/core';
import { isAndroidNative, Updater } from '../../native/updater';
import { RELEASES_PAGE_URL, type ReleaseAsset } from './release';
import { checkForUpdate } from './updateCheck';
import { APP_VERSION } from './version';

type Phase =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'available'
  | 'downloading'
  | 'installer'
  | 'permission'
  | 'error'
  | 'web_only'
  | 'no_apk';

interface AvailableUpdate {
  currentVersion: string;
  latestVersion: string;
  apk: ReleaseAsset;
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}

export function UpdatePanel() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  const [currentVersion, setCurrentVersion] = useState(APP_VERSION);
  const mounted = useRef(true);
  const progressHandle = useRef<PluginListenerHandle | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const handle = progressHandle.current;
      progressHandle.current = null;
      if (handle) void handle.remove().catch(() => undefined);
    };
  }, []);

  const native = isAndroidNative();

  const handleCheck = useCallback(async () => {
    if (phase === 'checking' || phase === 'downloading') return;
    setUpdate(null);
    setProgress(null);

    if (!native) {
      setPhase('web_only');
      setMessage('Обновления APK доступны только в Android-приложении. В браузере используется веб-версия.');
      return;
    }

    setPhase('checking');
    setMessage('Проверяем обновления…');

    let installedVersion = APP_VERSION;
    try {
      const info = await Updater.getAppVersion();
      if (info && typeof info.versionName === 'string' && info.versionName.trim()) {
        installedVersion = info.versionName.trim();
      }
    } catch {
      // Fall back to the bundled version if the native call is unavailable.
    }
    if (mounted.current) setCurrentVersion(installedVersion);

    const result = await checkForUpdate(installedVersion);
    if (!mounted.current) return;

    switch (result.status) {
      case 'up_to_date':
        setPhase('up_to_date');
        setMessage(`Установлена последняя версия: ${result.currentVersion}.`);
        break;
      case 'update_available':
        setUpdate({
          currentVersion: result.currentVersion,
          latestVersion: result.latestVersion,
          apk: result.apk,
        });
        setPhase('available');
        setMessage(`Доступно обновление: ${result.currentVersion} → ${result.latestVersion}.`);
        break;
      case 'no_apk':
        setPhase('no_apk');
        setMessage(`Вышла версия ${result.latestVersion}, но в релизе нет APK-файла. Попробуйте позже.`);
        break;
      case 'error':
        setPhase('error');
        setMessage(result.message);
        break;
    }
  }, [native, phase]);

  const handleInstall = useCallback(async () => {
    if (!update || phase === 'downloading') return;
    setPhase('downloading');
    setProgress(0);
    setMessage(`Скачиваем обновление ${update.latestVersion}…`);

    try {
      if (progressHandle.current) {
        await progressHandle.current.remove().catch(() => undefined);
        progressHandle.current = null;
      }
      progressHandle.current = await Updater.addListener('downloadProgress', (data) => {
        if (!mounted.current) return;
        if (data && typeof data.percent === 'number' && Number.isFinite(data.percent)) {
          setProgress(Math.max(0, Math.min(100, Math.round(data.percent))));
        }
      });

      const result = await Updater.downloadAndInstall({
        url: update.apk.downloadUrl,
        fileName: update.apk.name,
      });
      if (!mounted.current) return;

      if (result && result.status === 'permission_required') {
        setPhase('permission');
        setProgress(null);
        setMessage(
          'Разрешите установку из неизвестных источников для Life Galaxy в открывшихся настройках, затем нажмите «Скачать и установить» ещё раз.',
        );
        return;
      }
      setPhase('installer');
      setProgress(100);
      setMessage('Установщик Android открыт. Подтвердите установку обновления.');
    } catch (error) {
      if (!mounted.current) return;
      setPhase('error');
      setProgress(null);
      setMessage(errorMessage(error, 'Не удалось скачать обновление. Проверьте интернет и попробуйте ещё раз.'));
    } finally {
      const handle = progressHandle.current;
      progressHandle.current = null;
      if (handle) void handle.remove().catch(() => undefined);
    }
  }, [phase, update]);

  const busy = phase === 'checking' || phase === 'downloading';
  const showInstall =
    update !== null &&
    (phase === 'available' || phase === 'permission' || phase === 'error' || phase === 'downloading');
  const isError = phase === 'error' || phase === 'no_apk';

  return (
    <section className="lg-card" aria-labelledby="updates-title" data-testid="update-panel">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2 id="updates-title">Обновления</h2>
        <p className="lg-muted lg-small" data-testid="update-current-version">
          Текущая версия: {currentVersion}
        </p>
        {!native ? (
          <p className="lg-muted lg-small">
            В браузере доступна веб-версия: она обновляется автоматически при перезагрузке страницы.
            APK-обновления устанавливаются только в Android-приложении.
          </p>
        ) : null}

        <div className="lg-row" style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="lg-btn lg-btn-primary"
            onClick={handleCheck}
            disabled={busy}
            aria-busy={phase === 'checking'}
            data-testid="update-check"
          >
            {phase === 'checking' ? 'Проверка…' : 'Проверить обновления'}
          </button>
          {showInstall ? (
            <button
              type="button"
              className="lg-btn"
              onClick={handleInstall}
              disabled={busy}
              aria-busy={phase === 'downloading'}
              data-testid="update-install"
            >
              {phase === 'downloading'
                ? progress !== null
                  ? `Скачивание… ${progress}%`
                  : 'Скачивание…'
                : 'Скачать и установить'}
            </button>
          ) : null}
        </div>

        {phase === 'downloading' && progress !== null ? (
          <progress
            max={100}
            value={progress}
            aria-label="Прогресс скачивания обновления"
            style={{ width: '100%', height: 12 }}
          />
        ) : null}

        <div
          role={isError ? 'alert' : 'status'}
          aria-live={isError ? 'assertive' : 'polite'}
          data-testid="update-status"
          data-phase={phase}
        >
          {message ? (
            <p className={isError ? 'lg-error' : 'lg-small'}>{message}</p>
          ) : (
            <p className="lg-muted lg-small">
              Проверка выполняется только по кнопке. Приложение не отправляет ваши данные.
            </p>
          )}
        </div>

        {phase === 'web_only' || !native ? (
          <p className="lg-small">
            <a href={RELEASES_PAGE_URL} target="_blank" rel="noopener noreferrer" data-testid="update-releases-link">
              Открыть страницу релизов на GitHub
            </a>
          </p>
        ) : null}
      </div>
    </section>
  );
}
