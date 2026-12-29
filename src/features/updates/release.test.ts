import { describe, expect, it, vi } from 'vitest';
import packageJson from '../../../package.json';
import {
  compareSemver,
  isNewerVersion,
  parseLatestRelease,
  parseSemver,
  RELEASES_API_URL,
  selectApkAsset,
} from './release';
import { checkForUpdate, type FetchLike } from './updateCheck';
import { APP_VERSION, getCurrentVersion } from './version';

const validRelease = {
  tag_name: 'v0.2.0',
  html_url: 'https://github.com/AlexanderB527/life-galaxy/releases/tag/v0.2.0',
  assets: [
    {
      name: 'notes.txt',
      browser_download_url: 'https://github.com/AlexanderB527/life-galaxy/releases/download/v0.2.0/notes.txt',
      size: 10,
    },
    {
      name: 'life-galaxy-0.2.0.apk',
      browser_download_url: 'https://github.com/AlexanderB527/life-galaxy/releases/download/v0.2.0/life-galaxy-0.2.0.apk',
      size: 123456,
    },
    {
      name: 'other-app.apk',
      browser_download_url: 'https://github.com/AlexanderB527/life-galaxy/releases/download/v0.2.0/other-app.apk',
      size: 999,
    },
  ],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('version source', () => {
  it('exposes package.json version as the app version', () => {
    expect(APP_VERSION).toBe(packageJson.version);
    expect(getCurrentVersion()).toBe(packageJson.version);
    expect(parseSemver(APP_VERSION)).not.toBeNull();
  });
});

describe('semver comparison', () => {
  it('parses plain, v-prefixed and prerelease versions', () => {
    expect(parseSemver('1.2.3')).toEqual({ major: 1, minor: 2, patch: 3, prerelease: [] });
    expect(parseSemver('v0.1.0')).toEqual({ major: 0, minor: 1, patch: 0, prerelease: [] });
    expect(parseSemver('1.0.0-beta.2')).toEqual({ major: 1, minor: 0, patch: 0, prerelease: ['beta', '2'] });
    expect(parseSemver('1.0')).toBeNull();
    expect(parseSemver('abc')).toBeNull();
    expect(parseSemver('')).toBeNull();
    expect(parseSemver(null)).toBeNull();
  });

  it('orders versions by major, minor, patch', () => {
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('v1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.1', '1.0.0')).toBe(1);
    expect(compareSemver('1.0.0', '1.0.1')).toBe(-1);
    expect(compareSemver('0.2.0', '0.10.0')).toBe(-1);
    expect(compareSemver('1.10.0', '1.9.9')).toBe(1);
    expect(compareSemver('2.0.0', '1.99.99')).toBe(1);
    expect(compareSemver('1.0.0+build.5', '1.0.0')).toBe(0);
  });

  it('treats prerelease as lower than the matching release', () => {
    expect(compareSemver('1.0.0-beta.1', '1.0.0')).toBe(-1);
    expect(compareSemver('1.0.0', '1.0.0-beta.1')).toBe(1);
    expect(compareSemver('1.0.0-beta.2', '1.0.0-beta.10')).toBe(-1);
    expect(compareSemver('1.0.0-alpha', '1.0.0-beta')).toBe(-1);
  });

  it('throws on invalid versions', () => {
    expect(() => compareSemver('nope', '1.0.0')).toThrow();
    expect(() => compareSemver('1.0.0', '1.0')).toThrow();
  });

  it('detects newer versions and never treats equal/older as newer', () => {
    expect(isNewerVersion('0.2.0', '0.1.0')).toBe(true);
    expect(isNewerVersion('v0.2.0', '0.1.0')).toBe(true);
    expect(isNewerVersion('0.1.0', '0.1.0')).toBe(false);
    expect(isNewerVersion('0.0.9', '0.1.0')).toBe(false);
    expect(isNewerVersion('garbage', '0.1.0')).toBe(false);
    expect(isNewerVersion('0.2.0', 'garbage')).toBe(false);
  });
});

describe('release asset selection', () => {
  it('prefers life-galaxy-*.apk over other apk assets', () => {
    const asset = selectApkAsset(validRelease.assets);
    expect(asset).toEqual({
      name: 'life-galaxy-0.2.0.apk',
      downloadUrl: 'https://github.com/AlexanderB527/life-galaxy/releases/download/v0.2.0/life-galaxy-0.2.0.apk',
      size: 123456,
    });
  });

  it('falls back to the first valid apk when no life-galaxy asset exists', () => {
    const asset = selectApkAsset([
      { name: 'readme.md', browser_download_url: 'https://github.com/a/b/releases/download/v1/readme.md' },
      { name: 'custom.apk', browser_download_url: 'https://github.com/a/b/releases/download/v1/custom.apk' },
      { name: 'custom2.apk', browser_download_url: 'https://github.com/a/b/releases/download/v1/custom2.apk' },
    ]);
    expect(asset?.name).toBe('custom.apk');
  });

  it('ignores assets with non-https or untrusted download URLs', () => {
    expect(
      selectApkAsset([
        { name: 'life-galaxy-1.0.0.apk', browser_download_url: 'http://github.com/a/b/releases/download/v1/app.apk' },
        { name: 'life-galaxy-1.0.0.apk', browser_download_url: 'https://evil.example.com/app.apk' },
        { name: 'life-galaxy-1.0.0.apk', browser_download_url: 'not a url' },
      ]),
    ).toBeNull();
  });

  it('returns null for missing or empty asset lists', () => {
    expect(selectApkAsset([])).toBeNull();
    expect(selectApkAsset(undefined)).toBeNull();
    expect(selectApkAsset('nope')).toBeNull();
    expect(selectApkAsset([null, 42, { name: 'x.apk' }])).toBeNull();
  });
});

