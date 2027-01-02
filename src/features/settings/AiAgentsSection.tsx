import { EVENING_SCHEDULE_ID, nowIso } from '../../domain';
import { checkInHref, readCheckInTime, saveCheckInTime } from '../today/checkIn';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useData } from '../../app/store';
import { plannerInstructions } from '../galaxy/plannerInstructions';
import { checkPlannerConnection, getPlannerInstruction, savePlannerInstruction, supportsPlannerTransport } from '../galaxy/plannerClient';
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
  const { data, exportBackup, importBackup, saveItem, removeItem } = useData();
  const bridge = useSyncExternalStore(subscribeAgentBridge, getAgentBridgeState, getAgentBridgeState);
  const { supported, connected, pending, note, busy } = bridge;
  const [plannerStatus, setPlannerStatus] = useState('');
  const [checkingPlanner, setCheckingPlanner] = useState(false);
  const [plannerInstruction, setPlannerInstruction] = useState(getPlannerInstruction);

  useEffect(() => {
    attachAgentBridge({ exportBackup, importBackup: (raw) => importBackup(raw, true) });
  }, [exportBackup, importBackup]);

  useEffect(() => {
    if (connected) notifyAgentLocalDataChanged();
  }, [data, connected]);

  const statusText = note
    ? note.text
    : connected
      ? `Файл подключён: ${connected.fileName} · синхронизация активна.`
      : 'Файл агента не подключён.';
  const [checkInTime, setCheckInTime] = useState(readCheckInTime);
  const [checkInStatus, setCheckInStatus] = useState('');
  async function setReminder(time: string) {
    try {
      if (time) {
        const timestamp = nowIso();
        await saveItem('notes', { id: EVENING_SCHEDULE_ID, journalKind: 'schedule', title: time,
          body: Intl.DateTimeFormat().resolvedOptions().timeZone, sphereId: null, goalId: null,
          createdAt: timestamp, updatedAt: timestamp });
      } else if (data?.notes.some(note => note.id === EVENING_SCHEDULE_ID)) {
        await removeItem('notes', EVENING_SCHEDULE_ID);
      }
      saveCheckInTime(time);
      setCheckInTime(time);
      setCheckInStatus(time ? 'Ежедневное напоминание включено.' : 'Ежедневное напоминание выключено.');
    } catch {
      setCheckInStatus('Не удалось сохранить время напоминания.');
    }
  }
  const statusIsError = note?.kind === 'alert';

  return (
    <section className="lg-card daily-stack" data-testid="ai-agents-section" aria-labelledby="ai-agents-title">
      <h2 id="ai-agents-title">AI-агенты</h2>
      <div className="daily-stack">
        <h3>Встроенный планировщик</h3>
        <form className="daily-stack" onSubmit={(event) => {
          event.preventDefault();
          setReminder(checkInTime);
        }}>
          <label htmlFor="agent-check-in-time">Напоминание «Как прошёл день?»</label>
          <div className="lg-row">
            <input id="agent-check-in-time" className="lg-input" type="time" required
              value={checkInTime} onChange={(event) => setCheckInTime(event.target.value)} />
            <button type="submit" className="lg-btn">Включить ежедневно</button>
            <button type="button" className="lg-btn" onClick={() => setReminder('')}>Выключить</button>
            <a className="lg-btn" href={checkInHref()}>Подвести итоги сейчас</a>
          </div>
          {checkInStatus && <p role="status">{checkInStatus}</p>}
        </form>
        <details>
          <summary>Прочитать инструкцию агента</summary>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{plannerInstructions(false, true, true)}</pre>
        </details>
        <p className="lg-small">Локальный помощник доступен в разделе «Сегодня» и в созвездиях. В чате галактики сообщение и выбранный контекст отправляются в OpenCode Go по кнопке «Отправить». В остальных чатах доступен предпросмотр.</p>
        {supportsPlannerTransport() && <button type="button" className="lg-btn" disabled={checkingPlanner} onClick={async () => {
          setCheckingPlanner(true);
          try {
            setPlannerStatus(await checkPlannerConnection());
          } catch (reason) {
            setPlannerStatus(reason instanceof Error ? reason.message : String(reason));
          } finally {
            setCheckingPlanner(false);
          }
        }}>Проверить связь с OpenCode</button>}
        {supportsPlannerTransport() && <form className="daily-stack" onSubmit={(event) => {
          event.preventDefault();
          try {
            savePlannerInstruction(plannerInstruction);
            setPlannerStatus('Инструкция сохранена в этом браузере.');
          } catch {
            setPlannerStatus('Браузер не разрешил сохранить инструкцию.');
          }
        }}>
          <label htmlFor="planner-instruction">Моя инструкция для DeepSeek</label>
          <textarea id="planner-instruction" className="lg-input" rows={4} maxLength={500} value={plannerInstruction} onChange={(event) => setPlannerInstruction(event.target.value)} />
          <button type="submit" className="lg-btn">Сохранить инструкцию</button>
        </form>}
        {plannerStatus && <p role="status">{plannerStatus}</p>}
      </div>
      <p className="lg-small">
        Файловый мост работает без облака и сетевых запросов: агенты читают и изменяют ваши данные через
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
          привычки и заметки. При работе через этот мост данные не отправляются в интернет и не синхронизируются между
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
