import { useEffect, useSyncExternalStore } from 'react';
import { useData } from '../../app/store';
import {
  attachAgentBridge,
  cancelAgentFilePending,
  confirmAgentFileLoad,
  connectAgentFile,
  disconnectAgentFile,
  getAgentBridgeState,
  notifyAgentLocalDataChanged,
  subscribeAgentBridge,
} from './agentBridgeManager';

export function AiAgentsSection() {
  const { data, exportBackup, importBackup } = useData();
  const bridge = useSyncExternalStore(subscribeAgentBridge, getAgentBridgeState, getAgentBridgeState);
  const { supported, connected, pending, note, busy } = bridge;

  useEffect(() => {
    attachAgentBridge({ exportBackup, importBackup });
  }, [exportBackup, importBackup]);

  useEffect(() => {
    if (connected) notifyAgentLocalDataChanged();
  }, [data, connected]);

  const statusText = note
    ? note.text
    : connected
      ? `Файл подключён: ${connected.fileName} · синхронизация активна.`
      : 'Файл агента не подключён.';
  const statusIsError = note?.kind === 'alert';

  return (
    <section className="lg-card daily-stack" data-testid="ai-agents-section" aria-labelledby="ai-agents-title">
      <h2 id="ai-agents-title">AI-агенты</h2>
      <p className="lg-small">
        Локальная интеграция с AI-агентами без облака и сетевых запросов: агенты читают и изменяют ваши данные через
        локальный MCP-сервер или JSON-файл данных.
      </p>
      <div className="daily-stack" style={{ gap: 6 }}>
        <p className="lg-small">
          MCP-сервер (stdio): <code>npm run mcp</code>. Файл данных:{' '}
          <code>data/life-galaxy.json</code> или путь из переменной <code>LIFE_GALAXY_DATA</code> (формат — тот же
          JSON-бэкап Life Galaxy).
        </p>
        <p className="lg-muted lg-small">
          Инструменты MCP позволяют читать обзор и состояние, создавать и изменять сферы, цели, измерения, задачи,
          привычки и заметки. Данные остаются локальными: ничего не отправляется в интернет и не синхронизируется между
          устройствами.
        </p>
        <p className="lg-muted lg-small">
          Для агентов без MCP доступен CLI: <code>npm run agent -- --help</code>.
        </p>
      </div>

      <div className="daily-stack">
        <h3>Живой файл-мост</h3>
        <p className="lg-small">
          В Chrome/Edge на компьютере можно подключить файл агента (JSON-бэкап): локальные изменения автоматически
          записываются в файл, а изменения из файла подхватываются в приложение.
        </p>
        <div className="daily-form-actions">
          <button
            type="button"
            className="lg-btn lg-btn-primary"
            data-testid="agent-file-connect"
            onClick={() => void connectAgentFile()}
            disabled={!supported || busy || connected !== null || pending !== null}
          >
            Подключить файл агента
          </button>
          {connected ? (
            <button
              type="button"
              className="lg-btn"
              data-testid="agent-file-disconnect"
              onClick={() => void disconnectAgentFile()}
              disabled={busy}
            >
              Отключить
            </button>
          ) : null}
        </div>
        {!supported ? (
          <p className="lg-muted lg-small" data-testid="agent-bridge-unsupported">
            Живой мост доступен в Chrome/Edge на компьютере; на Android и в других браузерах используйте экспорт/импорт
            JSON.
          </p>
        ) : null}
      </div>

      {pending ? (
        <div
          className="lg-card-soft daily-confirm-inline"
          data-testid="agent-file-confirm"
          role="dialog"
          aria-labelledby="agent-file-confirm-title"
        >
          <h3 id="agent-file-confirm-title">Загрузить данные из файла?</h3>
          <p className="lg-small daily-break">
            Текущие данные в браузере будут заменены данными из файла «{pending.fileName}».
          </p>
          <div className="daily-form-actions">
            <button
              type="button"
              className="lg-btn lg-btn-primary"
              data-testid="agent-file-confirm-yes"
              onClick={() => void confirmAgentFileLoad()}
              disabled={busy}
            >
              Загрузить из файла
            </button>
            <button
              type="button"
              className="lg-btn"
              data-testid="agent-file-confirm-no"
              onClick={() => cancelAgentFilePending()}
              disabled={busy}
            >
              Отмена
            </button>
          </div>
        </div>
      ) : null}

      <p
        data-testid="agent-bridge-status"
        role={statusIsError ? 'alert' : 'status'}
        aria-live={statusIsError ? 'assertive' : 'polite'}
        className={statusIsError ? 'lg-error' : 'lg-small'}
      >
        {statusText}
      </p>

      <p className="lg-muted lg-small">
        Если живой мост недоступен (Android, другие браузеры), используйте экспорт и импорт резервной копии JSON в
        разделе «Резервная копия» выше — это тот же формат файла, что и у MCP-сервера.
      </p>
    </section>
  );
}
