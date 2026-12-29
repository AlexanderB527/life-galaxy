import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { Goal, Sphere } from '../../domain';
import {
  CONSTELLATION_BASE_SCALE,
  EMPTY_HINT,
  EMPTY_HINT_Y,
  ROOT_LABEL_Y,
  SPIRAL_CENTER,
  SPIRAL_VIEWBOX,
  buildConstellationSystem,
  buildMapGoalLayout,
  computeSystemZoom,
  patternFor,
  spiralArmPath,
  spiralNodePlacement,
} from './spiralGeometry';
import { GoalFormDialog } from '../goals/GoalFormDialog';
import { GoalPopover } from './GoalPopover';
import { NodeGoalDialog, nextHorizonAfter } from './NodeGoalDialog';

interface SpiralGalaxyProps {
  spheres: Sphere[];
  goals: Goal[];
  selectedSphereId: string | null;
  selectedGoalId: string | null;
  onSelectSphere: (sphereId: string) => void;
  onSelectGoal: (goalId: string, sphereId?: string) => void;
}

interface BackgroundStar {
  x: number;
  y: number;
  r: number;
  o: number;
}

function createBackgroundStars(): BackgroundStar[] {
  let seed = 20261230;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: 140 }, () => ({
    x: Number((next() * SPIRAL_VIEWBOX.width).toFixed(1)),
    y: Number((next() * SPIRAL_VIEWBOX.height).toFixed(1)),
    r: Number((0.4 + next() * 1).toFixed(2)),
    o: Number((0.12 + next() * 0.55).toFixed(2)),
  }));
}

const BACKGROUND_STARS = createBackgroundStars();
const ORBIT_RADII = [120, 190, 260];
const BUTTON_OFFSET_PX = 34;

function truncateName(name: string, limit = 24): string {
  const trimmed = name.trim();
  if (trimmed.length <= limit) return trimmed;
  return `${trimmed.slice(0, limit - 1).trimEnd()}…`;
}

function clampPercent(rawPercent: number, offsetPx: number): string {
  return `clamp(calc(24px - ${offsetPx.toFixed(1)}px), ${rawPercent.toFixed(3)}%, calc(100% - 24px - ${offsetPx.toFixed(1)}px))`;
}

