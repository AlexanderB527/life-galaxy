import { useState } from 'react';
import type { Goal } from '../../domain';
import { useData } from '../../app/store';

export function StageList({ goal, disabled, onPending }: { goal: Goal; disabled?: boolean; onPending?: (pending: boolean) => void }) {
  const { markGoalStage } = useData();
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  async function toggleStage(stageId: string) {
    const stage = goal.stages.find((item) => item.id === stageId);
    if (!stage) return;
    const nextValue = !(pending[stageId] ?? stage.completed);
    setPending((prev) => ({ ...prev, [stageId]: nextValue }));
    setError(null);
    onPending?.(true);
    try {
      await markGoalStage(goal.id, stageId, nextValue);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      onPending?.(false);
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
                disabled={disabled || Object.keys(pending).length > 0}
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
