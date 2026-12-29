import type { Measurement } from '../../domain';

interface MeasurementChartProps {
  history: Measurement[];
  unit: string;
  color: string;
}

const WIDTH = 320;
const HEIGHT = 140;
const PAD = { left: 36, right: 12, top: 14, bottom: 24 };

export function MeasurementChart({ history, unit, color }: MeasurementChartProps) {
  if (history.length === 0) return null;
  const values = history.map((item) => item.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    const delta = Math.abs(min) > 0 ? Math.abs(min) * 0.1 : 1;
    min -= delta;
    max += delta;
  }
  const plotWidth = WIDTH - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const xFor = (index: number) =>
    history.length === 1
      ? PAD.left + plotWidth / 2
      : PAD.left + (index / (history.length - 1)) * plotWidth;
  const yFor = (value: number) => PAD.top + (1 - (value - min) / (max - min)) * plotHeight;
  const points = history
    .map((item, index) => `${xFor(index).toFixed(1)},${yFor(item.value).toFixed(1)}`)
    .join(' ');
  const unitSuffix = unit.trim() ? ` ${unit.trim()}` : '';
  const lastIndex = history.length - 1;

  return (
    <svg
      className="meas-chart"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label="График измерений цели"
      preserveAspectRatio="xMidYMid meet"
    >
      <line
        x1={PAD.left}
        y1={PAD.top + plotHeight}
        x2={WIDTH - PAD.right}
        y2={PAD.top + plotHeight}
        stroke="#293953"
        strokeWidth="1"
      />
      <line
        x1={PAD.left}
        y1={PAD.top}
        x2={PAD.left}
        y2={PAD.top + plotHeight}
        stroke="#293953"
        strokeWidth="1"
      />
      <text x={PAD.left - 6} y={PAD.top + 4} textAnchor="end" fontSize="9" fill="#aab8d5">
        {Math.max(...values)}
      </text>
      <text
        x={PAD.left - 6}
        y={PAD.top + plotHeight}
        textAnchor="end"
        fontSize="9"
        fill="#aab8d5"
      >
        {Math.min(...values)}
      </text>
      {history.length > 1 && (
        <polyline
          points={points}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {history.map((item, index) => (
        <g key={item.id}>
          <circle cx={xFor(index)} cy={yFor(item.value)} r="6" fill={color} opacity="0.18" />
          <circle cx={xFor(index)} cy={yFor(item.value)} r="2.8" fill={color}>
            <title>{`${item.measuredOn}: ${item.value}${unitSuffix}`}</title>
          </circle>
        </g>
      ))}
      <text x={PAD.left} y={HEIGHT - 7} fontSize="9" fill="#aab8d5" textAnchor="start">
        {history[0].measuredOn}
      </text>
      {history.length > 1 && (
        <text
          x={xFor(lastIndex)}
          y={HEIGHT - 7}
          fontSize="9"
          fill="#aab8d5"
          textAnchor="end"
        >
          {history[lastIndex].measuredOn}
        </text>
      )}
    </svg>
  );
}
