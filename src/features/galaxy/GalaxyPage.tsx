import { useState } from 'react';
import type { Sphere } from '../../domain';
import { useData } from '../../app/store';
import { GalaxyMap } from './GalaxyMap';
import { SphereFormDialog } from './SphereFormDialog';
import { SpherePanel } from './SpherePanel';
import './galaxy.css';

type ViewMode = 'map' | 'list';

export function GalaxyPage() {
  const { data } = useData();
  const [view, setView] = useState<ViewMode>('map');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [sphereDialog, setSphereDialog] = useState<{ sphere: Sphere | null } | null>(null);

  if (!data) return null;

  const spheres = data.spheres;
  const activeSpheres = spheres.filter((sphere) => !sphere.archived);
  const archivedSpheres = spheres.filter((sphere) => sphere.archived);
  const selectedSphere = selectedId
    ? spheres.find((sphere) => sphere.id === selectedId) ?? null
    : null;
  const listSpheres = showArchived ? archivedSpheres : activeSpheres;

  const goalCounts = new Map<string, number>();
  for (const goal of data.goals) {
    if (goal.status === 'archived') continue;
    goalCounts.set(goal.sphereId, (goalCounts.get(goal.sphereId) ?? 0) + 1);
  }

  function handleSelect(sphereId: string) {
    setSelectedId(sphereId);
  }

  return (
    <section className="lg-page galaxy-page" aria-labelledby="galaxy-title">
      <div className="lg-page-head">
        <div>
          <h1 id="galaxy-title">Галактика</h1>
          <p className="lg-page-subtitle">Карта сфер жизни и созвездия целей</p>
        </div>
        <div className="galaxy-toolbar">
          <div className="galaxy-view-toggle" role="group" aria-label="Вид галактики">
            <button
              type="button"
              className={`lg-tab${view === 'map' ? ' is-active' : ''}`}
              aria-pressed={view === 'map'}
              onClick={() => setView('map')}
            >
              Карта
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

      <div
        className={`galaxy-layout${selectedSphere ? ' has-panel' : ''}`}
        data-view={view}
      >
        <div className="galaxy-map-area">
          <GalaxyMap
            spheres={activeSpheres}
            goals={data.goals}
            selectedId={selectedSphere?.id ?? null}
            onSelect={handleSelect}
          />
        </div>

        {selectedSphere && (
          <SpherePanel
            key={selectedSphere.id}
            sphere={selectedSphere}
            onClose={() => setSelectedId(null)}
            onEdit={(sphere) => setSphereDialog({ sphere })}
            onDeleted={() => setSelectedId(null)}
          />
        )}

        <aside className="lg-card galaxy-side" aria-label="Список сфер">
          <div className="galaxy-side-head">
            <h2>Сферы</h2>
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
        </aside>
      </div>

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
