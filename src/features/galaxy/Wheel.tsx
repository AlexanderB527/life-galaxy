import type { CSSProperties } from 'react';
import type { Sphere } from '../../domain';
import {
  WHEEL_CENTER,
  WHEEL_INNER_RADIUS,
  WHEEL_OUTER_RADIUS,
  WHEEL_SIZE,
  buildWheelSectors,
  splitCalloutColumns,
  type WheelSector,
} from './wheelGeometry';

interface WheelProps {
  spheres: Sphere[];
  selectedId: string | null;
  onSelect: (sphereId: string) => void;
}

function Callout({
  sector,
  selected,
  onSelect,
}: {
  sector: WheelSector;
  selected: boolean;
  onSelect: (sphereId: string) => void;
}) {
  const { sphere } = sector;
  const description = sphere.description.trim();
  return (
    <button
      type="button"
      className={`wheel-callout${selected ? ' is-selected' : ''}`}
      data-testid="sphere-callout"
      data-sphere-id={sphere.id}
      aria-label={`Описание сферы: ${sphere.name}`}
      aria-pressed={selected}
      style={{ '--wheel-callout-color': sphere.color } as CSSProperties}
      onClick={() => onSelect(sphere.id)}
    >
      <span className="wheel-callout-inner" data-testid="wheel-callout">
        <span className="wheel-callout-name">{sphere.name}</span>
        <span className="wheel-callout-desc">{description || 'Описание не задано'}</span>
      </span>
    </button>
  );
}

export function Wheel({ spheres, selectedId, onSelect }: WheelProps) {
  const sectors = buildWheelSectors(spheres);
  const columns = splitCalloutColumns(sectors);

  return (
    <div className="wheel-layout">
      <div className="wheel-callouts wheel-callouts--left" aria-label="Описания сфер слева">
        {columns.left.map((sector) => (
          <Callout
            key={sector.sphere.id}
            sector={sector}
            selected={sector.sphere.id === selectedId}
            onSelect={onSelect}
          />
        ))}
      </div>

      <div className="wheel-map-wrap">
        <div
          className="galaxy-map wheel-map"
          data-testid="galaxy-map"
          role="group"
          aria-label="Колесо сфер жизни"
        >
          <svg
            className="wheel-svg"
            data-testid="life-wheel"
            viewBox={`0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}`}
            preserveAspectRatio="xMidYMid meet"
            focusable="false"
          >
            <defs>
              <radialGradient id="wheel-core-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#7761cb" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#090e1e" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width={WHEEL_SIZE} height={WHEEL_SIZE} fill="#090e1e" />
            <circle cx={WHEEL_CENTER} cy={WHEEL_CENTER} r="196" fill="url(#wheel-core-glow)" />
            <circle
              cx={WHEEL_CENTER}
              cy={WHEEL_CENTER}
              r={WHEEL_OUTER_RADIUS + 8}
              fill="none"
              stroke="#8595bd"
              strokeOpacity="0.16"
              strokeWidth="1"
              strokeDasharray="2 7"
            />

            {sectors.map((sector) => {
              const { sphere, labelLines, labelFontSize } = sector;
              const selected = sphere.id === selectedId;
              const lineHeight = labelFontSize * 1.15;
              const firstOffset = -((labelLines.length - 1) * lineHeight) / 2;
              const description = sphere.description.trim();
              return (
                <g
                  key={sphere.id}
                  className={`wheel-segment${selected ? ' is-selected' : ''}`}
                  data-testid="wheel-segment"
                  data-sphere-id={sphere.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Сфера: ${sphere.name}`}
                  aria-pressed={selected}
                  onClick={() => onSelect(sphere.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelect(sphere.id);
                    }
                  }}
                >
                  <title>
                    {description ? `${sphere.name} — ${description}` : sphere.name}
                  </title>
                  <path d={sector.path} fill={sphere.color} className="wheel-segment-shape" />
                  <text
                    className="wheel-segment-label"
                    textAnchor="middle"
                    fill={sector.textColor}
                    fontSize={labelFontSize}
                  >
                    {labelLines.map((line, lineIndex) => (
                      <tspan
                        key={lineIndex}
                        x={sector.labelX}
                        y={
                          sector.labelY +
                          firstOffset +
                          lineIndex * lineHeight +
                          labelFontSize * 0.35
                        }
                      >
                        {line}
                        {lineIndex < labelLines.length - 1 ? ' ' : ''}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            })}

            <g className="wheel-core" aria-hidden="true">
              <circle
                cx={WHEEL_CENTER}
                cy={WHEEL_CENTER}
                r={WHEEL_INNER_RADIUS - 4}
                fill="#10182b"
                stroke="#30415d"
                strokeWidth="1.5"
              />
              <text
                x={WHEEL_CENTER}
                y={WHEEL_CENTER - 3}
                textAnchor="middle"
                fill="#e5ebff"
                fontSize="14"
                fontWeight="650"
              >
                Сферы
              </text>
              <text
                x={WHEEL_CENTER}
                y={WHEEL_CENTER + 14}
                textAnchor="middle"
                fill="#aab8d5"
                fontSize="12"
              >
                жизни
              </text>
            </g>

            {spheres.length === 0 && (
              <text
                x={WHEEL_CENTER}
                y={WHEEL_CENTER + 34}
                textAnchor="middle"
                fill="#aab8d5"
                fontSize="12"
              >
                Нет активных сфер
              </text>
            )}
          </svg>
        </div>
      </div>

      <div className="wheel-callouts wheel-callouts--right" aria-label="Описания сфер справа">
        {columns.right.map((sector) => (
          <Callout
            key={sector.sphere.id}
            sector={sector}
            selected={sector.sphere.id === selectedId}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  );
}
