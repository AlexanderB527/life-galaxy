import type { Goal, Sphere } from '../../domain';
import {
  GOAL_STAR_OFFSETS,
  MAP_CENTER,
  MAP_VIEWBOX,
  patternFor,
  sphereMapPosition,
  truncateLabel,
} from './constellations';

interface GalaxyMapProps {
  spheres: Sphere[];
  goals: Goal[];
  selectedId: string | null;
  onSelect: (sphereId: string) => void;
}

interface BackgroundStar {
  x: number;
  y: number;
  r: number;
  o: number;
}

function createBackgroundStars(): BackgroundStar[] {
  let seed = 20261229;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: 64 }, () => ({
    x: Number((next() * MAP_VIEWBOX.width).toFixed(1)),
    y: Number((next() * MAP_VIEWBOX.height).toFixed(1)),
    r: Number((0.45 + next() * 0.65).toFixed(2)),
    o: Number((0.12 + next() * 0.45).toFixed(2)),
  }));
}

const BACKGROUND_STARS = createBackgroundStars();
const ORBIT_RADII = [45, 80, 115, 148];

export function GalaxyMap({ spheres, goals, selectedId, onSelect }: GalaxyMapProps) {
  const selectedIndex = spheres.findIndex((sphere) => sphere.id === selectedId);
  const selectedSphere = selectedIndex >= 0 ? spheres[selectedIndex] : null;
  const zoomScale = selectedSphere ? 1.75 : 1;
  const zoomAnchor = selectedSphere
    ? sphereMapPosition(selectedIndex, spheres.length)
    : MAP_CENTER;
  // Map the selected constellation towards the centre of the viewport while zooming.
  const targetFactor = 0.34;
  const tx = (zoomScale - targetFactor) * (MAP_CENTER.x - zoomAnchor.x);
  const ty = (zoomScale - targetFactor) * (MAP_CENTER.y - zoomAnchor.y);

  const goalsBySphere = new Map<string, Goal[]>();
  for (const goal of goals) {
    if (goal.status === 'archived') continue;
    const list = goalsBySphere.get(goal.sphereId);
    if (list) list.push(goal);
    else goalsBySphere.set(goal.sphereId, [goal]);
  }

  return (
    <div
      className={`galaxy-map${selectedSphere ? ' is-zoomed' : ''}`}
      data-testid="galaxy-map"
      role="group"
      aria-label="Карта галактики: сферы жизни"
    >
      <svg
        className="galaxy-svg"
        viewBox={`0 0 ${MAP_VIEWBOX.width} ${MAP_VIEWBOX.height}`}
        preserveAspectRatio="xMidYMid meet"
        focusable="false"
      >
        <defs>
          <radialGradient id="galaxy-nebula" cx="50%" cy="49%" r="62%">
            <stop offset="0%" stopColor="#7761cb" stopOpacity="0.34" />
            <stop offset="55%" stopColor="#3b2c7a" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#090e1e" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width={MAP_VIEWBOX.width} height={MAP_VIEWBOX.height} fill="#090e1e" />
        <rect width={MAP_VIEWBOX.width} height={MAP_VIEWBOX.height} fill="url(#galaxy-nebula)" />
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
          {ORBIT_RADII.map((radius) => (
            <circle
              key={radius}
              cx={MAP_CENTER.x}
              cy={MAP_CENTER.y}
              r={radius}
              fill="none"
              stroke="#8595bd"
              strokeOpacity="0.16"
              strokeWidth="1"
              strokeDasharray="2 7"
            />
          ))}
        </g>

        <g
          className="galaxy-zoom-layer"
          style={{
            transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${zoomScale})`,
          }}
        >
          <g className="galaxy-core" aria-hidden="true">
            <circle cx={MAP_CENTER.x} cy={MAP_CENTER.y} r="46" fill="#7761cb" opacity="0.12" />
            <circle
              cx={MAP_CENTER.x}
              cy={MAP_CENTER.y}
              r="32"
              fill="#131b32"
              stroke="#889bd0"
              strokeOpacity="0.85"
              strokeWidth="1"
            />
            <text
              x={MAP_CENTER.x}
              y={MAP_CENTER.y - 3}
              textAnchor="middle"
              fill="#e1e8ff"
              fontSize="11"
              fontWeight="600"
            >
              Моя жизнь
            </text>
            <text
              x={MAP_CENTER.x}
              y={MAP_CENTER.y + 12}
              textAnchor="middle"
              fill="#94a7cc"
              fontSize="9"
            >
              Стратегия
            </text>
          </g>

          {spheres.map((sphere, index) => {
            const point = sphereMapPosition(index, spheres.length);
            const pattern = patternFor(sphere.patternIndex);
            const sphereGoals = goalsBySphere.get(sphere.id) ?? [];
            const isSelected = sphere.id === selectedId;
            return (
              <g
                key={sphere.id}
                className={`sphere-node${isSelected ? ' is-selected' : ''}`}
                transform={`translate(${point.x.toFixed(2)} ${point.y.toFixed(2)})`}
                role="button"
                tabIndex={0}
                aria-label={`Сфера: ${sphere.name}`}
                onClick={() => onSelect(sphere.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelect(sphere.id);
                  }
                }}
              >
                <circle cx="0" cy="0" r="34" fill="transparent" />
                <circle
                  className="sphere-glow"
                  cx="0"
                  cy="0"
                  r="30"
                  fill={sphere.color}
                  opacity={isSelected ? 0.2 : 0.11}
                />
                <circle
                  className="sphere-ring"
                  cx="0"
                  cy="0"
                  r="26"
                  fill="none"
                  stroke={sphere.color}
                  strokeOpacity={isSelected ? 0.85 : 0.3}
                  strokeWidth={isSelected ? 1.6 : 1}
                  strokeDasharray={isSelected ? undefined : '2 5'}
                />
                <path
                  d={pattern.path}
                  fill="none"
                  stroke={sphere.color}
                  strokeOpacity="0.78"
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
                {sphereGoals.map((goal, goalIndex) => {
                  const offset = GOAL_STAR_OFFSETS[goalIndex % GOAL_STAR_OFFSETS.length];
                  return (
                    <g key={goal.id} transform={`translate(${offset[0]} ${offset[1]})`}>
                      <title>{`Цель: ${goal.title}`}</title>
                      <circle r="5" fill={sphere.color} opacity="0.22" />
                      <circle r="2.2" fill="#f4f7ff" stroke={sphere.color} strokeWidth="1.2" />
                    </g>
                  );
                })}
                <text
                  y="38"
                  textAnchor="middle"
                  fill={sphere.color}
                  fontSize="10"
                  fontWeight={isSelected ? 700 : 500}
                  className="sphere-label"
                >
                  {truncateLabel(sphere.name)}
                </text>
              </g>
            );
          })}

          {spheres.length === 0 && (
            <text
              x={MAP_CENTER.x}
              y="338"
              textAnchor="middle"
              fill="#aab8d5"
              fontSize="11"
            >
              Нет активных сфер
            </text>
          )}
        </g>
      </svg>
    </div>
  );
}
