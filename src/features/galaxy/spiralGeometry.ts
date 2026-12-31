import { SPHERE_COLORS, type Goal, type Horizon, type Sphere } from '../../domain';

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

/**
 * Patterns 0–6 are restored unchanged from git history 0f321d6
 * (path/stars identical); pattern 7 is an added eighth design in the same style.
 */
export const CONSTELLATION_PATTERNS: ConstellationPattern[] = [
  {
    path: 'M-17 8 L-9 -13 L7 -6 L18 9 L-17 8 M7 -6 L11 -19',
    stars: [
      { x: -17, y: 8, r: 2 },
      { x: -9, y: -13, r: 2 },
      { x: 7, y: -6, r: 3 },
      { x: 18, y: 9, r: 2 },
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

export const RESTORED_CONSTELLATION_PATTERNS = CONSTELLATION_PATTERNS;

export const CONSTELLATION_PATTERNS_EXTENDED: ConstellationPattern[] = [
  ...CONSTELLATION_PATTERNS,
  {
    path: 'M-18 10 L-10 -12 L4 -16 L17 -4 L8 12 L-6 15 L-18 10 M4 -16 L2 0 L8 12',
    stars: [
      { x: -18, y: 10, r: 2.2 },
      { x: -10, y: -12, r: 2.4 },
      { x: 4, y: -16, r: 2.2 },
      { x: 17, y: -4, r: 2.6 },
      { x: 8, y: 12, r: 2.2 },
      { x: -6, y: 15, r: 2 },
      { x: 2, y: 0, r: 1.8 },
    ],
  },
];

export function patternFor(patternIndex: number): ConstellationPattern {
  const total = CONSTELLATION_PATTERNS_EXTENDED.length;
  const normalized = ((Math.trunc(patternIndex) % total) + total) % total;
  return CONSTELLATION_PATTERNS_EXTENDED[normalized];
}

const NEXT_HORIZON: Record<Horizon, Horizon | null> = {
  global: 'year',
  year: 'quarter',
  quarter: 'month',
  month: 'week',
  week: 'day',
  day: null,
};

export function nextHorizonAfter(horizon: Horizon): Horizon | null {
  return NEXT_HORIZON[horizon];
}

export const SPIRAL_VIEWBOX = { width: 720, height: 660 };
export const SPIRAL_CENTER = { x: 360, y: 330 };
export const CONSTELLATION_BASE_SCALE = 1.15;

const PALETTE_ORDER = new Map<string, number>(
  SPHERE_COLORS.map((color, index) => [color.toLowerCase(), index]),
);

/** Stable clockwise order: preset palette index first, then creation time. */
export function sortSpheresForGalaxy(spheres: Sphere[]): Sphere[] {
  return [...spheres].sort((a, b) => {
    const colorA = PALETTE_ORDER.get(a.color.toLowerCase()) ?? SPHERE_COLORS.length;
    const colorB = PALETTE_ORDER.get(b.color.toLowerCase()) ?? SPHERE_COLORS.length;
    if (colorA !== colorB) return colorA - colorB;
    const byCreated = a.createdAt.localeCompare(b.createdAt);
    if (byCreated !== 0) return byCreated;
    const byName = a.name.localeCompare(b.name, 'ru');
    if (byName !== 0) return byName;
    return a.id.localeCompare(b.id);
  });
}

/** Every active sphere gets its own arm ending exactly at its constellation node. */
export const SPIRAL_NODE_RADIUS = 215;
export const SPIRAL_ARM_START_RADIUS = 34;
export const SPIRAL_ARM_SWEEP_DEG = 108;
const ARM_SEGMENTS = 28;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface SpiralNodePlacement {
  index: number;
  angleDeg: number;
  x: number;
  y: number;
  xStr: string;
  yStr: string;
}

/** Node centers are spread evenly around the circle; starts at the top (-90°). */
export function spiralNodePlacement(index: number, total: number): SpiralNodePlacement {
  const safeTotal = Math.max(total, 1);
  const angleDeg = -90 + (360 / safeTotal) * index;
  const rad = (angleDeg * Math.PI) / 180;
  const x = round2(SPIRAL_CENTER.x + SPIRAL_NODE_RADIUS * Math.cos(rad));
  const y = round2(SPIRAL_CENTER.y + SPIRAL_NODE_RADIUS * Math.sin(rad));
  return {
    index,
    angleDeg,
    x,
    y,
    xStr: x.toFixed(2),
    yStr: y.toFixed(2),
  };
}

/**
 * Spiral arm for one sphere: starts at the glowing core, curls clockwise and
 * ends exactly at the constellation node center (same rounded coordinates).
 */
export function spiralArmPath(index: number, total: number): string {
  const node = spiralNodePlacement(index, total);
  const points: string[] = [];
  for (let step = 0; step <= ARM_SEGMENTS; step += 1) {
    if (step === ARM_SEGMENTS) {
      points.push(`L ${node.xStr} ${node.yStr}`);
      break;
    }
    const t = step / ARM_SEGMENTS;
    const radius = SPIRAL_ARM_START_RADIUS + (SPIRAL_NODE_RADIUS - SPIRAL_ARM_START_RADIUS) * t;
    const angleDeg = node.angleDeg - SPIRAL_ARM_SWEEP_DEG * (1 - t);
    const rad = (angleDeg * Math.PI) / 180;
    const x = round2(SPIRAL_CENTER.x + radius * Math.cos(rad));
    const y = round2(SPIRAL_CENTER.y + radius * Math.sin(rad));
    points.push(`${step === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return points.join(' ');
}

export function spiralArmPoint(angleDeg: number, offset: number, lateral = 0) {
  const radius = SPIRAL_ARM_START_RADIUS + (SPIRAL_NODE_RADIUS - SPIRAL_ARM_START_RADIUS) * offset + lateral;
  const radians = (angleDeg - SPIRAL_ARM_SWEEP_DEG * (1 - offset)) * Math.PI / 180;
  return { x: SPIRAL_CENTER.x + radius * Math.cos(radians), y: SPIRAL_CENTER.y + radius * Math.sin(radians) };
}

export interface SystemNode {
  goal: Goal;
  depth: number;
  x: number;
  y: number;
  labelX: number;
  labelY: number;
  labelAnchor: 'start' | 'middle' | 'end';
  labelText: string;
}

export interface SystemEdge {
  /** null means the root star of the sphere. */
  parentId: string | null;
  childId: string;
}

export interface SystemBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ConstellationSystem {
  nodes: SystemNode[];
  edges: SystemEdge[];
  bounds: SystemBounds;
}

export const ROOT_LABEL_Y = -29;
export const EMPTY_HINT = 'Поставить цель';
export const EMPTY_HINT_Y = 72;

export function truncateGoalLabel(title: string, limit = 20): string {
  const trimmed = title.trim() || 'Без названия';
  if (trimmed.length <= limit) return trimmed;
  return `${trimmed.slice(0, limit - 1)}…`;
}

function sortGoals(a: Goal, b: Goal): number {
  return (
    a.createdAt.localeCompare(b.createdAt) ||
    a.title.localeCompare(b.title, 'ru') ||
    a.id.localeCompare(b.id)
  );
}

export function buildConstellationSystem(goals: Goal[], sphereName: string): ConstellationSystem {
  const ids = new Set(goals.map((goal) => goal.id));
  const childrenByParent = new Map<string, Goal[]>();
  const roots: Goal[] = [];
  for (const goal of goals) {
    const parentKey =
      goal.parentId !== null && goal.parentId !== goal.id && ids.has(goal.parentId)
        ? goal.parentId
        : null;
    if (parentKey === null) roots.push(goal);
    else {
      const bucket = childrenByParent.get(parentKey);
      if (bucket) bucket.push(goal);
      else childrenByParent.set(parentKey, [goal]);
    }
  }
  roots.sort(sortGoals);
  for (const bucket of childrenByParent.values()) bucket.sort(sortGoals);

  const byDepth = new Map<number, Goal[]>();
  const edges: SystemEdge[] = [];
  const visited = new Set<string>();
  let frontier: { goal: Goal; depth: number }[] = roots.map((goal) => ({ goal, depth: 1 }));
  while (frontier.length > 0) {
    const next: { goal: Goal; depth: number }[] = [];
    for (const item of frontier) {
      if (visited.has(item.goal.id)) continue;
      visited.add(item.goal.id);
      const bucket = byDepth.get(item.depth);
      if (bucket) bucket.push(item.goal);
      else byDepth.set(item.depth, [item.goal]);
      edges.push({
        parentId: item.depth === 1 ? null : item.goal.parentId,
        childId: item.goal.id,
      });
      for (const child of childrenByParent.get(item.goal.id) ?? []) {
        if (!visited.has(child.id)) next.push({ goal: child, depth: item.depth + 1 });
      }
    }
    frontier = next;
  }
  // Defensive: goals in a malformed cycle are still reachable as top-level stars.
  for (const goal of goals) {
    if (visited.has(goal.id)) continue;
    visited.add(goal.id);
    const bucket = byDepth.get(1);
    if (bucket) bucket.push(goal);
    else byDepth.set(1, [goal]);
    edges.push({ parentId: null, childId: goal.id });
  }

  const depths = [...byDepth.keys()].sort((a, b) => a - b);
  const positions = new Map<string, { x: number; y: number }>();
  for (const depth of depths) {
    const list = byDepth.get(depth) ?? [];
    const count = list.length;
    const radius = 82 + (depth - 1) * 64;
    list.forEach((goal, index) => {
      const angleDeg = -90 + (depth - 1) * 22 + (360 / count) * index;
      const rad = (angleDeg * Math.PI) / 180;
      positions.set(goal.id, { x: radius * Math.cos(rad), y: radius * Math.sin(rad) });
    });
  }

  const nodes: SystemNode[] = [];
  for (const depth of depths) {
    for (const goal of byDepth.get(depth) ?? []) {
      const pos = positions.get(goal.id) ?? { x: 0, y: 0 };
      const length = Math.hypot(pos.x, pos.y) || 1;
      const ux = pos.x / length;
      const uy = pos.y / length;
      const labelText = truncateGoalLabel(goal.title);
      let labelAnchor: 'start' | 'middle' | 'end' = 'middle';
      if (ux > 0.3) labelAnchor = 'start';
      else if (ux < -0.3) labelAnchor = 'end';
      const labelX = pos.x + ux * 17;
      let labelY = pos.y + uy * 17;
      if (labelAnchor === 'middle') labelY += uy >= 0 ? 10 : -4;
      else labelY += 3;
      nodes.push({
        goal,
        depth,
        x: pos.x,
        y: pos.y,
        labelX,
        labelY,
        labelAnchor,
        labelText,
      });
    }
  }

  let minX = -20;
  let maxX = 20;
  let minY = -34;
  let maxY = 48;
  const rootNameHalf = Math.min(90, sphereName.trim().length * 2.9 + 6);
  minX = Math.min(minX, -rootNameHalf);
  maxX = Math.max(maxX, rootNameHalf);
  if (goals.length === 0) {
    minX = Math.min(minX, -40);
    maxX = Math.max(maxX, 40);
    maxY = Math.max(maxY, EMPTY_HINT_Y + 8);
  }
  for (const node of nodes) {
    minX = Math.min(minX, node.x - 12);
    maxX = Math.max(maxX, node.x + 12);
    minY = Math.min(minY, node.y - 12);
    maxY = Math.max(maxY, node.y + 12);
    const width = Math.max(22, node.labelText.length * 4.7);
    let labelMinX = node.labelX;
    let labelMaxX = node.labelX;
    if (node.labelAnchor === 'start') labelMaxX = node.labelX + width;
    else if (node.labelAnchor === 'end') labelMinX = node.labelX - width;
    else {
      labelMinX = node.labelX - width / 2;
      labelMaxX = node.labelX + width / 2;
    }
    minX = Math.min(minX, labelMinX);
    maxX = Math.max(maxX, labelMaxX);
    minY = Math.min(minY, node.labelY - 9);
    maxY = Math.max(maxY, node.labelY + 3);
  }
  const pad = 16;
  return {
    nodes,
    edges,
    bounds: { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad },
  };
}

export interface MapGoalNode {
  goal: Goal;
  depth: number;
  x: number;
  y: number;
}

export interface MapGoalLayout {
  nodes: MapGoalNode[];
  edges: SystemEdge[];
}

const MAP_GOAL_RADII = [0, 30, 48, 64, 78];

/** Compact hierarchy cluster shown around a sphere node on the main spiral map. */
export function buildMapGoalLayout(goals: Goal[]): MapGoalLayout {
  const ids = new Set(goals.map((goal) => goal.id));
  const childrenByParent = new Map<string, Goal[]>();
  const roots: Goal[] = [];
  for (const goal of goals) {
    const parentKey =
      goal.parentId !== null && goal.parentId !== goal.id && ids.has(goal.parentId)
        ? goal.parentId
        : null;
    if (parentKey === null) roots.push(goal);
    else {
      const bucket = childrenByParent.get(parentKey);
      if (bucket) bucket.push(goal);
      else childrenByParent.set(parentKey, [goal]);
    }
  }
  roots.sort(sortGoals);
  for (const bucket of childrenByParent.values()) bucket.sort(sortGoals);

  const byDepth = new Map<number, Goal[]>();
  const edges: SystemEdge[] = [];
  const visited = new Set<string>();
  let frontier: { goal: Goal; depth: number }[] = roots.map((goal) => ({ goal, depth: 1 }));
  while (frontier.length > 0) {
    const next: { goal: Goal; depth: number }[] = [];
    for (const item of frontier) {
      if (visited.has(item.goal.id)) continue;
      visited.add(item.goal.id);
      const bucket = byDepth.get(item.depth);
      if (bucket) bucket.push(item.goal);
      else byDepth.set(item.depth, [item.goal]);
      edges.push({
        parentId: item.depth === 1 ? null : item.goal.parentId,
        childId: item.goal.id,
      });
      for (const child of childrenByParent.get(item.goal.id) ?? []) {
        if (!visited.has(child.id)) next.push({ goal: child, depth: item.depth + 1 });
      }
    }
    frontier = next;
  }
  for (const goal of goals) {
    if (visited.has(goal.id)) continue;
    visited.add(goal.id);
    const bucket = byDepth.get(1);
    if (bucket) bucket.push(goal);
    else byDepth.set(1, [goal]);
    edges.push({ parentId: null, childId: goal.id });
  }

  const nodes: MapGoalNode[] = [];
  for (const depth of [...byDepth.keys()].sort((a, b) => a - b)) {
    const list = byDepth.get(depth) ?? [];
    const count = list.length;
    const radius = MAP_GOAL_RADII[Math.min(depth, MAP_GOAL_RADII.length - 1)];
    list.forEach((goal, index) => {
      const angleDeg = -90 + (depth - 1) * 38 + (360 / count) * index;
      const rad = (angleDeg * Math.PI) / 180;
      nodes.push({
        goal,
        depth,
        x: round2(radius * Math.cos(rad)),
        y: round2(radius * Math.sin(rad)),
      });
    });
  }
  return { nodes, edges };
}

export interface SystemZoom {
  scale: number;
  tx: number;
  ty: number;
}

const ZOOM_MIN_SCALE = 0.35;
const ZOOM_MAX_SCALE = 2.4;

/** Fits the root star, all goal stars and their labels of the selected system into the viewBox. */
export function computeSystemZoom(
  bounds: SystemBounds,
  originX: number,
  originY: number,
  view: { width: number; height: number } = SPIRAL_VIEWBOX,
  insetBottom = 0,
): SystemZoom {
  const worldMinX = originX + bounds.minX;
  const worldMaxX = originX + bounds.maxX;
  const worldMinY = originY + bounds.minY;
  const worldMaxY = originY + bounds.maxY;
  const width = Math.max(1, worldMaxX - worldMinX);
  const height = Math.max(1, worldMaxY - worldMinY);
  const usableHeight = Math.max(120, view.height - Math.max(0, insetBottom));
  const scale = Math.max(
    ZOOM_MIN_SCALE,
    Math.min(ZOOM_MAX_SCALE, view.width / width, usableHeight / height),
  );
  const centerX = (worldMinX + worldMaxX) / 2;
  const centerY = (worldMinY + worldMaxY) / 2;
  return {
    scale,
    tx: view.width / 2 - scale * centerX,
    ty: usableHeight / 2 - scale * centerY,
  };
}
