import { useState, type CSSProperties, type ReactNode } from 'react';
import { HORIZON_ORDER, type Goal, type Sphere } from '../../domain';
import { useData } from '../../app/store';
import { ConfirmDialog } from '../galaxy/ConfirmDialog';
import { GoalCard } from './GoalCard';
import { GoalFormDialog } from './GoalFormDialog';
import './goals.css';

interface GoalsTabProps {
  sphere: Sphere;
  goalId?: string | null;
  onSelectGoal?: (goalId: string | null) => void;
}

function compareGoals(a: Goal, b: Goal): number {
  const byHorizon = HORIZON_ORDER[a.horizon] - HORIZON_ORDER[b.horizon];
  if (byHorizon !== 0) return byHorizon;
  const byCreated = a.createdAt.localeCompare(b.createdAt);
  if (byCreated !== 0) return byCreated;
  return a.title.localeCompare(b.title);
}

export function GoalsTab({ sphere, goalId = null, onSelectGoal }: GoalsTabProps) {
  const { data, deleteGoal } = useData();
  const [showArchived, setShowArchived] = useState(false);
  const [formState, setFormState] = useState<{ goal: Goal | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Goal | null>(null);
  const [error, setError] = useState<string | null>(null);

  const allGoals = data?.goals ?? [];
  const sphereGoals = allGoals.filter((goal) => goal.sphereId === sphere.id);
  const archivedCount = sphereGoals.filter((goal) => goal.status === 'archived').length;
  const selectedGoal = goalId ? sphereGoals.find((goal) => goal.id === goalId) ?? null : null;
  const visibleGoals =
    showArchived || selectedGoal?.status === 'archived'
      ? sphereGoals
      : sphereGoals.filter((goal) => goal.status !== 'archived');
  const visibleIds = new Set(visibleGoals.map((goal) => goal.id));

  const childrenByParent = new Map<string | null, Goal[]>();
  for (const goal of visibleGoals) {
    const parentKey = goal.parentId !== null && visibleIds.has(goal.parentId) ? goal.parentId : null;
    const bucket = childrenByParent.get(parentKey);
    if (bucket) bucket.push(goal);
    else childrenByParent.set(parentKey, [goal]);
  }
  for (const bucket of childrenByParent.values()) bucket.sort(compareGoals);
  const roots = childrenByParent.get(null) ?? [];

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteGoal(deleteTarget.id);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setDeleteTarget(null);
    }
  }

  function renderNode(goal: Goal, depth: number, ancestors: Set<string>): ReactNode {
    const kids = (childrenByParent.get(goal.id) ?? []).filter((kid) => !ancestors.has(kid.id));
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(goal.id);
    return (
      <li
        key={goal.id}
        className="goal-node"
        style={{ '--goal-depth': Math.min(depth, 4) } as CSSProperties}
      >
        <GoalCard
          goal={goal}
          sphereColor={sphere.color}
          isSelected={goal.id === goalId}
          onSelectGoal={onSelectGoal}
          onEdit={(target) => {
            onSelectGoal?.(target.id);
            setFormState({ goal: target });
          }}
          onDelete={(target) => setDeleteTarget(target)}
        />
        {kids.length > 0 && (
          <ul className="goal-children">
            {kids.map((kid) => renderNode(kid, depth + 1, nextAncestors))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <div className="goals-tab">
      <div className="goals-toolbar">
        <button
          type="button"
          className="lg-btn lg-btn-primary"
          onClick={() => setFormState({ goal: null })}
        >
          Создать цель
        </button>
        <button
          type="button"
          className="lg-btn lg-btn-sm"
          data-testid="goal-archived-toggle"
          aria-pressed={showArchived}
          onClick={() => setShowArchived((prev) => !prev)}
        >
          Архивные{archivedCount > 0 ? ` (${archivedCount})` : ''}
        </button>
      </div>

      {error && (
        <p role="alert" className="lg-error">
          {error}
        </p>
      )}

      {sphereGoals.length === 0 ? (
        <div className="lg-empty">
          В этой сфере пока нет целей. Создайте первую цель, чтобы начать путь.
        </div>
      ) : roots.length === 0 ? (
        <div className="lg-empty">
          {showArchived
            ? 'Целей пока нет.'
            : 'Все цели в архиве. Нажмите «Архивные», чтобы увидеть их.'}
        </div>
      ) : (
        <ul className="goal-tree">{roots.map((root) => renderNode(root, 0, new Set()))}</ul>
      )}

      {formState && (
        <GoalFormDialog
          key={formState.goal ? `edit-${formState.goal.id}` : 'create'}
          sphere={sphere}
          goal={formState.goal ?? undefined}
          onClose={() => setFormState(null)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Удалить цель?"
          message={`Цель «${deleteTarget.title}» и все её подцели будут удалены вместе с измерениями и задачами. Это действие нельзя отменить.`}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
