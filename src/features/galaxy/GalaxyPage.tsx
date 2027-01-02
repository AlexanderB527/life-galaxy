import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toDateKey, isGoalScheduled, isValidDateKey, type DateKey, type Goal, type Horizon, type Sphere } from '../../domain';
import { parseHash } from '../../app/router';
import { useData } from '../../app/store';
import { Modal } from './Modal';
import { DailyGoalPanel } from './DailyGoalPanel';
import { QuickTaskDialog } from './QuickTaskDialog';
import { SphereFormDialog } from './SphereFormDialog';
import { SpherePanel } from './SpherePanel';
import { SpiralGalaxy } from './SpiralGalaxy';
import { nextHorizonAfter, sortSpheresForGalaxy } from './spiralGeometry';
import { GoalFormDialog } from '../goals/GoalFormDialog';
import {
  buildGalaxyHash,
  parseGalaxyHash,
  resolveGalaxyTarget,
  type GalaxyTarget,
} from './hash';
import './galaxy.css';

type ViewMode = 'galaxy' | 'list';
function checkInDate(hash: string): DateKey | undefined {
  const date = new URLSearchParams(hash.split('?')[1]).get('checkIn');
  return date && isValidDateKey(date) ? date : undefined;
}

type GoalDialog = { goalId: string } | { parentId: string | null; horizon: Horizon };

function viewFromHistory(): ViewMode {
  return window.history.state?.galaxyView === 'list' ? 'list' : 'galaxy';
}