describe('parseLatestRelease', () => {
  it('parses a valid release', () => {
    const parsed = parseLatestRelease(validRelease);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.tag).toBe('v0.2.0');
    expect(parsed.value.version).toBe('0.2.0');
    expect(parsed.value.apk?.name).toBe('life-galaxy-0.2.0.apk');
    expect(parsed.value.htmlUrl).toBe('https://github.com/AlexanderB527/life-galaxy/releases/tag/v0.2.0');
  });

  it('keeps a release without apk but reports apk as null', () => {
    const parsed = parseLatestRelease({ ...validRelease, assets: [{ name: 'notes.txt', browser_download_url: 'https://github.com/a/b/x.txt' }] });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.apk).toBeNull();
  });

  it('rejects malformed GitHub responses', () => {
    const badPayloads: unknown[] = [
      null,
      undefined,
      'string',
      42,
      [],
      {},
      { tag_name: '' },
      { tag_name: 'not-a-version', assets: [] },
      { tag_name: 'v1.0.0' },
      { tag_name: 'v1.0.0', assets: 'nope' },
    ];
    for (const payload of badPayloads) {
      const parsed = parseLatestRelease(payload);
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.error.length).toBeGreaterThan(0);
    }
  });
});

describe('checkForUpdate', () => {
  it('reports an available update and requests only the public GitHub API', async () => {
    const fetcher = vi.fn<FetchLike>(async () => jsonResponse(validRelease));
    const result = await checkForUpdate('0.1.0', fetcher);
    expect(result.status).toBe('update_available');
    if (result.status === 'update_available') {
      expect(result.latestVersion).toBe('0.2.0');
      expect(result.currentVersion).toBe('0.1.0');
      expect(result.apk.name).toBe('life-galaxy-0.2.0.apk');
    }
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe(RELEASES_API_URL);
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('omit');
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBeNull();
    expect(headers.get('Accept')).toBe('application/vnd.github+json');
  });

  it('reports no update when the installed version is equal or newer', async () => {
    const same = await checkForUpdate('0.2.0', async () => jsonResponse(validRelease));
    expect(same).toEqual({ status: 'up_to_date', currentVersion: '0.2.0', latestVersion: '0.2.0' });

    const newerLocal = await checkForUpdate('0.3.0', async () => jsonResponse(validRelease));
    expect(newerLocal.status).toBe('up_to_date');
  });

  it('reports a newer release without an APK asset separately', async () => {
    const result = await checkForUpdate('0.1.0', async () =>
      jsonResponse({ tag_name: 'v0.2.0', assets: [{ name: 'notes.txt', browser_download_url: 'https://github.com/a/b/notes.txt' }] }),
    );
    expect(result.status).toBe('no_apk');
  });

  it('handles malformed JSON and malformed release payloads', async () => {
    const badJson = await checkForUpdate('0.1.0', async () => new Response('not json', { status: 200 }));
    expect(badJson.status).toBe('error');

    const malformed = await checkForUpdate('0.1.0', async () => jsonResponse({ message: 'unexpected' }));
    expect(malformed.status).toBe('error');
    if (malformed.status === 'error') expect(malformed.message.length).toBeGreaterThan(0);
  });

  it('maps HTTP and network failures to Russian error messages', async () => {
    const notFound = await checkForUpdate('0.1.0', async () => jsonResponse({ message: 'Not Found' }, 404));
    expect(notFound.status).toBe('error');
    if (notFound.status === 'error') expect(notFound.message).toContain('релиз');

    const limited = await checkForUpdate('0.1.0', async () => jsonResponse({}, 403));
    expect(limited.status).toBe('error');

    const serverError = await checkForUpdate('0.1.0', async () => jsonResponse({}, 500));
    expect(serverError.status).toBe('error');

    const network = await checkForUpdate('0.1.0', async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(network.status).toBe('error');
    if (network.status === 'error') expect(network.message).toContain('GitHub');

    const aborted = new Error('aborted');
    aborted.name = 'AbortError';
    const timeout = await checkForUpdate('0.1.0', async () => {
      throw aborted;
    });
    expect(timeout.status).toBe('error');
    if (timeout.status === 'error') expect(timeout.message).toContain('время ожидания');
  });

  it('rejects an unparsable current version', async () => {
    const fetcher = vi.fn<FetchLike>(async () => jsonResponse(validRelease));
    const result = await checkForUpdate('unknown', fetcher);
    expect(result.status).toBe('error');
    expect(fetcher).not.toHaveBeenCalled();
  });
});
