import {
  isNewerVersion,
  parseLatestRelease,
  parseSemver,
  RELEASES_API_URL,
  type ReleaseAsset,
  type ReleaseInfo,
} from './release';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type UpdateCheckResult =
  | {
      status: 'update_available';
      currentVersion: string;
      latestVersion: string;
      release: ReleaseInfo;
      apk: ReleaseAsset;
    }
  | { status: 'up_to_date'; currentVersion: string; latestVersion: string }
  | { status: 'no_apk'; currentVersion: string; latestVersion: string; release: ReleaseInfo }
  | { status: 'error'; message: string };

export const UPDATE_CHECK_TIMEOUT_MS = 15000;

/**
 * Fetches the latest public GitHub release and compares its version with the installed one.
 * Only the GitHub Releases API is contacted: no tokens, no cookies, no user data.
 */
export async function checkForUpdate(
  currentVersion: string,
  fetcher: FetchLike = fetch,
  timeoutMs: number = UPDATE_CHECK_TIMEOUT_MS,
): Promise<UpdateCheckResult> {
  if (!parseSemver(currentVersion)) {
    return { status: 'error', message: 'Не удалось определить текущую версию приложения.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response: Response;
    try {
      response = await fetcher(RELEASES_API_URL, {
        method: 'GET',
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return {
          status: 'error',
          message: 'Превышено время ожидания ответа GitHub. Проверьте интернет и попробуйте ещё раз.',
        };
      }
      return { status: 'error', message: 'Не удалось связаться с GitHub. Проверьте подключение к интернету.' };
    }

    if (response.status === 404) {
      return { status: 'error', message: 'Опубликованных релизов пока нет.' };
    }
    if (response.status === 403 || response.status === 429) {
      return { status: 'error', message: 'GitHub временно ограничил частоту запросов. Попробуйте позже.' };
    }
    if (!response.ok) {
      return {
        status: 'error',
        message: `GitHub ответил ошибкой (HTTP ${response.status}). Попробуйте позже.`,
      };
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return { status: 'error', message: 'Некорректный ответ GitHub: не удалось прочитать JSON.' };
    }

    const parsed = parseLatestRelease(payload);
    if (!parsed.ok) {
      return { status: 'error', message: parsed.error };
    }

    const release = parsed.value;
    if (!isNewerVersion(release.version, currentVersion)) {
      return { status: 'up_to_date', currentVersion, latestVersion: release.version };
    }
    if (!release.apk) {
      return {
        status: 'no_apk',
        currentVersion,
        latestVersion: release.version,
        release,
      };
    }
    return {
      status: 'update_available',
      currentVersion,
      latestVersion: release.version,
      release,
      apk: release.apk,
    };
  } finally {
    clearTimeout(timer);
  }
}
