import { useState, type FormEvent } from 'react';
import { useData } from '../../app/store';
import { newId, nowIso, searchNotes, validateNote, type Note } from '../../domain';
import { ConfirmDialog } from '../today/ConfirmDialog';
import '../today/daily-ui.css';

function errorText(error: unknown, fallback = 'Не удалось сохранить изменения'): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function NotesPage() {
  const { data, saveItem, removeItem } = useData();
  const [query, setQuery] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sphereId, setSphereId] = useState('');
  const [goalId, setGoalId] = useState('');
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);
  const [busy, setBusy] = useState(false);

  if (!data) return null;

  const filtered = searchNotes(data.notes.filter(note => !note.journalKind), query);
  const sphereNames = new Map(data.spheres.map((sphere) => [sphere.id, sphere.name]));
  const goalNames = new Map(data.goals.map((goal) => [goal.id, goal.title]));
  const sphereOptions = [...data.spheres].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const goalOptions = [...data.goals]
    .filter((goal) => (sphereId ? goal.sphereId === sphereId : true))
    .sort((a, b) => a.title.localeCompare(b.title, 'ru'));

  function resetForm() {
    setEditingId(null);
    setTitle('');
    setBody('');
    setSphereId('');
    setGoalId('');
    setFormErrors([]);
  }

  function startEdit(note: Note) {
    setEditingId(note.id);
    setTitle(note.title);
    setBody(note.body);
    setSphereId(note.sphereId ?? '');
    setGoalId(note.goalId ?? '');
    setFormErrors([]);
    setActionError(null);
  }

  function handleSphereChange(nextSphereId: string) {
    setSphereId(nextSphereId);
    if (goalId) {
      const goal = data?.goals.find((item) => item.id === goalId);
      if (!goal || (nextSphereId && goal.sphereId !== nextSphereId)) setGoalId('');
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError(null);
    const existing = editingId ? data?.notes.find((note) => note.id === editingId) : undefined;
    const timestamp = nowIso();
    const candidate: Note = existing
      ? {
          ...existing,
          title: title.trim(),
          body: body.trim(),
          sphereId: sphereId || null,
          goalId: goalId || null,
          updatedAt: timestamp,
        }
      : {
          id: newId(),
          title: title.trim(),
          body: body.trim(),
          sphereId: sphereId || null,
          goalId: goalId || null,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
    const errors = validateNote(candidate, data?.spheres ?? [], data?.goals ?? []);
    if (errors.length > 0) {
      setFormErrors(errors);
      return;
    }
    setBusy(true);
    try {
      await saveItem('notes', candidate);
      resetForm();
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      await removeItem('notes', deleteTarget.id);
      if (editingId === deleteTarget.id) resetForm();
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
      setDeleteTarget(null);
    }
  }

  return (
    <section className="lg-page daily-ui" aria-labelledby="notes-title">
      <div className="lg-page-head">
        <div>
          <h1 id="notes-title">Заметки</h1>
          <p className="lg-page-subtitle">Быстрые записи, поиск и привязка к сферам и целям</p>
        </div>
      </div>

      <form className="lg-card daily-stack" data-testid="note-form" onSubmit={handleSubmit} noValidate>
        <div className="daily-section-head">
          <h2>{editingId ? 'Редактирование заметки' : 'Новая заметка'}</h2>
          {editingId ? (
            <button type="button" className="lg-btn lg-btn-sm" onClick={resetForm} disabled={busy}>
              Отмена
            </button>
          ) : null}
        </div>
        <div className="lg-field">
          <label htmlFor="note-title-input">Заголовок</label>
          <input
            id="note-title-input"
            className="lg-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Короткий заголовок"
          />
        </div>
        <div className="lg-field">
          <label htmlFor="note-body-input">Текст</label>
          <textarea
            id="note-body-input"
            className="lg-textarea"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="Текст заметки"
          />
        </div>
        <div className="daily-form-grid">
          <div className="lg-field">
            <label htmlFor="note-sphere-input">Сфера</label>
            <select
              id="note-sphere-input"
              className="lg-select"
              value={sphereId}
              onChange={(event) => handleSphereChange(event.target.value)}
            >
              <option value="">Без сферы</option>
              {sphereOptions.map((sphere) => (
                <option key={sphere.id} value={sphere.id}>
                  {sphere.name}
                </option>
              ))}
            </select>
          </div>
          <div className="lg-field">
            <label htmlFor="note-goal-input">Цель</label>
            <select
              id="note-goal-input"
              className="lg-select"
              value={goalId}
              onChange={(event) => setGoalId(event.target.value)}
            >
              <option value="">Без цели</option>
              {goalOptions.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </select>
          </div>
        </div>
        {formErrors.length > 0 ? (
          <div className="lg-error" role="alert">
            {formErrors.join('; ')}
          </div>
        ) : null}
        {actionError ? (
          <div className="lg-error" role="alert">
            {actionError}
          </div>
        ) : null}
        <div className="daily-form-actions">
          <button type="submit" className="lg-btn lg-btn-primary" disabled={busy}>
            Сохранить
          </button>
        </div>
      </form>

      <div className="lg-card daily-stack">
        <div className="daily-section-head">
          <h2>Все заметки</h2>
          <span className="lg-muted lg-small">Показано: {filtered.length} из {data.notes.length}</span>
        </div>
        <div className="lg-field">
          <label htmlFor="notes-search-input">Поиск</label>
          <input
            id="notes-search-input"
            data-testid="notes-search"
            className="lg-input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Поиск по заголовку и тексту"
          />
        </div>

        {data.notes.length === 0 ? (
          <div className="lg-empty">Заметок пока нет.</div>
        ) : filtered.length === 0 ? (
          <div className="lg-empty">По запросу ничего не найдено.</div>
        ) : (
          <ul className="daily-stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {filtered.map((note) => {
              const sphereName = note.sphereId ? sphereNames.get(note.sphereId) : undefined;
              const goalName = note.goalId ? goalNames.get(note.goalId) : undefined;
              return (
                <li key={note.id} className="lg-card-soft daily-note-card" data-testid="note-item" data-note-id={note.id}>
                  <h3 className="daily-break">{note.title}</h3>
                  {note.body ? <p className="daily-note-body">{note.body}</p> : null}
                  {(sphereName || goalName) && (
                    <div className="daily-meta">
                      {sphereName ? <span>Сфера: {sphereName}</span> : null}
                      {goalName ? <span>Цель: {goalName}</span> : null}
                    </div>
                  )}
                  <div className="daily-meta">
                    {note.occurredOn && <span>Дата события: {note.occurredOn}</span>}
                    <span>Создано: {formatDateTime(note.createdAt)}</span>
                    <span>Обновлено: {formatDateTime(note.updatedAt)}</span>
                  </div>
                  <div className="lg-row">
                    <button
                      type="button"
                      className="lg-btn lg-btn-sm"
                      data-testid="note-edit"
                      onClick={() => startEdit(note)}
                    >
                      Редактировать
                    </button>
                    <button
                      type="button"
                      className="lg-btn lg-btn-sm lg-btn-danger"
                      data-testid="note-delete"
                      onClick={() => setDeleteTarget(note)}
                    >
                      Удалить
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {deleteTarget ? (
        <ConfirmDialog
          title="Удалить заметку?"
          message={
            <>
              Заметка «{deleteTarget.title || 'Без заголовка'}» будет удалена. Действие нельзя отменить.
            </>
          }
          busy={busy}
          onConfirm={() => void handleDeleteConfirm()}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </section>
  );
}
