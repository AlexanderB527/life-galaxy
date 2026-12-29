import { useEffect, useRef, type CSSProperties } from 'react';
import {
  HORIZON_LABELS,
  computeGoalProgress,
  type Goal,
  type GoalStatus,
  type Sphere,
} from '../../domain';
import { useData } from '../../app/store';
import { nextHorizonAfter } from './NodeGoalDialog';

const STATUS_LABELS: Record<GoalStatus, string> = {
  active: 'Активна',
  completed: 'Завершена',
  archived: 'В архиве',
};

interface GoalPopoverProps {
  goal: Goal;
  sphere: Sphere;
  style?: CSSProperties;
  onClose: () => void;
  onEdit: (goal: Goal) => void;
  onAddSubgoal: (goal: Goal) => void;
}

export function GoalPopover({
  goal,
  sphere,
  style,
  onClose,
  onEdit,
  onAddSubgoal,
}: GoalPopoverProps) {
  const { data } = useData();
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [goal.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Modal dialogs above the popover handle their own Escape first.
      if (document.querySelector('.gx-modal')) return;
      event.preventDefault();
      closeRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const progress = computeGoalProgress(goal, data?.measurements ?? []);
  const description = goal.description.trim();
  const reason = goal.reason.trim();
  const canAddSubgoal = nextHorizonAfter(goal.horizon) !== null;

  return (
    <div
      ref={ref}
      className="goal-popover"
      data-testid="goal-popover"
      data-sphere-id={sphere.id}
      role="dialog"
      aria-label={`Цель: ${goal.title}`}
      tabIndex={-1}
      style={style}
    >
      <div className="goal-popover-head">
        <h3 className="goal-popover-title" data-testid="goal-popover-title">
          {goal.title}
        </h3>
        <button
          type="button"
          className="lg-btn lg-btn-sm goal-popover-close"
          data-testid="goal-popover-close"
          aria-label="Закрыть"
          title="Закрыть"
          onClick={onClose}
        >
          <span aria-hidden="true">✕</span>
        </button>
      </div>

      <div className="goal-popover-badges">
        <span className="lg-badge">{HORIZON_LABELS[goal.horizon]}</span>
        <span className="lg-badge">{STATUS_LABELS[goal.status]}</span>
      </div>

      <p className="goal-popover-description" data-testid="goal-popover-description">
        {description || 'Описание не добавлено'}
      </p>
      {reason && (
        <p className="goal-popover-reason">
          <span className="lg-muted">Причина: </span>
          {reason}
        </p>
      )}

      <div className="goal-popover-progress" data-testid="goal-popover-progress">
        <span className="goal-popover-progress-caption">Прогресс</span>
        <strong className="goal-popover-progress-value">
          {progress ? `${Math.round(progress.percent)}%` : 'нет данных'}
        </strong>
        {progress?.overachieved && <span className="goal-popover-over">перевыполнена</span>}
      </div>

      <div className="goal-popover-actions">
        <button
          type="button"
          className="lg-btn lg-btn-sm"
          data-testid="goal-popover-edit"
          onClick={() => onEdit(goal)}
        >
          Редактировать
        </button>
        {canAddSubgoal && (
          <button
            type="button"
            className="lg-btn lg-btn-sm"
            data-testid="goal-popover-add-subgoal"
            onClick={() => onAddSubgoal(goal)}
          >
            Добавить подцель
          </button>
        )}
      </div>
    </div>
  );
}
