import { useState, type FormEvent } from 'react';
import { useData } from '../../app/store';
import {
  changeTaskStatus, newId, nowIso, validateNote,
  type Goal, type Note, type NoteBoardStatus, type Task,
} from '../../domain';
import './goalBoard.css';

const noteColumns: Record<NoteBoardStatus, string> = { inbox: 'Входящие', working: 'В работе', ready: 'Готовые' };
const taskColumns = { planned: 'Запланировано', working: 'В работе', done: 'Готово' } as const;
type TaskColumn = keyof typeof taskColumns;
export type BoardView = 'board' | 'notes';

interface Props {
  goal: Goal;
  view: BoardView;
  onView: (view: BoardView) => void;
  onOpenChild: (goal: Goal) => void;
  onTask: (focus: boolean) => void;
}

function taskColumn(task: Task): TaskColumn {
  return task.status === 'done' ? 'done' : task.inProgress ? 'working' : 'planned';
}

export function GoalBoard({ goal, view, onView, onOpenChild, onTask }: Props) {
  const { data, saveItem } = useData();
  const [note, setNote] = useState<Note | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const parent = data.goals.find(item => item.id === goal.parentId);
  const children = data.goals.filter(item => item.parentId === goal.id && item.status !== 'archived');
  const scope = new Set([goal.id, ...children.map(item => item.id)]);
  const tasks = data.tasks.filter(task => task.goalId && scope.has(task.goalId) && task.status !== 'cancelled')
    .sort((a, b) => a.date.localeCompare(b.date));
  const notes = data.notes.filter(item => item.goalId && scope.has(item.goalId));

  async function mutate(action: () => Promise<void>) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  function newNote() {
    const timestamp = nowIso();
    setNote({ id: newId(), title: '', body: '', sphereId: goal.sphereId, goalId: goal.id,
      boardStatus: 'inbox', createdAt: timestamp, updatedAt: timestamp });
  }

  function saveNote(event: FormEvent) {
    event.preventDefault();
    if (!note || !data) return;
    const candidate = { ...note, title: note.title.trim(), body: note.body.trim(), updatedAt: nowIso() };
    const problems = validateNote(candidate, data.spheres, data.goals);
    if (problems.length) {
      setError(problems.join('. '));
      return;
    }
    void mutate(async () => {
      await saveItem('notes', candidate);
      setNote(null);
    });
  }

  return (
    <section className="goal-board" aria-label="Рабочее пространство цели">
      {parent && <button type="button" className="lg-btn goal-board-parent" onClick={() => onOpenChild(parent)}>← {parent.title}</button>}
      <h3>{goal.title}</h3>
      <div className="goal-board-toolbar">
        <div className="lg-row" role="group" aria-label="Представление цели">
          <button type="button" className="lg-tab" aria-pressed={view === 'board'} onClick={() => onView('board')}>Доска</button>
          <button type="button" className="lg-tab" aria-pressed={view === 'notes'} onClick={() => onView('notes')}>Заметки</button>
        </div>
        {view === 'board' ? goal.status !== 'archived' && (
          <details className="goal-task-menu">
            <summary className="lg-btn lg-btn-primary">+ Новая задача</summary>
            <div className="goal-task-menu-items">
              <button type="button" className="lg-btn" onClick={() => onTask(false)}>Запланировать</button>
              <button type="button" className="lg-btn" onClick={() => onTask(true)}>Начать сейчас</button>
            </div>
          </details>
        ) : <button type="button" className="lg-btn lg-btn-primary" onClick={newNote}>+ Заметка</button>}
      </div>
      {error && <p role="alert" className="lg-error">{error}</p>}
      {view === 'board' ? (
        <div className="goal-board-grid goal-board-tasks">
          <section aria-label="Подцели">
            <h4>Подцели</h4>
            {children.map(child => <button type="button" className="lg-btn goal-board-child" key={child.id}
              onClick={() => onOpenChild(child)}>{child.title}</button>)}
          </section>
          {Object.entries(taskColumns).map(([column, label]) => (
            <section key={column} aria-label={label}>
              <h4>{label}</h4>
              {tasks.filter(task => taskColumn(task) === column).map(task => (
                <article key={task.id} className="goal-board-card">
                  <strong>{task.title}</strong>
                  <small>{task.date}{task.goalId !== goal.id && ' · ' + children.find(child => child.id === task.goalId)?.title}</small>
                  <select className="lg-select" aria-label={'Статус задачи ' + task.title} value={taskColumn(task)} disabled={busy}
                    onChange={event => {
                      const next = event.target.value as TaskColumn;
                      const status = next === 'done' ? 'done' : 'planned';
                      const updated = task.status === status ? task : changeTaskStatus(task, status);
                      void mutate(() => saveItem('tasks', { ...updated, inProgress: next === 'working', updatedAt: nowIso() }));
                    }}>
                    {Object.entries(taskColumns).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                  </select>
                </article>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <>
          {note && (
            <form className="gx-form" onSubmit={saveNote} aria-label="Редактор заметки">
              <label>Заголовок заметки
                <input className="lg-input" value={note.title} onChange={event => setNote({ ...note, title: event.target.value })} />
              </label>
              <label>Текст заметки
                <textarea className="lg-textarea" value={note.body} onChange={event => setNote({ ...note, body: event.target.value })} />
              </label>
              <label>Привязка заметки
                <select className="lg-select" value={note.goalId ?? goal.id} onChange={event => setNote({ ...note, goalId: event.target.value })}>
                  <option value={goal.id}>{goal.title}</option>
                  {children.map(child => <option key={child.id} value={child.id}>{child.title}</option>)}
                </select>
              </label>
              <div className="lg-row">
                <button type="submit" className="lg-btn lg-btn-primary" disabled={busy}>Сохранить заметку</button>
                <button type="button" className="lg-btn" onClick={() => setNote(null)}>Отмена</button>
              </div>
            </form>
          )}
          <div className="goal-board-grid goal-board-notes">
            {Object.entries(noteColumns).map(([column, label]) => (
              <section key={column} aria-label={label}>
                <h4>{label}</h4>
                {notes.filter(item => (item.boardStatus ?? 'inbox') === column).map(item => (
                  <article key={item.id} className="goal-board-card">
                    <button type="button" className="lg-btn goal-board-child" onClick={() => setNote(item)}>{item.title || 'Без заголовка'}</button>
                    {item.body && <p>{item.body}</p>}
                    {item.goalId !== goal.id && <small>{children.find(child => child.id === item.goalId)?.title}</small>}
                    <select className="lg-select" aria-label={'Статус заметки ' + (item.title || 'без заголовка')} value={item.boardStatus ?? 'inbox'} disabled={busy}
                      onChange={event => {
                        const boardStatus = event.target.value as NoteBoardStatus;
                        void mutate(() => saveItem('notes', { ...item, boardStatus, updatedAt: nowIso() }));
                      }}>
                      {Object.entries(noteColumns).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                    </select>
                  </article>
                ))}
              </section>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
