import { test, expect } from '@playwright/test';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  addNote,
  clickNav,
  expectHeading,
  expectNoFatalError,
  noteItem,
  waitForAppReady,
} from './helpers';

function runNode(args: string[], env: NodeJS.ProcessEnv): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      args,
      { cwd: process.cwd(), env, maxBuffer: 10 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(`${error.message}\n${String(stdout)}\n${String(stderr)}`));
        } else {
          resolve({ stdout: String(stdout), stderr: String(stderr) });
        }
      },
    );
  });
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function stopServer(proc: ChildProcess): Promise<void> {
  if (proc.exitCode !== null) return;
  proc.kill();
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // already gone
      }
      resolve();
    }, 3000);
    proc.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

test.describe('Веб-портал: GitHub Pages subpath /life-galaxy/', () => {
  test('subpath build: index/assets/manifest/scope/SW/offline + pages workflow', async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const projectSlug = testInfo.project.name.replace(/[^a-zA-Z0-9-]/g, '-');
    const outDirRel = `test-results/pages-build-${projectSlug}`;
    const outDirAbs = join(process.cwd(), outDirRel);
    const viteBin = join(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');
    const env: NodeJS.ProcessEnv = { ...process.env, APP_BASE: '/life-galaxy/' };

    rmSync(outDirAbs, { recursive: true, force: true });
    const build = await runNode([viteBin, 'build', '--outDir', outDirRel], env);
    expect(build.stderr).not.toMatch(/error during build/i);

    const indexPath = join(outDirAbs, 'index.html');
    expect(existsSync(indexPath), 'subpath build index.html').toBe(true);
    expect(existsSync(join(outDirAbs, 'manifest.webmanifest')), 'subpath manifest').toBe(true);
    expect(existsSync(join(outDirAbs, 'sw.js')), 'subpath sw.js').toBe(true);

    // index.html: все локальные src/href под /life-galaxy/
    const indexHtml = readFileSync(indexPath, 'utf8');
    const refs = Array.from(indexHtml.matchAll(/(?:src|href)="([^"]+)"/g), (match) => match[1]);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      if (/^https?:\/\//i.test(ref) || ref.startsWith('data:')) continue;
      expect(ref.startsWith('/life-galaxy/'), `asset ref in index.html must be under /life-galaxy/: ${ref}`).toBe(true);
    }
    expect(indexHtml).toContain('href="/life-galaxy/manifest.webmanifest"');
    expect(indexHtml).toMatch(/src="\/life-galaxy\/assets\//);
    expect(indexHtml).toContain('href="/life-galaxy/icon.svg"');

    // manifest под subpath
    const manifest = JSON.parse(readFileSync(join(outDirAbs, 'manifest.webmanifest'), 'utf8')) as {
      start_url: string;
      scope: string;
      display: string;
      icons: Array<{ src: string; sizes?: string; type?: string }>;
    };
    expect(manifest.start_url).toBe('/life-galaxy/');
    expect(manifest.scope).toBe('/life-galaxy/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
    for (const icon of manifest.icons) {
      expect(icon.src.startsWith('/life-galaxy/'), `icon under /life-galaxy/: ${icon.src}`).toBe(true);
    }
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));

    // service worker: navigateFallback под subpath
    const swSource = readFileSync(join(outDirAbs, 'sw.js'), 'utf8');
    expect(swSource).toContain('/life-galaxy/index.html');

    // workflow GitHub Pages вызывает сборку с APP_BASE=/life-galaxy/ и deploy-pages
    const workflow = readFileSync(join(process.cwd(), '.github', 'workflows', 'pages.yml'), 'utf8');
    expect(workflow).toContain('APP_BASE: /life-galaxy/');
    expect(workflow).toContain('actions/deploy-pages');
    expect(workflow).toContain('branches:');
    expect(workflow).toContain('main');

    // preview под subpath (отдельный порт, не конфликтует с root preview 4173)
    const port = await getFreePort();
    const previewBase = `http://127.0.0.1:${port}/life-galaxy/`;
    const server = spawn(
      process.execPath,
      [viteBin, 'preview', '--outDir', outDirRel, '--port', String(port), '--strictPort', '--host', '127.0.0.1'],
      { cwd: process.cwd(), env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
    );
    let serverLog = '';
    server.stdout?.on('data', (chunk) => {
      serverLog += String(chunk);
    });
    server.stderr?.on('data', (chunk) => {
      serverLog += String(chunk);
    });

    let context: Awaited<ReturnType<typeof browser.newContext>> | null = null;
    try {
      // ждём готовности preview
      await expect
        .poll(
          async () => {
            if (server.exitCode !== null) return `exited: ${serverLog}`;
            try {
              const response = await fetch(previewBase);
              return response.status;
            } catch {
              return 0;
            }
          },
          { timeout: 20_000, intervals: [250, 500, 1000] },
        )
        .toBe(200);

      context = await browser.newContext(
        testInfo.project.name === 'mobile-chrome'
          ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }
          : { viewport: { width: 1440, height: 900 } },
      );
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));
      const requests: string[] = [];
      page.on('request', (request) => requests.push(request.url()));

      await page.goto(previewBase);
      await waitForAppReady(page);
      await expectNoFatalError(page);
      await expectHeading(page, 'Галактика');
      expect(new URL(page.url()).pathname).toBe('/life-galaxy/');

      // manifest link/asset icons доступны под subpath
      const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
      expect(manifestHref).toBe('/life-galaxy/manifest.webmanifest');
      const manifestRes = await page.request.get(new URL(manifestHref!, previewBase).toString());
      expect(manifestRes.status()).toBe(200);
      for (const icon of manifest.icons) {
        const iconRes = await page.request.get(new URL(icon.src, previewBase).toString());
        expect(iconRes.status(), `icon ${icon.src} under subpath`).toBe(200);
        expect(iconRes.headers()['content-type']).toContain('image/png');
      }

      // все загруженные ресурсы идут из /life-galaxy/
      const resourcePaths = await page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .map((entry) => new URL((entry as PerformanceResourceTiming).name).pathname)
          .filter((pathname) => pathname.startsWith('/')),
      );
      expect(resourcePaths.length).toBeGreaterThan(0);
      for (const pathname of resourcePaths) {
        expect(pathname.startsWith('/life-galaxy/'), `resource outside subpath: ${pathname}`).toBe(true);
      }

      // SW зарегистрирован под /life-galaxy/sw.js со scope /life-galaxy/
      const sw = await page.evaluate(async () => {
        if (!('serviceWorker' in navigator)) return null;
        const registration = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 15_000)),
        ]);
        if (!registration) return null;
        return {
          scriptURL: registration.active?.scriptURL ?? '',
          scope: registration.scope,
        };
      });
      expect(sw, 'service worker registered under subpath').not.toBeNull();
      expect(new URL(sw!.scriptURL).pathname).toBe('/life-galaxy/sw.js');
      expect(new URL(sw!.scope).pathname).toBe('/life-galaxy/');

      await page.reload();
      await waitForAppReady(page);
      await expect
        .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 10_000 })
        .toBe(true);
      const cacheKeys = await page.evaluate(() => caches.keys());
      expect(cacheKeys.length).toBeGreaterThan(0);

      // offline под subpath: reload shell, создать заметку, reload — данные на месте
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForAppReady(page);
      await expectNoFatalError(page);
      await expectHeading(page, 'Галактика');
      expect(new URL(page.url()).pathname).toBe('/life-galaxy/');

      await clickNav(page, 'Заметки', 'notes');
      await expectHeading(page, 'Заметки');
      expect(new URL(page.url()).pathname).toBe('/life-galaxy/');
      await addNote(page, {
        title: 'Subpath офлайн заметка QA',
        body: 'Создано offline в /life-galaxy/',
      });
      await expect(noteItem(page, 'Subpath офлайн заметка QA')).toBeVisible();
      await testInfo.attach('subpath-preview-url', { body: previewBase, contentType: 'text/plain' });

      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForAppReady(page);
      await expectNoFatalError(page);
      await expectHeading(page, 'Заметки');
      await expect(noteItem(page, 'Subpath офлайн заметка QA')).toBeVisible();
      expect(new URL(page.url()).pathname).toBe('/life-galaxy/');
      await context.setOffline(false);

      // никаких запросов вне /life-galaxy/ (http/https)
      for (const requestUrl of requests) {
        const parsed = new URL(requestUrl);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          expect(parsed.pathname.startsWith('/life-galaxy/'), `request outside subpath: ${requestUrl}`).toBe(true);
        }
      }
      expect(pageErrors, 'no page errors under subpath').toEqual([]);
    } finally {
      if (context) {
        await context.setOffline(false).catch(() => undefined);
        await context.close().catch(() => undefined);
      }
      await stopServer(server);
      try {
        rmSync(outDirAbs, { recursive: true, force: true });
      } catch {
        // build artifact dir is in gitignored test-results; best-effort cleanup
      }
    }
  });
});
