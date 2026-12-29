import { useEffect, useState, type ReactNode } from 'react';
import {
  computeGoalProgress,
  computeTaskStats,
  nowIso,
  type Sphere,
  type Task,
  type TaskStatus,
} from '../../domain';
import { useData } from '../../app/store';
import { GoalsTab } from '../goals/GoalsTab';
import { ConfirmDialog } from './ConfirmDialog';
import { QuickTaskDialog } from './QuickTaskDialog';
import { buildGalaxyHash } from './hash';
import { copyText } from './clipboard';

type TabKey = 'goals' | 'tasks' | 'results' | 'notes';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'goals', label: 'Цели' },
  { key: 'tasks', label: 'Задачи' },
  { key: 'results', label: 'Итоги' },
  { key: 'notes', label: 'Заметки' },
];

const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  planned: 'Запланирована',
  done: 'Выполнена',
  cancelled: 'Отменена',
};

interface SpherePanelProps {
  sphere: Sphere;
  goalId: string | null;
  onSelectGoal: (goalId: string | null) => void;
  onClose: () => void;
  onEdit: (sphere: Sphere) => void;
  onDeleted: () => void;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function taskBelongsToSphere(task: Task, sphereId: string, goalIds: Set<string>): boolean {
  // Task.sphereId is optional in v1.3 (legacy tasks only link through a goal).
  const linkedSphere = (task as Task & { sphereId?: string | null }).sphereId;
  return linkedSphere === sphereId || (task.goalId !== null && goalIds.has(task.goalId));
}

export function SpherePanel({
  sphere,
  goalId,
  onSelectGoal,
  onClose,
  onEdit,
  onDeleted,
}: SpherePanelProps) {
  const { data, saveItem, deleteSphere } = useData();
  const [activeTab, setActiveTab] = useState<TabKey>('goals');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [taskStatus, setTaskStatus] = useState<string | null>(null);

  useEffect(() => {
    if (goalId) setActiveTab('goals');
  }, [goalId]);

  async function handleCopyLink() {
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}${buildGalaxyHash(sphere.id, goalId)}`;
    const copied = await copyText(url);
    setCopyMessage(
      copied
        ? 'Ссылка скопирована'
        : 'Не удалось скопировать — скопируйте адрес из строки браузера',
    );
  }

  const goals = data?.goals ?? [];
  const tasks = data?.tasks ?? [];
  const measurements = data?.measurements ?? [];
  const notes = data?.notes ?? [];

  const sphereGoals = goals.filter((goal) => goal.sphereId === sphere.id);
  const goalIds = new Set(sphereGoals.map((goal) => goal.id));

  async function toggleArchive() {
    setActionError(null);
    try {
      await saveItem('spheres', {
        ...sphere,
        archived: !sphere.archived,
        updatedAt: nowIso(),
      });
    } catch (error) {
      setActionError(errorText(error));
    }
  }

  async function handleConfirmDelete() {
    setActionError(null);
    try {
      await deleteSphere(sphere.id);
      setConfirmOpen(false);
      onDeleted();
    } catch (error) {
      setConfirmOpen(false);
      setActionError(errorText(error));
    }
  }

  function renderTasksTab(): ReactNode {
    const goalTitleById = new Map(goals.map((goal) => [goal.id, goal.title]));
    const sphereTasks = tasks
      .filter((task) => taskBelongsToSphere(task, sphere.id, goalIds))
      .sort((a, b) => b.date.localeCompare(a.date) || a.createdAt.localeCompare(b.createdAt));
    if (sphereTasks.length === 0) {
      return (
        <div className="lg-empty">
          Задач по этой сфере пока нет. Нажмите «Поставить задачу», чтобы добавить первую.
        </div>
      );
    }
    return (
      <ul className="sphere-simple-list">
        {sphereTasks.map((task) => (
          <li key={task.id} className="sphere-simple-item">
            <div className="sphere-simple-main">
              <span className="sphere-simple-title">{task.title}</span>
              <span className="sphere-simple-meta">
                {task.date} · {TASK_STATUS_LABELS[task.status]}
                {task.goalId && goalTitleById.get(task.goalId)
                  ? ` · ${goalTitleById.get(task.goalId)}`
                  : ''}
              </span>
            </div>
          </li>
        ))}
      </ul>
    );
  }

  function renderResultsTab(): ReactNode {
    const activeCount = sphereGoals.filter((goal) => goal.status === 'active').length;
    const completedCount = sphereGoals.filter((goal) => goal.status === 'completed').length;
    const archivedCount = sphereGoals.filter((goal) => goal.status === 'archived').length;
    const sphereTasks = tasks.filter((task) => taskBelongsToSphere(task, sphere.id, goalIds));
    const stats = computeTaskStats(sphereTasks);
    const taskPercent = stats.percent === null ? 'нет данных' : `${Math.round(stats.percent)}%`;
    return (
      <div className="sphere-results">
        <div className="sphere-summary-grid">
          <div className="sphere-summary-card">
            <span className="sphere-summary-value">{sphereGoals.length}</span>
            <span className="sphere-summary-label">Целей всего</span>
          </div>
          <div className="sphere-summary-card">
            <span className="sphere-summary-value">{activeCount}</span>
            <span className="sphere-summary-label">Активных</span>
          </div>
          <div className="sphere-summary-card">
            <span className="sphere-summary-value">{completedCount}</span>
            <span className="sphere-summary-label">Завершено</span>
          </div>
          <div className="sphere-summary-card">
            <span className="sphere-summary-value">{archivedCount}</span>
            <span className="sphere-summary-label">В архиве</span>
          </div>
          <div className="sphere-summary-card sphere-summary-card--wide">
            <span className="sphere-summary-value">{taskPercent}</span>
            <span className="sphere-summary-label">
              Задачи: выполнено {stats.done} из {stats.active}
              {stats.cancelled > 0 ? ` (отменено ${stats.cancelled})` : ''}
            </span>
          </div>
        </div>

        <h4 className="sphere-results-title">Прогресс целей</h4>
        {sphereGoals.length === 0 ? (
          <p className="lg-muted">нет данных — в сфере пока нет целей.</p>
        ) : (
          <ul className="sphere-goal-progress-list">
            {sphereGoals.map((goal) => {
              const progress = computeGoalProgress(goal, measurements);
              return (
                <li key={goal.id} className="sphere-goal-progress-item">
                  <span className="sphere-goal-progress-title">{goal.title}</span>
                  <span className="sphere-goal-progress-value">
                    {progress ? `${Math.round(progress.percent)}%` : 'нет данных'}
                    {progress?.overachieved ? ' · перевыполнена' : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  function renderNotesTab(): ReactNode {
    const goalTitleById = new Map(goals.map((goal) => [goal.id, goal.title]));
    const sphereNotes = notes
      .filter(
        (note) =>
          note.sphereId === sphere.id || (note.goalId !== null && goalIds.has(note.goalId)),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (sphereNotes.length === 0) {
      return (
        <div className="lg-empty">
          Заметок, привязанных к сфере или её целям, пока нет. Заметки создаются в разделе «Заметки».
        </div>
      );
    }
    return (
      <ul className="sphere-simple-list">
        {sphereNotes.map((note) => (
          <li key={note.id} className="sphere-simple-item sphere-note-item">
            <span className="sphere-simple-title">{note.title || 'Без заголовка'}</span>
            {note.body && <p className="sphere-note-body">{note.body}</p>}
            <span className="sphere-simple-meta">
              {note.updatedAt.slice(0, 10)}
              {note.goalId && goalTitleById.get(note.goalId)
                ? ` · цель: ${goalTitleById.get(note.goalId)}`
                : ''}
            </span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section
      className="lg-card sphere-panel"
      data-testid="sphere-panel"
      aria-labelledby="sphere-panel-title"
    >
      <div className="sphere-panel-top">
        <button
          type="button"
          className="lg-btn lg-btn-ghost sphere-back"
          data-testid="sphere-back"
          onClick={onClose}
        >
          ← Галактика
        </button>
        <div className="sphere-panel-actions">
          <button
            type="button"
            className="lg-btn lg-btn-sm lg-btn-primary"
            data-testid="wheel-task-add"
            onClick={() => setQuickTaskOpen(true)}
          >
            Поставить задачу
          </button>
          <button type="button" className="lg-btn lg-btn-sm" onClick={() => onEdit(sphere)}>
            Редактировать
          </button>
          <button
            type="button"
            className="lg-btn lg-btn-sm"
            onClick={() => {
              void toggleArchive();
            }}
          >
            {sphere.archived ? 'Восстановить' : 'Архивировать'}
          </button>
          <button
            type="button"
            className="lg-btn lg-btn-sm"
            data-testid="sphere-copy-link"
            onClick={() => {
              void handleCopyLink();
            }}
          >
            Скопировать ссылку
          </button>
          <button
            type="button"
            className="lg-btn lg-btn-sm lg-btn-danger"
            onClick={() => setConfirmOpen(true)}
          >
            Удалить
          </button>
        </div>
      </div>

      {copyMessage && (
        <p role="status" className="lg-small lg-muted sphere-copy-status">
          {copyMessage}
        </p>
      )}
      {taskStatus && (
        <p role="status" className="lg-small sphere-task-status">
          {taskStatus}
        </p>
      )}

      <div className="sphere-panel-title-row">
        <span className="sphere-dot sphere-dot--lg" style={{ background: sphere.color }} aria-hidden="true" />
        <h2 id="sphere-panel-title" className="sphere-panel-title">
          {sphere.name}
        </h2>
        {sphere.archived && <span className="lg-badge">В архиве</span>}
      </div>
      {sphere.description && <p className="sphere-panel-description">{sphere.description}</p>}

      {actionError && (
        <p role="alert" className="lg-error">
          {actionError}
        </p>
      )}

      <div className="lg-tabs sphere-tabs" role="tablist" aria-label="Разделы сферы">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`sphere-tab-${tab.key}`}
            className={`lg-tab${activeTab === tab.key ? ' is-active' : ''}`}
            aria-selected={activeTab === tab.key}
            aria-controls="sphere-tabpanel"
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id="sphere-tabpanel"
        aria-labelledby={`sphere-tab-${activeTab}`}
        className="sphere-tabpanel"
      >
        {activeTab === 'goals' && (
          <GoalsTab sphere={sphere} goalId={goalId} onSelectGoal={onSelectGoal} />
        )}
        {activeTab === 'tasks' && renderTasksTab()}
        {activeTab === 'results' && renderResultsTab()}
        {activeTab === 'notes' && renderNotesTab()}
      </div>

      {confirmOpen && (
        <ConfirmDialog
          title={`Удалить сферу «${sphere.name}»?`}
          message="Будут безвозвратно удалены все цели этой сферы, их измерения и задачи, а также сама сфера. Заметки сохранятся, но потеряют привязку к сфере и её целям."
          onConfirm={handleConfirmDelete}
          onCancel={() => setConfirmOpen(false)}
        />
      )}

      {quickTaskOpen && (
        <QuickTaskDialog
          sphere={sphere}
          onClose={() => setQuickTaskOpen(false)}
          onSaved={(task) => setTaskStatus(`Задача добавлена на ${task.date}: ${task.title}`)}
        />
      )}
    </section>
  );
}
