import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useData } from '../../app/store';
import {
  HABIT_MODE_LABELS,
  applicableHabits,
  ensureHabitDay,
  newId,
  nowIso,
  setHabitDayMode,
  toggleHabitMark,
  validateHabit,
  type DateKey,
  type Habit,
  type HabitDay,
  type HabitMode,
} from '../../domain';
import { ConfirmDialog } from '../today/ConfirmDialog';

const MODE_ORDER: HabitMode[] = ['minimal', 'standard', 'intense'];

function errorText(error: unknown): string {
  return error instanceof Error && error.message.trim() ? error.message : 'Не удалось сохранить изменения';
}

export function HabitsSection({ selectedDate }: { selectedDate: DateKey }) {
  const { data, saveItem, deleteHabit } = useData();
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [modes, setModes] = useState<Record<HabitMode, boolean>>({
    minimal: false,
    standard: true,
    intense: false,
  });
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Habit | null>(null);
  const [busy, setBusy] = useState(false);
  const [optimisticDay, setOptimisticDay] = useState<HabitDay | null>(null);
  const optimisticRef = useRef<HabitDay | null>(null);

  useEffect(() => {
    optimisticRef.current = null;
    setOptimisticDay(null);
  }, [selectedDate]);

  if (!data) return null;

  const storedDay = data.habitDays.find((item) => item.date === selectedDate);
  const optimisticForDate = optimisticDay && optimisticDay.date === selectedDate ? optimisticDay : null;
  const day = optimisticForDate ?? storedDay ?? ensureHabitDay(data.habitDays, selectedDate);

  function currentDay(): HabitDay {
    const refDay = optimisticRef.current;
    if (refDay && refDay.date === selectedDate) return refDay;
    return data?.habitDays.find((item) => item.date === selectedDate) ?? ensureHabitDay(data?.habitDays ?? [], selectedDate);
  }

  function applyDay(next: HabitDay | null) {
    optimisticRef.current = next;
    setOptimisticDay(next);
  }
  const activeHabits = applicableHabits(data.habits, day.mode);
  const completedIds = day.completedHabitIds;
  const habitNames = new Map(data.habits.map((habit) => [habit.id, habit.name]));
  const activeIds = new Set(activeHabits.map((habit) => habit.id));
  const hiddenSavedNames = completedIds
    .filter((id) => !activeIds.has(id))
    .map((id) => habitNames.get(id))
    .filter((value): value is string => typeof value === 'string');
  const visibleCompletedCount = activeHabits.filter((habit) => completedIds.includes(habit.id)).length;

  function openAdd() {
    setEditingId(null);
    setName('');
    setDescription('');
    setModes({ minimal: false, standard: true, intense: false });
    setFormErrors([]);
    setActionError(null);
    setFormOpen(true);
  }

  function openEdit(habit: Habit) {
    setEditingId(habit.id);
    setName(habit.name);
    setDescription(habit.description);
    setModes({
      minimal: habit.modes.includes('minimal'),
      standard: habit.modes.includes('standard'),
      intense: habit.modes.includes('intense'),
    });
    setFormErrors([]);
    setActionError(null);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingId(null);
    setFormErrors([]);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError(null);
    const selectedModes = MODE_ORDER.filter((mode) => modes[mode]);
    const timestamp = nowIso();
    const existing = editingId ? data?.habits.find((habit) => habit.id === editingId) : undefined;
    const candidate: Habit = existing
      ? {
          ...existing,
          name: name.trim(),
          description: description.trim(),
          modes: selectedModes,
          updatedAt: timestamp,
        }
      : {
          id: newId(),
          name: name.trim(),
          description: description.trim(),
          modes: selectedModes,
          archived: false,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
    const errors = validateHabit(candidate);
    if (errors.length > 0) {
      setFormErrors(errors);
      return;
    }
    setBusy(true);
    try {
      await saveItem('habits', candidate);
      closeForm();
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleMode(nextMode: HabitMode) {
    setActionError(null);
    const fresh = currentDay();
    if (fresh.mode === nextMode) return;
    const next = setHabitDayMode(fresh, nextMode);
    applyDay(next);
    try {
      await saveItem('habitDays', next);
    } catch (error) {
      applyDay(null);
      setActionError(errorText(error));
    }
  }

  async function handleToggle(habitId: string) {
    setActionError(null);
    const next = toggleHabitMark(currentDay(), habitId);
    applyDay(next);
    try {
      await saveItem('habitDays', next);
    } catch (error) {
      applyDay(null);
      setActionError(errorText(error));
    }
  }

  async function handleArchive(habit: Habit) {
    setActionError(null);
    try {
      await saveItem('habits', { ...habit, archived: !habit.archived, updatedAt: nowIso() });
    } catch (error) {
      setActionError(errorText(error));
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      await deleteHabit(deleteTarget.id);
      setDeleteTarget(null);
    } catch (error) {
      setActionError(errorText(error));
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="lg-card daily-section" data-testid="habits-section" aria-labelledby="habits-title">
      <div className="daily-section-head">
        <div>
          <h2 id="habits-title">Привычки и ежедневный минимум</h2>
          <p className="lg-muted lg-small">Отметки сохраняются отдельно для каждой даты.</p>
        </div>
        {!formOpen && data.habits.length > 0 ? (
          <button type="button" className="lg-btn lg-btn-primary" onClick={openAdd}>
            Добавить привычку
          </button>
        ) : null}
      </div>

      {formOpen ? (
        <form className="lg-card-soft daily-stack" data-testid="habit-form" onSubmit={handleSubmit} noValidate>
          <h3>{editingId ? 'Редактирование привычки' : 'Новая привычка'}</h3>
          <div className="lg-field">
            <label htmlFor="habit-name">Название</label>
            <input
              id="habit-name"
              className="lg-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Например, зарядка"
            />
          </div>
          <div className="lg-field">
            <label htmlFor="habit-description">Описание</label>
            <input
              id="habit-description"
              className="lg-input"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Короткое описание"
            />
          </div>
          <fieldset className="daily-stack" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <legend className="lg-label" style={{ marginBottom: 6 }}>
              Режимы
            </legend>
            <div className="daily-modes">
              {MODE_ORDER.map((mode) => (
                <label key={mode} className="daily-mode-option">
                  <input
                    type="checkbox"
                    checked={modes[mode]}
                    onChange={(event) => setModes((prev) => ({ ...prev, [mode]: event.target.checked }))}
                  />
                  {HABIT_MODE_LABELS[mode]}
                </label>
              ))}
            </div>
          </fieldset>
          {formErrors.length > 0 ? (
            <div className="lg-error" role="alert">
              {formErrors.join('; ')}
            </div>
          ) : null}
          <div className="daily-form-actions">
            <button type="submit" className="lg-btn lg-btn-primary" disabled={busy}>
              Сохранить
            </button>
            <button type="button" className="lg-btn" onClick={closeForm} disabled={busy}>
              Отмена
            </button>
          </div>
        </form>
      ) : null}

      {actionError ? (
        <div className="lg-error" role="alert">
          {actionError}
        </div>
      ) : null}

      {data.habits.length === 0 && !formOpen ? (
        <div className="lg-empty daily-stack" style={{ alignItems: 'center' }}>
          <span>Привычек пока нет — добавьте первую.</span>
          <button type="button" className="lg-btn lg-btn-primary" onClick={openAdd}>
            Добавить привычку
          </button>
        </div>
      ) : null}

      {data.habits.length > 0 ? (
        <ul className="daily-stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {data.habits.map((habit) => (
            <li key={habit.id} className="lg-card-soft daily-habit-row" data-testid="habit-item" data-habit-id={habit.id}>
              <div className="daily-stack" style={{ gap: 4, flex: '1 1 200px' }}>
                <strong className="daily-break">{habit.name}</strong>
                {habit.description ? <span className="lg-muted lg-small daily-break">{habit.description}</span> : null}
                <div className="daily-badges">
                  {habit.archived ? <span className="lg-badge">В архиве</span> : null}
                  {MODE_ORDER.filter((mode) => habit.modes.includes(mode)).map((mode) => (
                    <span key={mode} className="lg-badge">
                      {HABIT_MODE_LABELS[mode]}
                    </span>
                  ))}
                </div>
              </div>
              <div className="lg-row">
                <button type="button" className="lg-btn lg-btn-sm" onClick={() => openEdit(habit)}>
                  Редактировать
                </button>
                <button type="button" className="lg-btn lg-btn-sm" onClick={() => void handleArchive(habit)}>
                  {habit.archived ? 'Восстановить' : 'Архивировать'}
                </button>
                <button
                  type="button"
                  className="lg-btn lg-btn-sm lg-btn-danger"
                  data-testid="habit-delete"
                  onClick={() => setDeleteTarget(habit)}
                >
                  Удалить
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="lg-card-soft daily-section">
        <h3>Режим дня на {selectedDate}</h3>
        <div className="daily-modes" data-testid="habit-modes" role="radiogroup" aria-label="Режим дня">
          {MODE_ORDER.map((mode) => (
            <label key={mode} className="daily-mode-option">
              <input
                type="radio"
                name="habit-day-mode"
                value={mode}
                checked={day.mode === mode}
                onChange={() => void handleMode(mode)}
              />
              {HABIT_MODE_LABELS[mode]}
            </label>
          ))}
        </div>

        <div className="daily-marks" data-testid="habit-marks">
          {activeHabits.length === 0 ? (
            <p className="lg-muted lg-small">Для этого режима пока нет доступных привычек.</p>
          ) : (
            activeHabits.map((habit) => (
              <label key={habit.id} className="daily-check">
                <input
                  type="checkbox"
                  checked={completedIds.includes(habit.id)}
                  onChange={() => void handleToggle(habit.id)}
                />
                <span className="daily-break">{habit.name}</span>
              </label>
            ))
          )}
        </div>

        <p className="lg-muted lg-small" data-testid="habit-saved-marks">
          Отмечено в выбранном режиме: {visibleCompletedCount} из {activeHabits.length}. Всего сохранено отметок за дату:{' '}
          {completedIds.length}
          {hiddenSavedNames.length > 0 ? ` (в других режимах: ${hiddenSavedNames.join(', ')})` : ''}.
        </p>
      </div>

      {deleteTarget ? (
        <ConfirmDialog
          title="Удалить привычку?"
          message={
            <>
              Привычка «{deleteTarget.name}» будет удалена, а её отметки исчезнут из истории дней. Действие нельзя отменить.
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