export function SpiralGalaxy({
  spheres,
  goals,
  selectedSphereId,
  selectedGoalId,
  onSelectSphere,
  onSelectGoal,
}: SpiralGalaxyProps) {
  const [nodeDialog, setNodeDialog] = useState<{
    parent: Goal | null;
    openPopoverOnSaved: boolean;
  } | null>(null);
  const [editGoal, setEditGoal] = useState<Goal | null>(null);
  const [popoverClosed, setPopoverClosed] = useState(false);
  const [popoverInset, setPopoverInset] = useState(0);
  const mapRef = useRef<HTMLDivElement>(null);
  const suppressedGoalRef = useRef<string | null>(null);
  const lastGoalRef = useRef<string | null | undefined>(undefined);
  const prevSphereRef = useRef<string | null | undefined>(undefined);
  // Animate only when the selected sphere changes; goal changes inside the zoomed
  // system snap to the recalculated bbox immediately so new stars are never transiently clipped.
  const animateZoom =
    prevSphereRef.current !== undefined && prevSphereRef.current !== selectedSphereId;
  useEffect(() => {
    prevSphereRef.current = selectedSphereId;
  }, [selectedSphereId]);

  useEffect(() => {
    if (selectedGoalId === lastGoalRef.current) return;
    lastGoalRef.current = selectedGoalId;
    const suppressed = suppressedGoalRef.current;
    suppressedGoalRef.current = null;
    setPopoverClosed(selectedGoalId !== null && suppressed === selectedGoalId);
  }, [selectedGoalId]);

  function handleGoalSelect(goalId: string, sphereId?: string) {
    suppressedGoalRef.current = null;
    setPopoverClosed(false);
    onSelectGoal(goalId, sphereId ?? selectedSphereId ?? undefined);
  }

  const total = spheres.length;
  const placements = spheres.map((sphere, index) => ({
    sphere,
    index,
    placement: spiralNodePlacement(index, total),
  }));
  const selectedIndex = spheres.findIndex((sphere) => sphere.id === selectedSphereId);
  const selectedEntry = selectedIndex >= 0 ? placements[selectedIndex] : null;
  const selectedSphere = selectedEntry?.sphere ?? null;
  const selectedPlacement = selectedEntry?.placement ?? null;

  const sphereGoals = selectedSphere
    ? goals.filter((goal) => goal.sphereId === selectedSphere.id)
    : [];
  const system = selectedSphere
    ? buildConstellationSystem(sphereGoals, selectedSphere.name)
    : null;
  const selectedGoal = selectedGoalId
    ? goals.find((goal) => goal.id === selectedGoalId) ?? null
    : null;
  const showPopover = Boolean(selectedGoal && selectedSphere && !popoverClosed);

  // On narrow screens the popover is a bottom sheet inside the map; reserve its
  // height (plus a gap) in viewBox units so the zoomed star system fits above it.
  useLayoutEffect(() => {
    const measure = () => {
      const mapEl = mapRef.current;
      if (!mapEl) return;
      const narrow =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(max-width: 640px)').matches;
      const popEl = mapEl.querySelector('[data-testid="goal-popover"]');
      if (!showPopover || !narrow || !popEl) {
        setPopoverInset((prev) => (prev === 0 ? prev : 0));
        return;
      }
      const mapRect = mapEl.getBoundingClientRect();
      const popRect = popEl.getBoundingClientRect();
      if (mapRect.height <= 0 || popRect.height <= 0) return;
      const reservedCss = mapRect.bottom - popRect.top + 8;
      const usableCss = Math.max(70, mapRect.height - reservedCss);
      const insetUser = Math.round(
        (1 - usableCss / mapRect.height) * SPIRAL_VIEWBOX.height,
      );
      setPopoverInset((prev) => (Math.abs(prev - insetUser) > 1 ? insetUser : prev));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [showPopover, selectedGoalId, popoverClosed, goals, spheres.length, selectedSphereId]);

  const effectiveInset = showPopover ? popoverInset : 0;
  const zoom =
    selectedPlacement && system
      ? computeSystemZoom(
          system.bounds,
          selectedPlacement.x,
          selectedPlacement.y,
          SPIRAL_VIEWBOX,
          effectiveInset,
        )
      : { scale: 1, tx: 0, ty: 0 };
  const zoomTransform = `translate(${zoom.tx.toFixed(2)}px, ${zoom.ty.toFixed(2)}px) scale(${zoom.scale.toFixed(3)})`;

  const nodePositions = new Map<string, { x: number; y: number }>();
  if (system && selectedPlacement) {
    for (const node of system.nodes) {
      nodePositions.set(node.goal.id, {
        x: selectedPlacement.x + node.x,
        y: selectedPlacement.y + node.y,
      });
    }
  }

  const mapSystems = placements.map(({ sphere, placement }) => {
    const sphereMapGoals = goals.filter(
      (goal) => goal.sphereId === sphere.id && goal.status !== 'archived',
    );
    return { sphere, placement, layout: buildMapGoalLayout(sphereMapGoals) };
  });

  let popoverStyle: CSSProperties | undefined;
  if (selectedGoal && selectedPlacement && system) {
    const goalWorld = nodePositions.get(selectedGoal.id) ?? {
      x: selectedPlacement.x,
      y: selectedPlacement.y,
    };
    const goalVbX = zoom.tx + zoom.scale * goalWorld.x;
    const goalVbY = zoom.ty + zoom.scale * goalWorld.y;
    const starInLeftHalf = goalVbX / SPIRAL_VIEWBOX.width < 0.5;
    const starInTopHalf = goalVbY / SPIRAL_VIEWBOX.height < 0.5;
    // Place the popover in the corner diagonal to the selected star so the star and
    // its add-subgoal button stay visible as much as possible.
    popoverStyle = {
      ...(starInTopHalf ? { bottom: '10px' } : { top: '10px' }),
      ...(starInLeftHalf ? { right: '10px' } : { left: '10px' }),
    };
  }

  function overlayPosition(worldX: number, worldY: number, dx: number, dy: number) {
    const rawX = ((zoom.tx + zoom.scale * worldX) / SPIRAL_VIEWBOX.width) * 100;
    const rawY = ((zoom.ty + zoom.scale * worldY) / SPIRAL_VIEWBOX.height) * 100;
    return {
      left: clampPercent(rawX, dx),
      top: clampPercent(rawY, dy),
      transform: `translate(-50%, -50%) translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`,
    };
  }

  const showSystemActions = Boolean(selectedSphere && selectedPlacement && system);

  return (
    <>
      <div className="spiral-galaxy-wrap">
        <div
          ref={mapRef}
          className={`galaxy-map spiral-map${showPopover ? ' has-popover' : ''}`}
          data-testid="galaxy-map"
          role="group"
          aria-label="Спиральная галактика сфер жизни"
        >
          <svg
            className="spiral-svg"
            data-testid="spiral-galaxy"
            viewBox={`0 0 ${SPIRAL_VIEWBOX.width} ${SPIRAL_VIEWBOX.height}`}
            preserveAspectRatio="xMidYMid meet"
            focusable="false"
          >
            <defs>
              <radialGradient id="spiral-nebula" cx="50%" cy="50%" r="62%">
                <stop offset="0%" stopColor="#7761cb" stopOpacity="0.3" />
                <stop offset="55%" stopColor="#3b2c7a" stopOpacity="0.11" />
                <stop offset="100%" stopColor="#070c1a" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="spiral-core-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#f2e8ff" stopOpacity="0.85" />
                <stop offset="30%" stopColor="#b7a0ff" stopOpacity="0.5" />
                <stop offset="100%" stopColor="#7761cb" stopOpacity="0" />
              </radialGradient>
            </defs>

            <rect width={SPIRAL_VIEWBOX.width} height={SPIRAL_VIEWBOX.height} fill="#070c1a" />
            <rect
              width={SPIRAL_VIEWBOX.width}
              height={SPIRAL_VIEWBOX.height}
              fill="url(#spiral-nebula)"
            />
            <g aria-hidden="true">
              {BACKGROUND_STARS.map((star, index) => (
                <circle
                  key={index}
                  cx={star.x}
                  cy={star.y}
                  r={star.r}
                  fill="#b5c5ee"
                  opacity={star.o}
                />
              ))}
            </g>

            <g
              className="spiral-zoom-layer"
              data-zoom-scale={zoom.scale.toFixed(3)}
              style={{ transform: zoomTransform, transition: animateZoom ? undefined : 'none' }}
            >
              <g className="spiral-arms" aria-hidden="true">
                {ORBIT_RADII.map((radius) => (
                  <circle
                    key={radius}
                    cx={SPIRAL_CENTER.x}
                    cy={SPIRAL_CENTER.y}
                    r={radius}
                    fill="none"
                    stroke="#8595bd"
                    strokeOpacity="0.09"
                    strokeWidth="1"
                    strokeDasharray="2 8"
                  />
                ))}
                {placements.map(({ sphere, index }) => {
                  const d = spiralArmPath(index, total);
                  return (
                    <g key={sphere.id} className="spiral-arm-group">
                      <path
                        d={d}
                        fill="none"
                        stroke={sphere.color}
                        strokeOpacity="0.07"
                        strokeWidth="26"
                        strokeLinecap="round"
                      />
                      <path
                        d={d}
                        fill="none"
                        stroke={sphere.color}
                        strokeOpacity="0.16"
                        strokeWidth="9"
                        strokeLinecap="round"
                      />
                      <path
                        className="spiral-arm-path"
                        data-testid="spiral-arm"
                        data-sphere-id={sphere.id}
                        data-x={placements[index].placement.xStr}
                        data-y={placements[index].placement.yStr}
                        d={d}
                        fill="none"
                        stroke={sphere.color}
                        strokeOpacity="0.66"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                      />
                    </g>
                  );
                })}
              </g>

              <g className="spiral-core" aria-hidden="true">
                <circle cx={SPIRAL_CENTER.x} cy={SPIRAL_CENTER.y} r="74" fill="url(#spiral-core-glow)" />
                <circle cx={SPIRAL_CENTER.x} cy={SPIRAL_CENTER.y} r="22" fill="#141c38" opacity="0.85" />
                <text
                  className="spiral-core-title"
                  x={SPIRAL_CENTER.x}
                  y={SPIRAL_CENTER.y - 2}
                  textAnchor="middle"
                  fill="#f0f4ff"
                >
                  Моя жизнь
                </text>
                <text
                  className="spiral-core-subtitle"
                  x={SPIRAL_CENTER.x}
                  y={SPIRAL_CENTER.y + 14}
                  textAnchor="middle"
                  fill="#c0cceb"
                >
                  Стратегия
                </text>
              </g>

              {placements.map(({ sphere, placement }) => {
                const selected = sphere.id === selectedSphereId;
                const pattern = patternFor(sphere.patternIndex);
                const description = sphere.description.trim();
                const patternRotation = `rotate(${(placement.angleDeg + 90).toFixed(2)})`;
                return (
                  <g
                    key={sphere.id}
                    className={`constellation${selected ? ' is-selected' : ''}`}
                    data-testid="constellation"
                    data-sphere-id={sphere.id}
                    data-x={placement.xStr}
                    data-y={placement.yStr}
                    data-pattern-index={sphere.patternIndex}
                    role="button"
                    tabIndex={0}
                    aria-label={`Сфера: ${sphere.name}`}
                    aria-description={description || sphere.name}
                    aria-pressed={selected}
                    transform={`translate(${placement.xStr} ${placement.yStr})`}
                    onClick={() => onSelectSphere(sphere.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onSelectSphere(sphere.id);
                      }
                    }}
                  >
                    <title>{description ? `${sphere.name} — ${description}` : sphere.name}</title>
                    <circle r="46" fill="transparent" />
                    <circle
                      className="constellation-glow"
                      r="46"
                      fill={sphere.color}
                      opacity={selected ? 0.26 : 0.14}
                    />
                    <circle
                      className="constellation-ring"
                      r="40"
                      fill="none"
                      stroke={sphere.color}
                      strokeOpacity={selected ? 0.95 : 0.5}
                      strokeWidth={selected ? 1.8 : 1.1}
                      strokeDasharray={selected ? undefined : '3 5'}
                    />
                    {selected ? (
                      <g
                        className="constellation-backdrop"
                        data-testid="constellation-backdrop"
                        aria-hidden="true"
                        opacity="0.28"
                        transform={`${patternRotation} scale(1.9)`}
                      >
                        <g
                          data-testid="constellation-pattern"
                          data-pattern-index={sphere.patternIndex}
                        >
                          <path
                            className="constellation-path"
                            d={pattern.path}
                            fill="none"
                            stroke={sphere.color}
                            strokeWidth="1.1"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          {pattern.stars.map((star, starIndex) => (
                            <circle
                              key={starIndex}
                              cx={star.x}
                              cy={star.y}
                              r={star.r}
                              fill={sphere.color}
                            />
                          ))}
                        </g>
                      </g>
                    ) : (
                      <>
                        <circle
                          className="constellation-disk"
                          r="34"
                          fill="#0a1226"
                          fillOpacity="0.82"
                          stroke={sphere.color}
                          strokeOpacity="0.38"
                          strokeWidth="1"
                        />
                        <g
                          data-testid="constellation-pattern"
                          data-pattern-index={sphere.patternIndex}
                          transform={`${patternRotation} scale(${CONSTELLATION_BASE_SCALE})`}
                        >
                          <path
                            className="constellation-path"
                            d={pattern.path}
                            fill="none"
                            stroke={sphere.color}
                            strokeOpacity="0.95"
                            strokeWidth="1.15"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          {pattern.stars.map((star, starIndex) => (
                            <circle
                              key={starIndex}
                              cx={star.x}
                              cy={star.y}
                              r={star.r}
                              fill={sphere.color}
                            />
                          ))}
                        </g>
                      </>
                    )}
                    <text
                      className="constellation-label"
                      data-testid="constellation-label"
                      x="0"
                      y="64"
                      textAnchor="middle"
                    >
                      {truncateName(sphere.name)}
                    </text>
                  </g>
                );
              })}

              <g className="spiral-map-goals">
                {mapSystems.map(({ sphere, placement, layout }) => {
                  const positions = new Map<string, { x: number; y: number }>();
                  for (const node of layout.nodes) {
                    positions.set(node.goal.id, {
                      x: placement.x + node.x,
                      y: placement.y + node.y,
                    });
                  }
                  return layout.edges.map((edge) => {
                    const child = positions.get(edge.childId);
                    if (!child) return null;
                    const parent =
                      edge.parentId === null
                        ? { x: placement.x, y: placement.y }
                        : positions.get(edge.parentId) ?? { x: placement.x, y: placement.y };
                    return (
                      <line
                        key={`map-branch-${sphere.id}-${edge.parentId ?? 'root'}-${edge.childId}`}
                        className="constellation-branch"
                        data-testid="constellation-branch"
                        data-sphere-id={sphere.id}
                        data-from-id={edge.parentId ?? 'root'}
                        data-to-id={edge.childId}
                        x1={parent.x.toFixed(2)}
                        y1={parent.y.toFixed(2)}
                        x2={child.x.toFixed(2)}
                        y2={child.y.toFixed(2)}
                        stroke={sphere.color}
                        strokeOpacity="0.55"
                        strokeWidth="1.1"
                        strokeLinecap="round"
                      />
                    );
                  });
                })}
                {mapSystems.map(({ sphere, placement, layout }) =>
                  layout.nodes.map((node) => {
                    const selected = node.goal.id === selectedGoalId;
                    return (
                      <g
                        key={`map-star-${node.goal.id}`}
                        className={`constellation-star${selected ? ' is-selected' : ''}`}
                        data-testid="constellation-star"
                        data-goal-id={node.goal.id}
                        data-sphere-id={sphere.id}
                        data-selected={selected ? 'true' : 'false'}
                        transform={`translate(${(placement.x + node.x).toFixed(2)} ${(placement.y + node.y).toFixed(2)})`}
                        role="button"
                        tabIndex={0}
                        aria-label={`Цель: ${node.goal.title}`}
                        aria-pressed={selected}
                        onClick={() => handleGoalSelect(node.goal.id, sphere.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            handleGoalSelect(node.goal.id, sphere.id);
                          }
                        }}
                      >
                        <title>{node.goal.title}</title>
                        <circle className="constellation-star-hit" r="27" fill="transparent" />
                        <circle className="constellation-star-target" r="12" fill="transparent" />
                        <circle
                          className="constellation-star-glow"
                          r="6.5"
                          fill={sphere.color}
                          opacity="0.32"
                        />
                        <circle
                          className="constellation-star-core"
                          r="3.2"
                          fill="#f4f7ff"
                          stroke={sphere.color}
                          strokeWidth="1.3"
                        />
                        {selected && (
                          <circle
                            className="constellation-star-ring"
                            r="7.2"
                            fill="none"
                            stroke="#ffffff"
                            strokeWidth="1.1"
                          />
                        )}
                      </g>
                    );
                  }),
                )}
              </g>

              {selectedSphere && selectedPlacement && system && (
                <g className="spiral-system" data-testid="constellation-system">
                  {system.edges.map((edge) => {
                    const child = nodePositions.get(edge.childId);
                    if (!child) return null;
                    const parent =
                      edge.parentId === null
                        ? { x: selectedPlacement.x, y: selectedPlacement.y }
                        : nodePositions.get(edge.parentId) ?? {
                            x: selectedPlacement.x,
                            y: selectedPlacement.y,
                          };
                    return (
                      <line
                        key={`${edge.parentId ?? 'root'}-${edge.childId}`}
                        data-testid="goal-branch"
                        data-from-id={edge.parentId ?? 'root'}
                        data-to-id={edge.childId}
                        x1={parent.x.toFixed(2)}
                        y1={parent.y.toFixed(2)}
                        x2={child.x.toFixed(2)}
                        y2={child.y.toFixed(2)}
                        stroke={selectedSphere.color}
                        strokeOpacity="0.6"
                        strokeWidth="1.2"
                        strokeLinecap="round"
                      />
                    );
                  })}

                  {system.nodes.length === 0 && (
                    <text
                      className="spiral-hint"
                      data-testid="constellation-empty-hint"
                      x={selectedPlacement.x}
                      y={selectedPlacement.y + EMPTY_HINT_Y}
                      textAnchor="middle"
                    >
                      {EMPTY_HINT}
                    </text>
                  )}

                  <g
                    className="constellation-root-star"
                    data-testid="constellation-root-star"
                    data-sphere-id={selectedSphere.id}
                    role="img"
                    aria-label={`Ядро созвездия: ${selectedSphere.name}`}
                    transform={`translate(${selectedPlacement.x.toFixed(2)} ${selectedPlacement.y.toFixed(2)})`}
                  >
                    <circle r="30" fill={selectedSphere.color} opacity="0.14" />
                    <circle r="18" fill={selectedSphere.color} opacity="0.26" />
                    <circle
                      r="11"
                      fill="none"
                      stroke={selectedSphere.color}
                      strokeWidth="1"
                      strokeOpacity="0.75"
                    />
                    <circle
                      className="constellation-root-core"
                      r="7"
                      fill="#f4f7ff"
                      stroke={selectedSphere.color}
                      strokeWidth="2"
                    />
                    <text
                      className="constellation-root-label"
                      x="0"
                      y={ROOT_LABEL_Y}
                      textAnchor="middle"
                      fill="#e5ebff"
                    >
                      {selectedSphere.name}
                    </text>
                  </g>

                  {system.nodes.map((node) => {
                    const selectedGoal = node.goal.id === selectedGoalId;
                    const worldX = selectedPlacement.x + node.x;
                    const worldY = selectedPlacement.y + node.y;
                    return (
                      <g
                        key={node.goal.id}
                        className={`goal-star${selectedGoal ? ' is-selected' : ''}`}
                        data-testid="goal-star"
                        data-goal-id={node.goal.id}
                        data-selected={selectedGoal ? 'true' : 'false'}
                        transform={`translate(${worldX.toFixed(2)} ${worldY.toFixed(2)})`}
                        role="button"
                        tabIndex={0}
                        aria-label={`Цель: ${node.goal.title}`}
                        aria-pressed={selectedGoal}
                        onClick={() => handleGoalSelect(node.goal.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            handleGoalSelect(node.goal.id);
                          }
                        }}
                      >
                        <title>{node.goal.title}</title>
                        <circle r="19" fill="transparent" />
                        <circle
                          className="goal-star-glow"
                          r="10"
                          fill={selectedSphere.color}
                          opacity="0.24"
                        />
                        <circle
                          className="goal-star-core"
                          r="4.2"
                          fill="#f4f7ff"
                          stroke={selectedSphere.color}
                          strokeWidth="1.8"
                        />
                        {selectedGoal && (
                          <circle
                            className="goal-star-ring"
                            r="8"
                            fill="none"
                            stroke="#e5ebff"
                            strokeWidth="1.1"
                          />
                        )}
                      </g>
                    );
                  })}

                  {system.nodes.map((node) => (
                    <text
                      key={`label-${node.goal.id}`}
                      className="goal-star-label"
                      x={(selectedPlacement.x + node.labelX).toFixed(2)}
                      y={(selectedPlacement.y + node.labelY).toFixed(2)}
                      textAnchor={node.labelAnchor}
                      fill="#e5ebff"
                      aria-hidden="true"
                    >
                      {node.labelText}
                    </text>
                  ))}
                </g>
              )}
            </g>
          </svg>

          {showSystemActions && selectedPlacement && system && (
            <div className="spiral-node-actions" aria-label="Действия с целями созвездия">
              <button
                type="button"
                className="node-add-btn node-add-btn--root"
                data-testid="root-add-goal"
                aria-label="Создать цель"
                title="Создать цель"
                style={overlayPosition(
                  selectedPlacement.x,
                  selectedPlacement.y,
                  BUTTON_OFFSET_PX,
                  0,
                )}
                onClick={() => setNodeDialog({ parent: null, openPopoverOnSaved: false })}
              >
                +
              </button>
              {system.nodes.map((node) => {
                if (nextHorizonAfter(node.goal.horizon) === null) return null;
                const length = Math.hypot(node.x, node.y) || 1;
                const ux = node.x / length;
                const uy = node.y / length;
                // Offset along the clockwise tangent: next to the star, clear of its radial label.
                const dx = -uy * BUTTON_OFFSET_PX;
                const dy = ux * BUTTON_OFFSET_PX;
                return (
                  <button
                    key={node.goal.id}
                    type="button"
                    className="node-add-btn"
                    data-testid="goal-add-subgoal"
                    data-goal-id={node.goal.id}
                    aria-label={`Создать подцель: ${node.goal.title}`}
                    title={`Создать подцель: ${node.goal.title}`}
                    style={overlayPosition(
                      selectedPlacement.x + node.x,
                      selectedPlacement.y + node.y,
                      dx,
                      dy,
                    )}
                    onClick={() => setNodeDialog({ parent: node.goal, openPopoverOnSaved: false })}
                  >
                    +
                  </button>
                );
              })}
            </div>
          )}

          {showPopover && selectedGoal && selectedSphere && (
            <GoalPopover
              goal={selectedGoal}
              sphere={selectedSphere}
              style={popoverStyle}
              onClose={() => setPopoverClosed(true)}
              onEdit={(goal) => setEditGoal(goal)}
              onAddSubgoal={(goal) =>
                setNodeDialog({ parent: goal, openPopoverOnSaved: true })
              }
            />
          )}
        </div>
      </div>

      {nodeDialog && selectedSphere && (
        <NodeGoalDialog
          sphere={selectedSphere}
          parent={nodeDialog.parent}
          onClose={() => setNodeDialog(null)}
          onSaved={(goal) => {
            if (nodeDialog.openPopoverOnSaved) {
              handleGoalSelect(goal.id, selectedSphere.id);
            } else {
              suppressedGoalRef.current = goal.id;
              setPopoverClosed(true);
              onSelectGoal(goal.id, selectedSphere.id);
            }
          }}
        />
      )}

      {editGoal && selectedSphere && (
        <GoalFormDialog
          key={editGoal.id}
          sphere={selectedSphere}
          goal={editGoal}
          onClose={() => setEditGoal(null)}
        />
      )}
    </>
  );
}