export function GalaxyPage() {
  const { data } = useData();
  const [view, setView] = useState(viewFromHistory);
  const pageRef = useRef<HTMLElement>(null);
  const [goalDialog, setGoalDialog] = useState<GoalDialog | null>(null);
  const [focusRequest, setFocusRequest] = useState<GalaxyTarget | null>(() =>
    window.history.state?.galaxyView ? parseGalaxyHash(window.location.hash) : null,
  );
  const [hashState, setHashState] = useState<GalaxyTarget>(() => parseGalaxyHash(window.location.hash));
  const [showArchived, setShowArchived] = useState(false);
  const [sphereDialog, setSphereDialog] = useState<{ sphere: Sphere | null } | null>(null);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [agentMenu, setAgentMenu] = useState(false);
  const [promptTask, setPromptTask] = useState<{ goal?: Goal; focus: boolean } | null>(null);
  const [taskStatus, setTaskStatus] = useState<string | null>(null);
  const [dailyPanel, setDailyPanel] = useState<{ mode: 'sphere' | 'arm' | 'agent'; sphereId?: string; goalId?: string; create?: boolean; galaxy?: boolean; checkIn?: DateKey } | null>(() => {
    const date = checkInDate(window.location.hash);
    return date ? { mode: 'agent', galaxy: true, checkIn: date } : null;
  });

  const locationRef = useRef({ hash: window.location.hash, view, sphere: hashState.sphere });
  const dataRef = useRef(data);
  dataRef.current = data;

  // Browser Back/Forward and manual hash edits sync the selected sphere/goal.
  useEffect(() => {
    const syncFromHash = () => {
      if (parseHash(window.location.hash) !== 'galaxy') return;
      const hash = window.location.hash;
      const nextView = viewFromHistory();
      const previous = locationRef.current;
      if (hash === previous.hash && nextView === previous.view) return;
      const parsed = parseGalaxyHash(hash);
      locationRef.current = { hash, view: nextView, sphere: parsed.sphere };
      const sphere = dataRef.current?.spheres.find((item) => item.id === parsed.sphere);
      if (nextView === 'list' && sphere) setShowArchived(sphere.archived);
      setHashState(parsed);
      setView(nextView);
      setGoalDialog(null);
      setAgentMenu(false);
      setPromptTask(null);
      const date = checkInDate(hash);
      if (date) {
        const clean = buildGalaxyHash(parsed.sphere, parsed.goal);
        window.history.replaceState(window.history.state, '', clean);
        locationRef.current.hash = clean;
      }
      setDailyPanel(date ? { mode: 'agent', galaxy: true, checkIn: date } : null);
      setOverlayOpen(false);
      setFocusRequest(parsed.sphere || parsed.goal ? parsed : { sphere: previous.sphere, goal: null });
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
      window.history.replaceState(window.history.state, '', clean);
      locationRef.current = { hash: clean, view: viewFromHistory(), sphere: targetSphere };
      setHashState({ sphere: targetSphere, goal: targetGoal });
    }
  }, [data, targetSphere, targetGoal]);

  // The "О сфере" overlay belongs to one sphere only; switching/clearing selection closes it.
  useEffect(() => {
    setOverlayOpen(false);
  }, [targetSphere]);

  function getFocusTarget({ sphere, goal }: GalaxyTarget): HTMLElement | SVGElement | null {
    const page = pageRef.current;
    if (!page) return null;
    const goalSelector = goal ? `[data-goal-id="${CSS.escape(goal)}"]` : null;
    const sphereSelector = sphere ? `[data-sphere-id="${CSS.escape(sphere)}"]` : null;
    return (
      (goalSelector && page.querySelector<HTMLElement | SVGElement>(
        `.sphere-list-goal${goalSelector}, .goal-star${goalSelector}, .constellation-star${goalSelector}`,
      )) ||
      (sphereSelector && page.querySelector<HTMLElement | SVGElement>(
        `.sphere-list-item${sphereSelector}, .constellation${sphereSelector}`,
      )) ||
      (sphere && page.querySelector<HTMLElement>('[data-testid="sphere-panel-open"]')) ||
      page.querySelector<HTMLElement>('.galaxy-view-toggle button[aria-pressed="true"]')
    );
  }

  useLayoutEffect(() => {
    if (!data || !focusRequest) return;
    getFocusTarget(focusRequest)?.focus();
    setFocusRequest(null);
  }, [data, focusRequest]);

  if (!data) return null;

  const orderedSpheres = sortSpheresForGalaxy(spheres);
  const activeSpheres = orderedSpheres.filter((sphere) => !sphere.archived);
  const archivedSpheres = orderedSpheres.filter((sphere) => sphere.archived);
  const selectedSphere = targetSphere
    ? spheres.find((sphere) => sphere.id === targetSphere) ?? null
    : null;
  const selectedGoalId = selectedSphere ? targetGoal : null;
  const listSpheres = showArchived ? archivedSpheres : activeSpheres;
  const editingGoal = goalDialog && 'goalId' in goalDialog
    ? allGoals.find((goal) => goal.id === goalDialog.goalId && goal.sphereId === targetSphere)
    : undefined;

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
      const entry = { galaxyView: view };
      if (mode === 'replace') window.history.replaceState(entry, '', clean);
      else window.history.pushState(entry, '', clean);
    }
    locationRef.current = { hash: clean, view, sphere: sphereId };
    setHashState({ sphere: sphereId, goal: goalId });
  }

  function handleSelect(sphereId: string) {
    if (sphereId !== targetSphere) commitTarget(sphereId, null);
  }

  function switchView(nextView: ViewMode) {
    if (nextView === view) return;
    if (nextView === 'list' && selectedSphere) setShowArchived(selectedSphere.archived);
    const hash = buildGalaxyHash(targetSphere, targetGoal);
    window.history.pushState({ galaxyView: nextView }, '', hash);
    locationRef.current = { hash, view: nextView, sphere: targetSphere };
    setView(nextView);
    if (targetSphere) setFocusRequest(resolved);
  }

  function openGoal(goal: Goal) {
    commitTarget(goal.sphereId, goal.id);
    if (goal.dailyPlan && !isGoalScheduled(goal, toDateKey())) setDailyPanel({ mode: 'sphere', sphereId: goal.sphereId, goalId: goal.id });
    else setGoalDialog({ goalId: goal.id });
  }

  function createGoal(parentId: string | null, horizon: Horizon) {
    setGoalDialog({ parentId, horizon: parentId ? nextHorizonAfter(horizon) ?? horizon : horizon });
  }


  return (
    <section ref={pageRef} className="lg-page galaxy-page" aria-labelledby="galaxy-title">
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
              onClick={() => switchView('galaxy')}
            >
              Галактика
            </button>
            <button
              type="button"
              className={`lg-tab${view === 'list' ? ' is-active' : ''}`}
              aria-pressed={view === 'list'}
              onClick={() => switchView('list')}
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
            onClick={() => {
              commitTarget(null, null);
              setFocusRequest({ sphere: selectedSphere.id, goal: null });
            }}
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
            {!selectedSphere.archived && <>
              <button type="button" className="lg-btn lg-btn-primary" onClick={() => setDailyPanel({ mode: 'sphere', sphereId: selectedSphere.id, create: true })}>+ Цель на день</button>
              <button type="button" className="lg-btn" onClick={() => setDailyPanel({ mode: 'sphere', sphereId: selectedSphere.id })}>Дневные цели</button>
            </>}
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
            goals={data.goals.filter((goal) => !goal.dailyPlan || goal.status !== 'active' || goal.targetDate === toDateKey())}
            selectedSphereId={selectedSphere?.id ?? null}
            selectedGoalId={selectedGoalId}
            onSelectSphere={handleSelect}
            onSelectArm={(sphereId) => setDailyPanel({ mode: 'arm', sphereId })}
            onAgent={(sphereId, goalId) => {
              if (sphereId) setDailyPanel({ mode: 'agent', sphereId, goalId });
              else setAgentMenu(true);
            }}
            onOpenGoal={openGoal}
            onCreateGoal={createGoal}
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
                        data-sphere-id={sphere.id}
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
                      {isSelected && (
                        <ul className="sphere-list-goals" aria-label={`Цели сферы ${sphere.name}`}>
                          {allGoals.filter((goal) =>
                            goal.sphereId === sphere.id && (goal.status !== 'archived' || goal.id === selectedGoalId),
                          ).map((goal) => (
                            <li key={goal.id}>
                              <button
                                type="button"
                                className="lg-btn sphere-list-goal"
                                data-goal-id={goal.id}
                                aria-current={goal.id === selectedGoalId ? 'true' : undefined}
                                onClick={() => openGoal(goal)}
                              >
                                {goal.title}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })
              )}
            </ul>
          </section>
        )}
      </div>

      {selectedSphere && goalDialog && (
        'goalId' in goalDialog ? editingGoal && (
          <GoalFormDialog
            key={editingGoal.id}
            sphere={selectedSphere}
            goal={editingGoal}
            onOpenChild={openGoal}
            onTask={(focus) => setPromptTask({ goal: editingGoal, focus })}
            onChild={() => createGoal(editingGoal.id, editingGoal.horizon)}
            onAgent={() => {
              setGoalDialog(null);
              setDailyPanel({ mode: 'agent', sphereId: selectedSphere.id, goalId: editingGoal.id });
            }}
            onClose={() => setGoalDialog(null)}
            returnFocus={() => getFocusTarget(resolved)}
            onSaved={(goal) => commitTarget(goal.sphereId, goal.id)}
          />
        ) : (
          <GoalFormDialog
            key={`create-${goalDialog.parentId ?? 'root'}`}
            sphere={selectedSphere}
            presetParentId={goalDialog.parentId}
            presetHorizon={goalDialog.horizon}
            onClose={() => setGoalDialog(null)}
            onSaved={(goal) => {
              commitTarget(goal.sphereId, goal.id);
              setFocusRequest({ sphere: goal.sphereId, goal: goal.id });
            }}
          />
        )
      )}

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

      {agentMenu && (
        <Modal labelledBy="galaxy-agent-menu-title" onClose={() => setAgentMenu(false)} testId="galaxy-agent-menu">
          <h2 id="galaxy-agent-menu-title" className="gx-modal-title">Агент</h2>
          <div className="gx-form">
            <button type="button" className="lg-btn lg-btn-primary" onClick={() => {
              setAgentMenu(false);
              setDailyPanel({ mode: 'agent', galaxy: true });
            }}>Открыть чат</button>
            <button type="button" className="lg-btn" onClick={() => {
              setAgentMenu(false);
              setPromptTask({ focus: true });
            }}>Новая задача</button>
            <button type="button" className="lg-btn lg-btn-ghost" onClick={() => setAgentMenu(false)}>Закрыть</button>
          </div>
        </Modal>
      )}

      {promptTask && (
        <QuickTaskDialog sphere={promptTask.goal ? selectedSphere ?? undefined : undefined}
          goal={promptTask.goal} focus={promptTask.focus} onClose={() => setPromptTask(null)}
          onSaved={(task) => setTaskStatus(`Задача добавлена на ${task.date}: ${task.title}`)} />
      )}

      {quickTaskOpen && selectedSphere && (
        <QuickTaskDialog
          sphere={selectedSphere}
          onClose={() => setQuickTaskOpen(false)}
          onSaved={(task) => setTaskStatus(`Задача добавлена на ${task.date}: ${task.title}`)}
        />
      )}

      {dailyPanel && (
        <DailyGoalPanel {...dailyPanel} date={dailyPanel.checkIn ?? toDateKey()} checkIn={Boolean(dailyPanel.checkIn)} onOpenGoal={(goal) => {
          setDailyPanel(null);
          openGoal(goal);
        }} onClose={() => {
          setDailyPanel(null);
          if (dailyPanel.goalId && dailyPanel.goalId === targetGoal) setFocusRequest(resolved);
        }} />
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
