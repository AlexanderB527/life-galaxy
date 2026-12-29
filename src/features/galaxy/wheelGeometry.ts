import { SPHERE_COLORS, type Sphere } from '../../domain';

export const WHEEL_SIZE = 400;
export const WHEEL_CENTER = 200;
export const WHEEL_OUTER_RADIUS = 178;
export const WHEEL_INNER_RADIUS = 64;
const DARK_TEXT = '#0a1020';
const LIGHT_TEXT = '#ffffff';

export interface WheelSector {
  sphere: Sphere;
  index: number;
  startAngle: number;
  endAngle: number;
  midAngle: number;
  midSin: number;
  side: 'left' | 'right';
  path: string;
  labelX: number;
  labelY: number;
  labelLines: string[];
  labelFontSize: number;
  textColor: string;
}

function polar(radius: number, angleDeg: number): { x: number; y: number } {
  const angle = (angleDeg * Math.PI) / 180;
  return {
    x: WHEEL_CENTER + radius * Math.cos(angle),
    y: WHEEL_CENTER + radius * Math.sin(angle),
  };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function describeSector(startAngle: number, endAngle: number): string {
  const outer = WHEEL_OUTER_RADIUS;
  const inner = WHEEL_INNER_RADIUS;
  if (endAngle - startAngle >= 359.999) {
    const topOuter = polar(outer, -90);
    const bottomOuter = polar(outer, 90);
    const bottomInner = polar(inner, 90);
    const topInner = polar(inner, -90);
    return [
      `M ${round(topOuter.x)} ${round(topOuter.y)}`,
      `A ${outer} ${outer} 0 1 1 ${round(bottomOuter.x)} ${round(bottomOuter.y)}`,
      `A ${outer} ${outer} 0 1 1 ${round(topOuter.x)} ${round(topOuter.y)}`,
      `L ${round(topInner.x)} ${round(topInner.y)}`,
      `A ${inner} ${inner} 0 1 0 ${round(bottomInner.x)} ${round(bottomInner.y)}`,
      `A ${inner} ${inner} 0 1 0 ${round(topInner.x)} ${round(topInner.y)}`,
      'Z',
    ].join(' ');
  }
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  const outerStart = polar(outer, startAngle);
  const outerEnd = polar(outer, endAngle);
  const innerEnd = polar(inner, endAngle);
  const innerStart = polar(inner, startAngle);
  return [
    `M ${round(outerStart.x)} ${round(outerStart.y)}`,
    `A ${outer} ${outer} 0 ${largeArc} 1 ${round(outerEnd.x)} ${round(outerEnd.y)}`,
    `L ${round(innerEnd.x)} ${round(innerEnd.y)}`,
    `A ${inner} ${inner} 0 ${largeArc} 0 ${round(innerStart.x)} ${round(innerStart.y)}`,
    'Z',
  ].join(' ');
}

function parseHex(hex: string): [number, number, number] | null {
  const value = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(value)) {
    return [
      parseInt(value[0] + value[0], 16),
      parseInt(value[1] + value[1], 16),
      parseInt(value[2] + value[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(value)) {
    return [
      parseInt(value.slice(0, 2), 16),
      parseInt(value.slice(2, 4), 16),
      parseInt(value.slice(4, 6), 16),
    ];
  }
  return null;
}

function channelToLinear(channel: number): number {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map(channelToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Picks dark or white text for the sector fill, whichever has the higher contrast. */
export function contrastTextColor(hex: string): string {
  const luminance = relativeLuminance(hex);
  if (luminance === null) return LIGHT_TEXT;
  const darkLuminance = relativeLuminance(DARK_TEXT) ?? 0;
  const darkContrast = (luminance + 0.05) / (darkLuminance + 0.05);
  const lightContrast = (1 + 0.05) / (luminance + 0.05);
  return darkContrast >= lightContrast ? DARK_TEXT : LIGHT_TEXT;
}

export function splitSectorLabel(name: string, maxChars = 11): string[] {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['—'];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (current === '') {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current !== '') lines.push(current);
  if (lines.length <= 3) return lines;
  const kept = lines.slice(0, 3);
  const rest = lines.slice(3).join(' ');
  kept[2] = `${kept[2]} ${rest}`;
  return [kept[0], kept[1], `${kept[2].slice(0, maxChars - 1)}…`];
}

export function labelFontSize(lines: string[]): number {
  const longest = Math.max(1, ...lines.map((line) => line.length));
  return Math.max(9, Math.min(13.5, 150 / longest));
}

export function buildWheelSectors(spheres: Sphere[]): WheelSector[] {
  const total = spheres.length;
  if (total === 0) return [];
  const step = 360 / total;
  const labelRadius = (WHEEL_OUTER_RADIUS + WHEEL_INNER_RADIUS) / 2 + 6;
  return spheres.map((sphere, index) => {
    const startAngle = -90 + index * step;
    const endAngle = startAngle + step;
    const midAngle = startAngle + step / 2;
    const labelPoint = polar(labelRadius, midAngle);
    const labelLines = splitSectorLabel(sphere.name);
    const midRad = (midAngle * Math.PI) / 180;
    return {
      sphere,
      index,
      startAngle,
      endAngle,
      midAngle,
      midSin: Math.sin(midRad),
      side: Math.cos(midRad) >= 0 ? 'right' : 'left',
      path: describeSector(startAngle, endAngle),
      labelX: round(labelPoint.x),
      labelY: round(labelPoint.y),
      labelLines,
      labelFontSize: labelFontSize(labelLines),
      textColor: contrastTextColor(sphere.color),
    };
  });
}

const PALETTE_ORDER = new Map<string, number>(
  SPHERE_COLORS.map((color, index) => [color.toLowerCase(), index]),
);

/**
 * Stable clockwise order: preset palette index first (fresh profiles follow
 * DEFAULT_SPHERE_PRESETS order regardless of IndexedDB key order), then creation time.
 */
export function sortSpheresForWheel(spheres: Sphere[]): Sphere[] {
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

export function splitCalloutColumns(sectors: WheelSector[]): {
  left: WheelSector[];
  right: WheelSector[];
} {
  const byTop = (a: WheelSector, b: WheelSector) => a.midSin - b.midSin;
  return {
    left: sectors.filter((sector) => sector.side === 'left').sort(byTop),
    right: sectors.filter((sector) => sector.side === 'right').sort(byTop),
  };
}
