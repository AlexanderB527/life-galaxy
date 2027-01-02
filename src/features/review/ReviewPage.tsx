import { useState } from 'react';
import { useData } from '../../app/store';
import {
  HORIZON_LABELS,
  explainGoalProgress,
  computeTaskStats,
  getLatestMeasurement,
  newId,
  nowIso,
  getQuarterNumber,
  getQuarterRange,
  getTasksInRange,
  parseDateKey,
  toDateKey,
  type GoalProgress,
} from '../../domain';
import { TaskStatsView } from '../today/TaskStatsView';
import '../today/daily-ui.css';

type QuarterNumber = 1 | 2 | 3 | 4;

const QUARTERS: QuarterNumber[] = [1, 2, 3, 4];

function quarterAnchor(year: number, quarter: QuarterNumber): string {
  const month = String((quarter - 1) * 3 + 1).padStart(2, '0');
  return `${String(year).padStart(4, '0')}-${month}-15`;
}

function formatProgress(progress: GoalProgress | null): string {
  if (!progress || !Number.isFinite(progress.percent)) return 'нет данных';
  return `${Math.round(progress.percent)}%`;
}

export function ReviewPage() {
  const { data, saveItem } = useData();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const today = toDateKey();
  const [year, setYear] = useState<number>(() => parseDateKey(today).getFullYear());
  const [quarter, setQuarter] = useState<QuarterNumber>(() => getQuarterNumber(today));

  if (!data) return null;

  const anchor = quarterAnchor(year, quarter);
  const range = getQuarterRange(anchor);
  const conclusion = drafts[range.start] ?? '';
  const tasks = getTasksInRange(data.tasks, range);
  const sortedTasks = [...tasks].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.createdAt.localeCompare(b.createdAt);
  });
  const sphereNames = new Map(data.spheres.map((sphere) => [sphere.id, sphere.name]));
  const goalSphereIds = new Map(data.goals.map((goal) => [goal.id, goal.sphereId]));
  const goals = data.goals.filter((goal) => goal.status !== 'archived');
  const asOf = range.end < today ? range.end : today;
  const eventsBySphere = new Map<string | null, number>();
  for (const note of data.notes) {
    if (!note.journalKind && note.occurredOn && note.occurredOn >= range.start && note.occurredOn <= asOf) {
      eventsBySphere.set(note.sphereId, (eventsBySphere.get(note.sphereId) ?? 0) + 1);
    }
  }
  const lifeFacts = [...eventsBySphere].map(([sphereId, count]) =>
    `${sphereNames.get(sphereId ?? '') ?? 'Без сферы'} · записей о событиях: ${count}`,
  );
  const measurements = data.measurements.filter((entry) => entry.measuredOn <= asOf);
  const results = goals.map((goal) => {
    const measurement = goal.metricType === 'numeric'
      ? getLatestMeasurement(goal.id, measurements)
      : null;
    const changedAfterCutoff = (timestamp: string) => {
      const updatedAt = new Date(timestamp);
      return !Number.isFinite(updatedAt.getTime()) || toDateKey(updatedAt) > asOf;
    };
    const historicalConfigUnknown = asOf < today &&
      (changedAfterCutoff(goal.updatedAt) || (measurement && changedAfterCutoff(measurement.updatedAt)));
    if (asOf < range.start) return { goal, progress: null, basis: '' };
    if (historicalConfigUnknown) {
      return { goal, progress: null, basis: 'История условий цели или измерений недоступна на дату среза' };
    }
    return { goal, ...explainGoalProgress(goal, measurement ? [measurement] : []) };
  });
  const reviews = (data.reviews ?? [])
    .filter((review) => review.periodStart === range.start)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  async function saveReview() {
    if (saving || !conclusion.trim() || asOf < range.start) return;
    setSaving(true);
    setSaveError('');
    const stats = computeTaskStats(tasks);
    const facts = [
      `Текущее состояние задач квартала: ${stats.done} выполнено из ${stats.active}, ${stats.cancelled} отменено`,
      ...lifeFacts,
      ...sortedTasks.map((task) =>
        `${task.date} · ${task.title} · ${task.status === 'done' ? 'Выполнено' : task.status === 'cancelled' ? 'Отменено' : 'В плане'}`,
      ),
      ...results.map(({ goal, progress, basis }) =>
        [goal.title, formatProgress(progress), basis].filter(Boolean).join(' · '),
      ),
    ];
    try {
      await saveItem('reviews', {
        id: newId(),
        periodStart: range.start,
        asOf,
        createdAt: nowIso(),
        facts,
        conclusion: conclusion.trim(),
      });
      setDrafts((previous) => ({ ...previous, [range.start]: '' }));
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Не удалось сохранить обзор.');
    } finally {
      setSaving(false);
    }
  }

  const currentYear = parseDateKey(today).getFullYear();
  const years = new Set<number>();
  for (let offset = -5; offset <= 5; offset += 1) years.add(currentYear + offset);
  years.add(year);
  for (const task of data.tasks) {
    const taskYear = Number(task.date.slice(0, 4));
    if (Number.isFinite(taskYear)) years.add(taskYear);
  }
  for (const goal of data.goals) {
    if (goal.targetDate) {
      const goalYear = Number(goal.targetDate.slice(0, 4));
      if (Number.isFinite(goalYear)) years.add(goalYear);
    }
  }
  for (const note of data.notes) {
    if (note.occurredOn) years.add(Number(note.occurredOn.slice(0, 4)));
  }
  const yearOptions = [...years].sort((a, b) => a - b);

  function shiftQuarter(delta: number) {
    let nextQuarter = quarter + delta;
    let nextYear = year;
    if (nextQuarter < 1) {
      nextQuarter = 4;
      nextYear -= 1;
    } else if (nextQuarter > 4) {
      nextQuarter = 1;
      nextYear += 1;
    }
    setQuarter(nextQuarter as QuarterNumber);
    setYear(nextYear);
  }

  return (
    <section className="lg-page daily-ui" aria-labelledby="review-title">
      <div className="lg-page-head">
        <div>
          <h1 id="review-title">Итоги</h1>
          <p className="lg-page-subtitle">Квартальный обзор задач и прогресса целей</p>
        </div>
      </div>

      <div className="lg-card daily-stack">
        <div className="daily-date-controls">
          <button
            type="button"
            className="lg-btn"
            aria-label="Предыдущий квартал"
            onClick={() => shiftQuarter(-1)}
          >
            ←
          </button>
          <div className="lg-field">
            <label htmlFor="review-year">Год</label>
            <select
              id="review-year"
              className="lg-select"
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
            >
              {yearOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div className="lg-field">
            <label htmlFor="review-quarter">Квартал</label>
            <select
              id="review-quarter"
              className="lg-select"
              value={quarter}
              onChange={(event) => setQuarter(Number(event.target.value) as QuarterNumber)}
            >
              {QUARTERS.map((option) => (
                <option key={option} value={option}>
                  {option} квартал
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="lg-btn"
            aria-label="Следующий квартал"
            onClick={() => shiftQuarter(1)}
          >
            →
          </button>
        </div>
        <p className="daily-period-range">
          {quarter} квартал {year}: {range.start} — {range.end}
        </p>
      </div>

      {lifeFacts.length > 0 && (
        <section className="lg-card daily-section" aria-labelledby="review-life-title">
          <h2 id="review-life-title">События жизни по сферам</h2>
          <ul>{lifeFacts.map((fact, index) => <li key={index}>{fact}</li>)}</ul>
        </section>
      )}

      <section className="lg-card daily-section" data-testid="review-tasks" aria-labelledby="review-tasks-title">
        <h2 id="review-tasks-title">Задачи за квартал</h2>
        <p className="lg-muted lg-small">Текущий план и статусы задач выбранного квартала.</p>
        <TaskStatsView tasks={tasks} />
        {sortedTasks.length === 0 ? (
          <div className="lg-empty">Задач за выбранный квартал нет — нет данных.</div>
        ) : (
          <ul className="daily-stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {sortedTasks.map((task) => {
              const linkedSphereId =
                task.sphereId ?? (task.goalId ? goalSphereIds.get(task.goalId) : null) ?? undefined;
              const linkedSphereName = linkedSphereId ? sphereNames.get(linkedSphereId) : undefined;
              return (
                <li key={task.id} className="lg-card-soft daily-stack" style={{ gap: 4 }}>
                  <strong className="daily-break">{task.title}</strong>
                  <span className="lg-muted lg-small">
                    {task.date} ·{' '}
                    {task.status === 'done'
                      ? 'Выполнено'
                      : task.status === 'cancelled'
                        ? 'Отменено'
                        : 'В плане'}
                    {linkedSphereName ? ` · Сфера: ${linkedSphereName}` : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="lg-card daily-section" data-testid="review-goals" aria-labelledby="review-goals-title">
        <h2 id="review-goals-title">Прогресс целей</h2>
        {asOf >= range.start && <p className="lg-muted lg-small">Срез результата на {asOf}.</p>}
        {goals.length === 0 ? (
          <div className="lg-empty">Целей пока нет — нет данных.</div>
        ) : (
          <ul className="daily-stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {results.map(({ goal, progress, basis }) => {

              const sphereName = sphereNames.get(goal.sphereId);
              return (
                <li
                  key={goal.id}
                  className="lg-card-soft daily-stack"
                  style={{ gap: 6 }}
                  data-testid="goal-item"
                  data-goal-id={goal.id}
                >
                  <div className="daily-goal-row">
                    <strong className="daily-goal-title">{goal.title}</strong>
                    <span className="daily-progress" data-testid="goal-progress">
                      {formatProgress(progress)}
                    </span>
                  </div>
                  <div className="daily-meta">
                    {sphereName ? <span>Сфера: {sphereName}</span> : null}
                    <span>Горизонт: {HORIZON_LABELS[goal.horizon]}</span>
                    {progress?.overachieved ? <span>цель перевыполнена</span> : null}
                    {goal.status === 'completed' && goal.achievement && (
                      <span>Достижение подтверждено</span>
                    )}
                    {basis && <span className="daily-break">{basis}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="lg-card daily-section" aria-labelledby="saved-reviews-title">
        <h2 id="saved-reviews-title">Выводы квартала</h2>
        {asOf >= range.start && (
          <form key={range.start} className="daily-stack" onSubmit={(event) => {
            event.preventDefault();
            void saveReview();
          }}>
            <div className="lg-field">
              <label htmlFor="review-conclusion">Что продолжить или изменить?</label>
              <textarea
                id="review-conclusion"
                className="lg-textarea"
                value={conclusion}
                disabled={saving}
                onChange={(event) => {
                  const value = event.target.value;
                  setDrafts((previous) => ({ ...previous, [range.start]: value }));
                }}
              />
            </div>
            {saveError && <p role="alert" className="lg-error">{saveError}</p>}
            <button type="submit" className="lg-btn" disabled={saving || !conclusion.trim()}>
              Сохранить обзор
            </button>
          </form>
        )}
        {reviews.map((review) => (
          <details key={review.id} className="lg-card-soft">
            <summary className="lg-btn">Срез на {review.asOf}</summary>
            <p className="daily-break">{review.conclusion}</p>
            <ul>
              {review.facts.map((fact, index) => <li key={index} className="daily-break">{fact}</li>)}
            </ul>
          </details>
        ))}
      </section>
    </section>
  );
}
