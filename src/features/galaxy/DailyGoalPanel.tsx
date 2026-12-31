import { useId, useState, type FormEvent } from 'react';
import { useData } from '../../app/store';
import { isGoalOnArm, isGoalScheduled, plannedGoalStart, type DateKey, type Goal } from '../../domain';
import { Modal } from './Modal';
import { PlannerChat } from './PlannerChat';
import { DailyDraftFields } from './DailyDraftFields';
import { activateDraft, emptyDraft, readConversation, type Proposal } from './plannerConversation';

type Mode = 'sphere' | 'arm' | 'agent';

export function DailyGoalPanel({ mode, sphereId, goalId, date, create = false, galaxy, checkIn, onClose, onOpenGoal }: {
  mode: Mode;
  sphereId?: string;
  goalId?: string;
  create?: boolean;
  galaxy?: boolean;
  checkIn?: boolean;
  date: DateKey;
  onClose: () => void;
  onOpenGoal?: (goal: Goal) => void;
}) {
  const { data, saveDailyGoal, completeDailyGoal, markDailySubgoal } = useData();
  const heading = useId();
  const [chatOpen, setChatOpen] = useState(false);
  const [chatGoal, setChatGoal] = useState<string>();
  const [draft, update] = useState<Proposal | null>(() => {
    if (!create || !sphereId) return null;
    const saved = readConversation(sphereId, date, true);
    return saved.pending && saved.draft && !saved.draft.fromReserve ? saved.draft : emptyDraft(sphereId, date);
  });
  const [selectedId, setSelectedId] = useState(goalId ?? '');
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  if (mode === 'agent') return <PlannerChat sphereId={sphereId} date={date} onClose={onClose}
    level={galaxy ? 'galaxy' : 'sphere'} focusId={goalId} checkIn={checkIn} />;
  if (chatOpen) return (
    <PlannerChat sphereId={sphereId} date={date} level={mode} focusId={chatGoal}
      onClose={() => { setChatOpen(false); setChatGoal(undefined); }}
      initialDraft={draft ?? undefined}
      onFill={draft ? (next) => {
        update(next);
        setChatOpen(false);
      } : undefined}
    />
  );
  const scopeId = sphereId ?? '';
  const spheres = data.spheres;
  const sphere = spheres.find((item) => item.id === scopeId);
  const all = data.goals.filter((goal) => goal.dailyPlan && goal.sphereId === scopeId);
  const today = all.filter((goal) => goal.status === 'active' && !isGoalScheduled(goal, date) && goal.targetDate === date);
  const arm = data.goals.filter((goal) => goal.sphereId === scopeId && isGoalOnArm(goal, date))
    .sort((a, b) => {
      const bucket = (goal: Goal) => isGoalScheduled(goal, date) ? 0 : goal.status === 'completed' ? 2 : 1;
      return bucket(a) - bucket(b) ||
        (plannedGoalStart(a) ?? '9999-12-31').localeCompare(plannedGoalStart(b) ?? '9999-12-31') ||
        a.title.localeCompare(b.title, 'ru');
    });
  const goals = mode === 'arm' ? arm : today;
  const selected = goals.find((goal) => goal.id === selectedId);
  const tasks = data.tasks.filter((task) => task.goalId === selected?.id);
  const stage = selected?.stages[0];
  const radial = mode === 'sphere' && goals.length > 0 && goals.length <= 8;
  const spiral = mode === 'arm' && goals.length > 0 && goals.length <= 2;
  const positions = radial || spiral ? goals.map((_, index) => {
    if (spiral) {
      const step = goals.length === 1 ? .5 : index / (goals.length - 1);
      return { x: 25 + 50 * step, y: 66 - 18 * step };
    }
    const angle = -Math.PI / 2 + 2 * Math.PI * index / goals.length;
    return { x: 50 + 34 * Math.cos(angle), y: 50 + 34 * Math.sin(angle) };
  }) : [];
  const armPath = spiral ? 'M 0 96 ' + positions.map(({ x, y }, index) => {
    const previous = positions[index - 1] ?? { x: 0, y: 96 };
    return `Q ${(previous.x + x) / 2} ${previous.y} ${x} ${y}`;
  }).join(' ') + ' Q 92 64 100 48' : '';

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    setError('');
    try {
      await saveDailyGoal(draft, draft.fromReserve ? 'reserve' : undefined);
      setSelectedId(draft.id);
      update(null);
      setReply(draft.status === 'reserve' ? 'Цель добавлена в резерв.' : 'Цель добавлена в работу.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal labelledBy={heading} onClose={() => !busy && onClose()} className={`daily-goal-panel${draft ? '' : ' daily-goal-panel--map'}`} testId="daily-goal-panel">
      <header className="daily-goal-head">
        <h2 id={heading}>{mode === 'arm' ? `Рукав · ${sphere?.name}` : sphere?.name}</h2>
        <button type="button" className="lg-btn" onClick={onClose} disabled={busy}>Закрыть</button>
      </header>
      {!draft && (
        <div className={`daily-constellation${radial ? ' is-radial' : spiral ? ' is-arm' : mode === 'arm' ? ' arm-grid' : ''}`}>
          <div className="daily-goal-core">
            <span>{sphere?.name}</span>
            <button type="button" className="lg-btn core-chat" onClick={() => setChatOpen(true)}>Агент</button>
          </div>
          {mode === 'sphere' && <button type="button" className="lg-btn lg-btn-primary daily-goal-create" onClick={() => update(emptyDraft(scopeId, date))}>+ Цель</button>}
          {goals.length === 0 && <p className="lg-muted">{mode === 'arm' ? 'На рукаве пока нет целей.' : 'На этот день пока нет целей в работе.'}</p>}
          {radial && <svg className="daily-goal-rays" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {positions.map(({ x, y }, index) => <line key={goals[index].id} x1="50" y1="50" x2={x} y2={y} vectorEffect="non-scaling-stroke" />)}
          </svg>}
          {mode === 'arm' && <svg className="daily-goal-rays daily-goal-arm-rays" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={spiral ? armPath : 'M 0 96 Q 15 23 53 24 T 100 46'} />
            {Array.from({ length: 28 }, (_, index) => <circle key={index} cx={12 + index * 3} cy={23 + (index * 29 % 52)} r={index % 7 === 0 ? '.35' : '.18'} />)}
          </svg>}
          <ul className="daily-goal-branches">
            {goals.map((goal, index) => (
              <li key={goal.id} style={positions.length ? { left: `${positions[index].x}%`, top: `${positions[index].y}%` } : undefined}>
                <button type="button" className="lg-btn daily-goal-node" data-status={goal.status} aria-pressed={selectedId === goal.id} onClick={() => {
                  if (mode === 'arm' && (!goal.dailyPlan || isGoalScheduled(goal, date)) && onOpenGoal) onOpenGoal(goal);
                  else setSelectedId(goal.id);
                }}>
                  <span aria-hidden="true">{goal.status === 'reserve' ? '○' : goal.status === 'completed' ? '✦' : '●'}</span> {goal.title}
                  {mode === 'arm' && <small>{isGoalScheduled(goal, date) ? 'Начало · ' + plannedGoalStart(goal) : goal.status === 'reserve' ? 'В резерве' : 'Выполнена'}</small>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!draft && selected && (
        <section className="daily-goal-details" aria-label="Детали цели">
          <h3>{selected.title}</h3>
          <button type="button" className="lg-btn" onClick={() => { setChatGoal(selected.id); setChatOpen(true); }}>Чат цели</button>
          <ul className="daily-goal-children">
            <li>{selected.status === 'active' && stage ? (
              <label className="daily-goal-check">
                <input type="checkbox" checked={stage.completed} disabled={busy} onChange={async (event) => {
                  setBusy(true);
                  setError('');
                  try {
                    await markDailySubgoal(selected.id, stage.id, event.target.checked);
                  } catch (reason) {
                    setError(reason instanceof Error ? reason.message : String(reason));
                  } finally {
                    setBusy(false);
                  }
                }} />
                Подцель · {stage.title}
              </label>
            ) : `Подцель · ${stage?.title ?? 'не указана'}${stage?.completed ? ' · выполнена' : ''}`}</li>
            {tasks.length === 0 && selected.dailyTaskTitle && <li>Задача · {selected.dailyTaskTitle}</li>}
            {tasks.map((task) => <li key={task.id}>Задача · {task.title}{task.status === 'done' ? ' · выполнена' : ''}</li>)}
          </ul>
          {selected.status === 'reserve' && <button type="button" className="lg-btn" onClick={() => update(activateDraft(selected, data.tasks, date))}>В работу</button>}
          {selected.status === 'active' && <button type="button" className="lg-btn" disabled={busy} onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await completeDailyGoal(selected.id);
              setReply('Цель выполнена и перемещена на рукав.');
            } catch (reason) {
              setError(reason instanceof Error ? reason.message : String(reason));
            } finally {
              setBusy(false);
            }
          }}>Завершить цель</button>}
        </section>
      )}
      {draft && (
        <form className="daily-goal-fields" onSubmit={save} aria-label="Черновик дневной цели">
          <DailyDraftFields draft={draft} onChange={update} />
          <button type="button" className="lg-btn" disabled={busy} onClick={() => setChatOpen(true)}>Заполнить с агентом</button>
          <div className="daily-goal-actions">
            <button type="button" className="lg-btn" disabled={busy} onClick={() => update(null)}>Отклонить</button>
            <button type="submit" className="lg-btn lg-btn-primary" disabled={busy}>{draft.fromReserve ? 'Применить' : 'Создать цель'}</button>
          </div>
        </form>
      )}
      {reply && <p role="status">{reply}</p>}
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
