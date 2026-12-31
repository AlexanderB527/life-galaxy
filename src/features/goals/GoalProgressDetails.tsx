import { useId, useState } from 'react';
import { useData } from '../../app/store';
import type { Goal, GoalProgress } from '../../domain';

interface GoalProgressDetailsProps {
  goal: Goal;
  progress: GoalProgress | null;
  basis: string;
  disabled?: boolean;
  onConfirmed?: () => void;
}

export function GoalProgressDetails({ goal, progress, basis, disabled, onConfirmed }: GoalProgressDetailsProps) {
  const { confirmGoalAchievement } = useData();
  const id = useId();
  const [checking, setChecking] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const needsReason = !progress || progress.rawPercent < 100;

  async function confirm() {
    if (busy || disabled || (needsReason && !reason.trim())) return;
    setBusy(true);
    setError('');
    try {
      await confirmGoalAchievement(goal.id, goal.updatedAt, basis, reason);
      setChecking(false);
      setReason('');
      onConfirmed?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось подтвердить достижение.');
      setChecking(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="daily-stack">
      <details>
        <summary className="lg-btn lg-btn-sm">Как рассчитан прогресс</summary>
        <p className="lg-muted lg-small daily-break">{basis} Выполнение задач учитывается отдельно.</p>
      </details>
      {goal.achievement && (
        <details>
          <summary className="lg-btn lg-btn-sm">Последнее подтверждение достижения</summary>
          <p className="daily-break">
            <time dateTime={goal.achievement.confirmedAt}>
              {new Date(goal.achievement.confirmedAt).toLocaleDateString('ru-RU')}
            </time>
            {' · '}{goal.achievement.basis}
          </p>
          {goal.achievement.reason && <p className="daily-break">{goal.achievement.reason}</p>}
        </details>
      )}
      {error && <p className="lg-error" role="alert">{error}</p>}
      {goal.status === 'active' && !goal.dailyPlan && (
        checking && !disabled ? (
          <div className="lg-card-soft daily-stack">
            <p className="daily-break">{basis}</p>
            <p className="lg-small">Подтвердите достижение, если результат соответствует вашим критериям качества.</p>
            {needsReason && (
              <div className="lg-field">
                <label htmlFor={id}>Почему цель достигнута при таком прогрессе?</label>
                <textarea
                  id={id}
                  className="lg-textarea"
                  value={reason}
                  disabled={busy}
                  onChange={(event) => {
                    event.stopPropagation();
                    setReason(event.target.value);
                  }}
                />
              </div>
            )}
            <div className="lg-row">
              <button type="button" className="lg-btn lg-btn-primary" disabled={busy || (needsReason && !reason.trim())}
                onClick={() => void confirm()}>
                Подтвердить достижение
              </button>
              <button type="button" className="lg-btn" disabled={busy} onClick={() => setChecking(false)}>
                Отмена подтверждения
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="lg-btn lg-btn-sm" disabled={disabled}
            onClick={() => { setError(''); setChecking(true); }}>
            Отметить цель достигнутой
          </button>
        )
      )}
    </div>
  );
}
