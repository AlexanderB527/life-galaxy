export interface ConstellationStar {
  x: number;
  y: number;
  r: number;
}

export interface ConstellationPattern {
  /** Polyline inside the constellation contour only (no fake dependencies). */
  path: string;
  stars: ConstellationStar[];
}

/** Seven visually distinct constellations selected by sphere.patternIndex. */
export const CONSTELLATION_PATTERNS: ConstellationPattern[] = [
  {
    path: 'M-17 8 L-9 -13 L7 -6 L18 9 L-17 8 M7 -6 L11 -19',
    stars: [
      { x: -17, y: 8, r: 2.1 },
      { x: -9, y: -13, r: 2 },
      { x: 7, y: -6, r: 2.8 },
      { x: 18, y: 9, r: 2.1 },
      { x: 11, y: -19, r: 2 },
    ],
  },
  {
    path: 'M-18 -4 L-8 -15 L6 -12 L17 -2 L10 10 L-6 14 L-18 -4 M6 -12 L10 -1 L10 10',
    stars: [
      { x: -18, y: -4, r: 2 },
      { x: -8, y: -15, r: 2.4 },
      { x: 6, y: -12, r: 2 },
      { x: 17, y: -2, r: 2.2 },
      { x: 10, y: 10, r: 2.6 },
      { x: -6, y: 14, r: 2 },
      { x: 10, y: -1, r: 1.8 },
    ],
  },
  {
    path: 'M-16 -10 L-2 -16 L14 -11 L18 2 L6 13 L-10 11 L-16 -10 M-2 -16 L2 -2 L14 -11 M2 -2 L6 13',
    stars: [
      { x: -16, y: -10, r: 2 },
      { x: -2, y: -16, r: 2.5 },
      { x: 14, y: -11, r: 2 },
      { x: 18, y: 2, r: 2.2 },
      { x: 6, y: 13, r: 2.6 },
      { x: -10, y: 11, r: 2 },
      { x: 2, y: -2, r: 1.8 },
    ],
  },
  {
    path: 'M-18 6 L-12 -10 L2 -14 L15 -7 L12 9 L-2 14 L-18 6 M-12 -10 L-2 0 L12 9 M2 -14 L-2 0 L-2 14',
    stars: [
      { x: -18, y: 6, r: 2 },
      { x: -12, y: -10, r: 2.4 },
      { x: 2, y: -14, r: 2 },
      { x: 15, y: -7, r: 2.2 },
      { x: 12, y: 9, r: 2.5 },
      { x: -2, y: 14, r: 2 },
      { x: -2, y: 0, r: 2.8 },
    ],
  },
  {
    path: 'M-17 -2 L-6 -14 L8 -10 L17 2 L6 12 L-9 10 L-17 -2 M8 -10 L0 0 L6 12',
    stars: [
      { x: -17, y: -2, r: 2.2 },
      { x: -6, y: -14, r: 2.4 },
      { x: 8, y: -10, r: 2 },
      { x: 17, y: 2, r: 2.3 },
      { x: 6, y: 12, r: 2.6 },
      { x: -9, y: 10, r: 2 },
      { x: 0, y: 0, r: 2.4 },
    ],
  },
  {
    path: 'M-16 0 L0 -16 L16 0 L0 16 L-16 0 M0 -16 L0 16 M-16 0 L16 0 M-8 -8 L8 8',
    stars: [
      { x: -16, y: 0, r: 2.2 },
      { x: 0, y: -16, r: 2.6 },
      { x: 16, y: 0, r: 2.2 },
      { x: 0, y: 16, r: 2.6 },
      { x: -8, y: -8, r: 1.8 },
      { x: 8, y: 8, r: 1.8 },
    ],
  },
  {
    path: 'M-18 8 L-9 13 L-3 -2 L7 13 L18 4 L8 -14 L-5 -11 L-3 -2',
    stars: [
      { x: -18, y: 8, r: 2 },
      { x: -9, y: 13, r: 1.8 },
      { x: -3, y: -2, r: 2.6 },
      { x: 7, y: 13, r: 2 },
      { x: 18, y: 4, r: 2.2 },
      { x: 8, y: -14, r: 2.4 },
      { x: -5, y: -11, r: 2 },
    ],
  },
];

export const GOAL_STAR_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-24, -16],
  [24, -14],
  [25, 18],
  [-23, 20],
  [0, -25],
  [0, 24],
  [27, 1],
  [-27, 0],
];

export function patternFor(patternIndex: number): ConstellationPattern {
  const normalized = ((Math.trunc(patternIndex) % CONSTELLATION_PATTERNS.length) + CONSTELLATION_PATTERNS.length) % CONSTELLATION_PATTERNS.length;
  return CONSTELLATION_PATTERNS[normalized];
}

export const MAP_VIEWBOX = { width: 360, height: 365 };
export const MAP_CENTER = { x: 180, y: 180 };
const ORBIT_RADIUS = 120;

export function sphereMapPosition(index: number, total: number): { x: number; y: number } {
  const safeTotal = Math.max(total, 1);
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / safeTotal;
  return {
    x: MAP_CENTER.x + ORBIT_RADIUS * Math.cos(angle),
    y: MAP_CENTER.y + ORBIT_RADIUS * Math.sin(angle),
  };
}

export function truncateLabel(value: string, limit = 15): string {
  const trimmed = value.trim();
  if (trimmed.length <= limit) return trimmed;
  return `${trimmed.slice(0, limit - 1)}…`;
}
