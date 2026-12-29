import { useEffect, useId, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  HORIZON_LABELS,
  computeGoalProgress,
  nowIso,
  type Goal,
  type GoalStatus,
} from '../../domain';
import { useData } from '../../app/store';
import { GoalMeasurements } from '../measurements/GoalMeasurements';
import { buildGalaxyHash } from '../galaxy/hash';
import { copyText } from '../galaxy/clipboard';

interface GoalCardProps {
  goal: Goal;
  sphereColor: string;
  isSelected?: boolean;
  onSelectGoal?: (goalId: string | null) => void;
  onEdit: (goal: Goal) => void;
  onDelete: (goal: Goal) => void;
}

const STATUS_LABELS: Record<GoalStatus, string> = {
  active: 'Активна',
  completed: 'Завершена',
  archived: 'В архиве',
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function StageList({ goal }: { goal: Goal }) {
  const { saveItem } = useData();
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  async function toggleStage(stageId: string) {
    const stage = goal.stages.find((item) => item.id === stageId);
    if (!stage) return;
    const nextValue = !(pending[stageId] ?? stage.completed);
    setPending((prev) => ({ ...prev, [stageId]: nextValue }));
    setError(null);
    const nextStages = goal.stages.map((item) =>
      item.id === stageId ? { ...item, completed: nextValue } : item,
    );
    try {
      await saveItem('goals', { ...goal, stages: nextStages, updatedAt: nowIso() });
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setPending((prev) => {
        const next = { ...prev };
        delete next[stageId];
        return next;
      });
    }
  }

  if (goal.stages.length === 0) {
    return <p className="lg-muted lg-small">Этапы не добавлены.</p>;
  }

  return (
    <div className="goal-stages">
      {error && (
        <p role="alert" className="lg-error">
          {error}
        </p>
      )}
      {goal.stages.map((stage) => {
        const checked = pending[stage.id] ?? stage.completed;
        return (
          <div key={stage.id} data-testid="stage-row" className="goal-stage-row">
            <label className="goal-stage-label">
              <input
                type="checkbox"
                checked={checked}
                aria-label={stage.title}
                onChange={() => {
                  void toggleStage(stage.id);
                }}
              />
              <span className={checked ? 'goal-stage-done' : undefined}>{stage.title}</span>
            </label>
          </div>
        );
      })}
    </div>
  );
}

export function GoalCard({
  goal,
  sphereColor,
  isSelected = false,
  onSelectGoal,
  onEdit,
  onDelete,
}: GoalCardProps) {
  const { data, saveItem } = useData();
  const detailsId = useId();
  const cardRef = useRef<HTMLElement>(null);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [linkMessage, setLinkMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isSelected) return;
    setDetailsOpen(true);
    const node = cardRef.current;
    if (!node) return;
    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [isSelected]);

  function handleToggleDetails() {
    const next = !detailsOpen;
    setDetailsOpen(next);
    if (next) {
      if (!isSelected) onSelectGoal?.(goal.id);
    } else if (isSelected) {
      onSelectGoal?.(null);
    }
  }

  // Clicking the card body selects the goal so its id appears in the deep link;
  // interactive controls keep their own behavior.
  function handleCardClick(event: ReactMouseEvent<HTMLElement>) {
    if (isSelected) return;
    const target = event.target as HTMLElement | null;
    if (target && target.closest('button, a, input, select, textarea, label')) return;
    onSelectGoal?.(goal.id);
  }

  async function handleCopyLink() {
    onSelectGoal?.(goal.id);
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}${buildGalaxyHash(goal.sphereId, goal.id)}`;
    const copied = await copyText(url);
    setLinkMessage(copied ? 'Ссылка на цель скопирована' : 'Ссылка на цель в адресной строке');
  }

  const progress = computeGoalProgress(goal, data?.measurements ?? []);
  const progressText = progress ? `${Math.round(progress.percent)}%` : 'нет данных';
  const progressWidth = progress ? Math.round(progress.percent) : 0;
  const overachieved = progress?.overachieved === true;

  async function toggleArchive() {
    setActionError(null);
    const nextStatus: GoalStatus = goal.status === 'archived' ? 'active' : 'archived';
    try {
      await saveItem('goals', { ...goal, status: nextStatus, updatedAt: nowIso() });
    } catch (error) {
      setActionError(errorText(error));
    }
  }

  return (
    <article
      ref={cardRef}
      className={`goal-card lg-card-soft${isSelected ? ' is-selected' : ''}`}
      data-testid="goal-item"
      data-goal-id={goal.id}
      data-selected={isSelected ? 'true' : 'false'}
      style={{ borderLeftColor: sphereColor }}
      onClick={handleCardClick}
    >
      <div className="goal-card-head">
        <div className="goal-title-wrap">
          <h4 className="goal-title">{goal.title}</h4>
          <div className="goal-badges">
            <span className="lg-badge">{HORIZON_LABELS[goal.horizon]}</span>
            {goal.status !== 'active' && (
              <span className="lg-badge">{STATUS_LABELS[goal.status]}</span>
            )}
            {goal.metricType === 'stages' && <span className="lg-badge">Этапы</span>}
          </div>
        </div>
        <button
          type="button"
          className="lg-btn lg-btn-sm lg-btn-ghost"
          data-testid="goal-open"
          aria-expanded={detailsOpen}
          aria-controls={detailsId}
          onClick={handleToggleDetails}
        >
          {detailsOpen ? 'Свернуть' : 'Подробнее'}
        </button>
      </div>

      <div className="goal-progress-row">
        <div data-testid="goal-progress" className="goal-progress">
          <span className="goal-progress-caption">Прогресс</span>
          <span className="goal-progress-value">{progressText}</span>
        </div>
        {overachieved && <span className="goal-overachieved">перевыполнена</span>}
      </div>
      <div
        className="goal-progress-track"
        role="progressbar"
        aria-label={`Прогресс цели ${goal.title}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progressWidth}
      >
        <span
          className="goal-progress-fill"
          style={{ width: `${progressWidth}%`, background: sphereColor }}
        />
      </div>

      {actionError && (
        <p role="alert" className="lg-error">
          {actionError}
        </p>
      )}

      <div className="goal-actions">
        <button
          type="button"
          className="lg-btn lg-btn-sm"
          data-testid="goal-edit"
          aria-label="Редактировать цель"
          onClick={() => onEdit(goal)}
        >
          Редактировать
        </button>
        <button
          type="button"
          className="lg-btn lg-btn-sm"
          data-testid="goal-archive"
          onClick={() => {
            void toggleArchive();
          }}
        >
          {goal.status === 'archived' ? 'Вернуть в работу' : 'В архив'}
        </button>
        <button
          type="button"
          className="lg-btn lg-btn-sm"
          data-testid="goal-link"
          aria-label="Ссылка на цель"
          title="Скопировать ссылку на цель"
          onClick={() => {
            void handleCopyLink();
          }}
        >
          Ссылка
        </button>
        <button
          type="button"
          className="lg-btn lg-btn-sm lg-btn-danger"
          data-testid="goal-delete"
          aria-label="Удалить цель"
          onClick={() => onDelete(goal)}
        >
          Удалить
        </button>
      </div>

      {linkMessage && (
        <p aria-live="polite" className="lg-small lg-muted goal-link-status">
          {linkMessage}
        </p>
      )}

      {detailsOpen && (
        <div data-testid="goal-details" id={detailsId} className="goal-details">
          {goal.description && <p className="goal-description">{goal.description}</p>}
          {goal.reason && (
            <p className="goal-detail-line">
              <span className="lg-muted">Причина: </span>
              {goal.reason}
            </p>
          )}
          {goal.startState && (
            <p className="goal-detail-line">
              <span className="lg-muted">Исходное состояние: </span>
              {goal.startState}
            </p>
          )}
          {goal.targetState && (
            <p className="goal-detail-line">
              <span className="lg-muted">Целевое состояние: </span>
              {goal.targetState}
            </p>
          )}
          <div className="goal-metrics-summary">
            {goal.metricType === 'numeric' && (
              <span className="lg-badge">
                {goal.direction === 'increase' ? 'Рост' : 'Снижение'}: {goal.baseline ?? '—'} →{' '}
                {goal.target ?? '—'}
                {goal.unit ? ` ${goal.unit}` : ''}
              </span>
            )}
            {goal.startDate && <span className="lg-badge">Старт: {goal.startDate}</span>}
            {goal.targetDate && <span className="lg-badge">Цель: {goal.targetDate}</span>}
          </div>

          {goal.metricType === 'stages' ? (
            <StageList goal={goal} />
          ) : (
            <GoalMeasurements goal={goal} color={sphereColor} />
          )}
        </div>
      )}
    </article>
  );
}
