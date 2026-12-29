import { computeTaskStats, type Task } from '../../domain';

export function TaskStatsView({ tasks }: { tasks: Task[] }) {
  const stats = computeTaskStats(tasks);
  const percentText =
    stats.percent === null || !Number.isFinite(stats.percent) ? 'нет данных' : `${Math.round(stats.percent)}%`;
  return (
    <div className="daily-stats" data-testid="task-stats" role="status" aria-live="polite">
      <span className="daily-stats-percent">{percentText}</span>
      <span>
        Выполнено: {stats.done} из {stats.active} активных
      </span>
      {stats.cancelled > 0 ? <span className="lg-muted">Отменено: {stats.cancelled}</span> : null}
    </div>
  );
}
