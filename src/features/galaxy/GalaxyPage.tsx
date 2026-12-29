import { useEffect, useState } from 'react';
import type { Sphere } from '../../domain';
import { parseHash } from '../../app/router';
import { useData } from '../../app/store';
import { Modal } from './Modal';
import { QuickTaskDialog } from './QuickTaskDialog';
import { SphereFormDialog } from './SphereFormDialog';
import { SpherePanel } from './SpherePanel';
import { SpiralGalaxy } from './SpiralGalaxy';
import { sortSpheresForGalaxy } from './spiralGeometry';
import {
  buildGalaxyHash,
  parseGalaxyHash,
  resolveGalaxyTarget,
  type GalaxyTarget,
} from './hash';
import './galaxy.css';

type ViewMode = 'galaxy' | 'list';

export function GalaxyPage() {
  const { data } = useData();
  const [view, setView] = useState<ViewMode>('galaxy');
  const [hashState, setHashState] = useState<GalaxyTarget>(() => parseGalaxyHash(window.location.hash));
  const [showArchived, setShowArchived] = useState(false);
  const [sphereDialog, setSphereDialog] = useState<{ sphere: Sphere | null } | null>(null);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [taskStatus, setTaskStatus] = useState<string | null>(null);

  // Browser Back/Forward and manual hash edits sync the selected sphere/goal.
  useEffect(() => {
    const syncFromHash = () => {
      const parsed = parseGalaxyHash(window.location.hash);
      setHashState(parsed);
      if (parsed.sphere === null) setView('galaxy');
    };
    window.addEventListener('hashchange', syncFromHash);
    window.addEventListener('popstate', syncFromHash);
    return () => {
      window.removeEventListener('hashchange', syncFromHash);
      window.removeEventListener('popstate', syncFromHash);
    };
  }, []);

  const spheres = data?.spheres ?? [];
  const allGoals = data?.goals ?? [];
  const resolved = resolveGalaxyTarget(hashState, spheres, allGoals);
  const targetSphere = resolved.sphere;
  const targetGoal = resolved.goal;

  // Invalid or stale ids fall back to the map (or the sphere) and are cleaned from the URL.
  useEffect(() => {
    if (!data) return;
    if (!window.location.hash.includes('?')) return;
    const clean = buildGalaxyHash(targetSphere, targetGoal);
    if (window.location.hash !== clean && parseHash(window.location.hash) === 'galaxy') {
      window.history.replaceState(null, '', clean);
      setHashState({ sphere: targetSphere, goal: targetGoal });
    }
  }, [data, targetSphere, targetGoal]);

  // The "О сфере" overlay belongs to one sphere only; switching/clearing selection closes it.
  useEffect(() => {
    setOverlayOpen(false);
  }, [targetSphere]);

  if (!data) return null;

  const orderedSpheres = sortSpheresForGalaxy(spheres);
  const activeSpheres = orderedSpheres.filter((sphere) => !sphere.archived);
  const archivedSpheres = orderedSpheres.filter((sphere) => sphere.archived);
  const selectedSphere = targetSphere
    ? spheres.find((sphere) => sphere.id === targetSphere) ?? null
    : null;
  const selectedGoalId = selectedSphere ? targetGoal : null;
  const listSpheres = showArchived ? archivedSpheres : activeSpheres;

  const goalCounts = new Map<string, number>();
  for (const goal of data.goals) {
    if (goal.status === 'archived') continue;
    goalCounts.set(goal.sphereId, (goalCounts.get(goal.sphereId) ?? 0) + 1);
  }

  function commitTarget(
    sphereId: string | null,
    goalId: string | null,
    mode: 'push' | 'replace' = 'push',
  ) {
    const clean = buildGalaxyHash(sphereId, goalId);
    if (window.location.hash !== clean) {
      if (mode === 'replace') window.history.replaceState(null, '', clean);
      else window.history.pushState(null, '', clean);
    }
    setHashState({ sphere: sphereId, goal: goalId });
  }

  function handleSelect(sphereId: string) {
    commitTarget(sphereId, null, 'push');
  }

  return (
    <section className="lg-page galaxy-page" aria-labelledby="galaxy-title">
      <div className="lg-page-head">
        <div>
          <h1 id="galaxy-title">Галактика</h1>
          <p className="lg-page-subtitle">Спиральная галактика сфер и созвездия целей</p>
        </div>
        <div className="galaxy-toolbar">
          <div className="galaxy-view-toggle" role="group" aria-label="Вид галактики">
            <button
              type="button"
              className={`lg-tab${view === 'galaxy' ? ' is-active' : ''}`}
              aria-pressed={view === 'galaxy'}
              onClick={() => setView('galaxy')}
            >
              Галактика
            </button>
            <button
              type="button"
              className={`lg-tab${view === 'list' ? ' is-active' : ''}`}
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              Список
            </button>
          </div>
          <button
            type="button"
            className="lg-btn lg-btn-primary"
            onClick={() => setSphereDialog({ sphere: null })}
          >
            Создать сферу
          </button>
        </div>
      </div>

      {selectedSphere && (
        <div className="sphere-toolbar" role="group" aria-label={`Действия со сферой ${selectedSphere.name}`}>
          <button
            type="button"
            className="lg-btn lg-btn-sm lg-btn-ghost"
            data-testid="sphere-back"
            onClick={() => commitTarget(null, null, 'push')}
          >
            ← Галактика
          </button>
          <span className="sphere-toolbar-name">
            <span
              className="sphere-dot"
              style={{ background: selectedSphere.color }}
              aria-hidden="true"
            />
            {selectedSphere.name}
            {selectedSphere.archived && <span className="lg-badge">В архиве</span>}
          </span>
          <div className="sphere-toolbar-actions">
            <button
              type="button"
              className="lg-btn lg-btn-sm lg-btn-primary"
              data-testid="wheel-task-add"
              onClick={() => setQuickTaskOpen(true)}
            >
              Поставить задачу
            </button>
            <button
              type="button"
              className="lg-btn lg-btn-sm"
              data-testid="sphere-panel-open"
              onClick={() => setOverlayOpen(true)}
            >
              О сфере
            </button>
          </div>
        </div>
      )}
      {taskStatus && (
        <p role="status" className="lg-small sphere-task-status">
          {taskStatus}
        </p>
      )}

      <div className="galaxy-content spiral-view">
        {view === 'galaxy' ? (
          <SpiralGalaxy
            spheres={activeSpheres}
            goals={data.goals}
            selectedSphereId={selectedSphere?.id ?? null}
            selectedGoalId={selectedGoalId}
            onSelectSphere={handleSelect}
            onSelectGoal={(goalId, sphereId) => {
              const targetSphereId = sphereId ?? selectedSphere?.id ?? null;
              if (targetSphereId) commitTarget(targetSphereId, goalId, 'push');
            }}
          />
        ) : (
          <section className="lg-card sphere-list-view" aria-label="Список сфер">
            <div className="sphere-list-view-head">
              <div>
                <h2>Список сфер</h2>
                <p className="lg-muted lg-small">Полноэкранный вид для доступности и работы с архивом</p>
              </div>
              <button
                type="button"
                className="lg-btn lg-btn-sm"
                data-testid="sphere-archived-toggle"
                aria-pressed={showArchived}
                onClick={() => setShowArchived((prev) => !prev)}
              >
                Архивные{archivedSpheres.length > 0 ? ` (${archivedSpheres.length})` : ''}
              </button>
            </div>
            <ul className="sphere-list" data-testid="sphere-list">
              {listSpheres.length === 0 ? (
                <li className="sphere-list-empty lg-muted lg-small">
                  {showArchived ? 'Архивных сфер нет.' : 'Активных сфер нет.'}
                </li>
              ) : (
                listSpheres.map((sphere) => {
                  const goalCount = goalCounts.get(sphere.id) ?? 0;
                  const isSelected = selectedSphere?.id === sphere.id;
                  return (
                    <li key={sphere.id}>
                      <button
                        type="button"
                        className={`sphere-list-item${isSelected ? ' is-active' : ''}`}
                        data-testid="sphere-list-item"
                        data-archived={sphere.archived ? 'true' : 'false'}
                        aria-current={isSelected ? 'true' : undefined}
                        onClick={() => handleSelect(sphere.id)}
                      >
                        <span
                          className="sphere-dot"
                          style={{ background: sphere.color }}
                          aria-hidden="true"
                        />
                        <span className="sphere-item-text">
                          <span className="sphere-item-name">{sphere.name}</span>
                          <span className="sphere-item-meta">
                            {goalCount > 0 ? `Целей: ${goalCount}` : 'Пока без целей'}
                            {sphere.archived ? ' · Архив' : ''}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </section>
        )}
      </div>

      {selectedSphere && overlayOpen && (
        <Modal
          labelledBy="sphere-panel-title"
          onClose={() => setOverlayOpen(false)}
          className="gx-modal--wide sphere-overlay"
          testId="sphere-overlay"
        >
          <div className="sphere-overlay-head">
            <button
              type="button"
              className="lg-btn lg-btn-sm"
              data-testid="sphere-overlay-close"
              aria-label="Закрыть"
              onClick={() => setOverlayOpen(false)}
            >
              Закрыть
            </button>
          </div>
          <SpherePanel
            key={selectedSphere.id}
            sphere={selectedSphere}
            goalId={selectedGoalId}
            onSelectGoal={(goalId) => commitTarget(selectedSphere.id, goalId, 'push')}
            onQuickTask={() => setQuickTaskOpen(true)}
            onEdit={(sphere) => setSphereDialog({ sphere })}
            onDeleted={() => {
              setOverlayOpen(false);
              commitTarget(null, null, 'replace');
            }}
          />
        </Modal>
      )}

      {quickTaskOpen && selectedSphere && (
        <QuickTaskDialog
          sphere={selectedSphere}
          onClose={() => setQuickTaskOpen(false)}
          onSaved={(task) => setTaskStatus(`Задача добавлена на ${task.date}: ${task.title}`)}
        />
      )}

      {sphereDialog && (
        <SphereFormDialog
          key={sphereDialog.sphere?.id ?? 'new'}
          sphere={sphereDialog.sphere ?? undefined}
          onClose={() => setSphereDialog(null)}
          onSaved={() => {
            if (!sphereDialog.sphere) setShowArchived(false);
          }}
        />
      )}
    </section>
  );
}
