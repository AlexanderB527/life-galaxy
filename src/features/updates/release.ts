export const RELEASES_API_URL = 'https://api.github.com/repos/AlexanderB527/life-galaxy/releases/latest';
export const RELEASES_PAGE_URL = 'https://github.com/AlexanderB527/life-galaxy/releases/latest';

export interface Semver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

export interface ReleaseAsset {
  name: string;
  downloadUrl: string;
  size: number | null;
}

export interface ReleaseInfo {
  tag: string;
  version: string;
  apk: ReleaseAsset | null;
  htmlUrl: string | null;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function parseSemver(input: unknown): Semver | null {
  if (typeof input !== 'string') return null;
  const match = SEMVER_RE.exec(input.trim());
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (![major, minor, patch].every(Number.isSafeInteger)) return null;
  return { major, minor, patch, prerelease: match[4] ? match[4].split('.') : [] };
}

function comparePrerelease(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1; // release > prerelease
  if (b.length === 0) return -1;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const leftNum = /^\d+$/.test(left) ? Number(left) : null;
    const rightNum = /^\d+$/.test(right) ? Number(right) : null;
    if (leftNum !== null && rightNum !== null) {
      if (leftNum !== rightNum) return leftNum < rightNum ? -1 : 1;
    } else if (leftNum !== null) {
      return -1; // numeric identifiers have lower precedence
    } else if (rightNum !== null) {
      return 1;
    } else if (left !== right) {
      return left < right ? -1 : 1;
    }
  }
  return 0;
}

/** Returns -1 if a < b, 0 if equal, 1 if a > b. Throws on invalid semver. */
export function compareSemver(a: string, b: string): number {
  const left = parseSemver(a);
  const right = parseSemver(b);
  if (!left || !right) {
    throw new Error(`Некорректная версия: ${!left ? a : b}`);
  }
  if (left.major !== right.major) return left.major < right.major ? -1 : 1;
  if (left.minor !== right.minor) return left.minor < right.minor ? -1 : 1;
  if (left.patch !== right.patch) return left.patch < right.patch ? -1 : 1;
  return comparePrerelease(left.prerelease, right.prerelease);
}

export function isNewerVersion(latest: string, current: string): boolean {
  if (!parseSemver(latest) || !parseSemver(current)) return false;
  return compareSemver(latest, current) > 0;
}

function isAllowedDownloadUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return host === 'github.com' || host.endsWith('.githubusercontent.com');
  } catch {
    return false;
  }
}

/** Selects the APK asset from a release: prefers `life-galaxy-*.apk`, otherwise the first `.apk`. */
export function selectApkAsset(rawAssets: unknown): ReleaseAsset | null {
  if (!Array.isArray(rawAssets)) return null;
  const apks: ReleaseAsset[] = [];
  for (const item of rawAssets) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const name = record.name;
    const downloadUrl = record.browser_download_url;
    if (typeof name !== 'string' || !name.toLowerCase().endsWith('.apk')) continue;
    if (!isAllowedDownloadUrl(downloadUrl)) continue;
    const size = typeof record.size === 'number' && Number.isFinite(record.size) ? record.size : null;
    apks.push({ name, downloadUrl, size });
  }
  if (apks.length === 0) return null;
  const preferred = apks.find((asset) => /^life-galaxy-.*\.apk$/i.test(asset.name));
  return preferred ?? apks[0];
}

/** Parses a GitHub `releases/latest` JSON payload into a validated release description. */
export function parseLatestRelease(raw: unknown): ParseResult<ReleaseInfo> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Некорректный ответ GitHub: ожидался объект релиза.' };
  }
  const record = raw as Record<string, unknown>;
  const tag = record.tag_name;
  if (typeof tag !== 'string' || !parseSemver(tag)) {
    return { ok: false, error: 'В ответе GitHub нет корректного тега версии релиза.' };
  }
  if (!Array.isArray(record.assets)) {
    return { ok: false, error: 'Некорректный ответ GitHub: отсутствует список файлов релиза.' };
  }
  const htmlUrl = typeof record.html_url === 'string' && /^https:\/\//.test(record.html_url) ? record.html_url : null;
  return {
    ok: true,
    value: {
      tag,
      version: tag.replace(/^v/i, ''),
      apk: selectApkAsset(record.assets),
      htmlUrl,
    },
  };
}
