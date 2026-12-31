import { execFile } from 'node:child_process';
import { access, readdir } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Plugin } from 'vite';

const command = promisify(execFile);
const model = { providerID: 'opencode-go', id: 'deepseek-v4.1-flash', variant: 'high' };
const endpoint = '/__life-galaxy/planner';
const maxBytes = 16_384;

async function cliPath() {
  if (process.env.LIFE_GALAXY_RUNE_CLI) return process.env.LIFE_GALAXY_RUNE_CLI;
  const appData = process.env.APPDATA;
  if (!appData) throw new Error('Путь к Rune CLI не настроен.');
  const root = join(appData, 'rune-opencode.stable', 'cli');
  const version = (await readdir(root)).sort().find((name) => /^2\.6\.6-x64(?:-|$)/.test(name));
  if (!version) throw new Error('Rune CLI 2.6.6 не найден.');
  return join(root, version, 'opencode-cli.exe');
}

async function rune(path: string, cwd: string, method: string, route: string, body?: unknown) {
  const args = ['api', method, route];
  if (body !== undefined) args.push('--data', JSON.stringify(body));
  const { stdout } = await command(path, args, { cwd, windowsHide: true, timeout: method === 'POST' ? 85_000 : 12_000, maxBuffer: 1_000_000 });
  return stdout.trim() ? JSON.parse(stdout).data : null;
}

async function readyModel() {
  const path = await cliPath();
  await access(path);
  const catalog = await rune(path, tmpdir(), 'GET', '/api/model');
  if (!Array.isArray(catalog) || !catalog.some(item => item.providerID === model.providerID &&
      item.id === model.id && item.enabled && item.variants?.some((variant: { id: string }) => variant.id === model.variant))) {
    throw new Error('Модель deepseek-v4.1-flash high недоступна в Rune.');
  }
  return path;
}

export async function askPlanner(prompt: string): Promise<string> {
  const path = await readyModel();
  // Stateless generation avoids the coding agent's tools and workspace instructions.
  const result = await rune(path, tmpdir(), 'POST', '/api/experimental/generate/text', { model, prompt });
  if (typeof result?.text !== 'string' || !result.text.trim()) {
    throw new Error('OpenCode Go завершил запрос без ответа.');
  }
  return result.text.trim();
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

export function plannerTransport(): Plugin {
  let busy = false;
  const requests = new Map<string, { started: number; work: Promise<string> }>();
  async function handle(req: IncomingMessage, res: ServerResponse) {
    const host = req.headers.host;
    if (!host || !/^127\.0\.0\.1(?::\d+)?$/.test(host) ||
        req.socket.remoteAddress !== '127.0.0.1' || req.headers['sec-fetch-site'] !== 'same-origin') {
      return json(res, 403, { error: 'Доступно только из локального Life Galaxy.' });
    }
    if (req.method === 'GET') {
      const requestId = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams.get('request');
      if (requestId) {
        const saved = requests.get(requestId);
        if (!saved || Date.now() - saved.started > 15 * 60_000) {
          requests.delete(requestId);
          return json(res, 404, { error: 'Сохранённый запрос недоступен. Проверьте текст и отправьте заново при необходимости.' });
        }
        try {
          return json(res, 200, { text: await saved.work });
        } catch {
          return json(res, 502, { error: 'Предыдущий запрос завершился без ответа.' });
        }
      }
      try {
        await readyModel();
        return json(res, 200, { model: `${model.providerID}/${model.id}`, variant: model.variant });
      } catch {
        return json(res, 503, { error: 'Проверьте запуск Rune и доступ к модели deepseek-v4.1-flash high.' });
      }
    }
    if (req.method !== 'POST' || req.headers.origin !== `http://${host}` ||
        req.headers['content-type'] !== 'application/json') {
      return json(res, 403, { error: 'Недопустимый запрос.' });
    }
    try {
      let raw = '';
      for await (const chunk of req.setEncoding('utf8')) {
        raw += chunk;
        if (Buffer.byteLength(raw) > maxBytes) return json(res, 413, { error: 'Контекст слишком большой.' });
      }
      const payload = JSON.parse(raw);
      if (typeof payload?.prompt !== 'string' || !payload.prompt.trim() ||
          typeof payload.id !== 'string' || !/^[a-zA-Z0-9_-]{12,90}$/.test(payload.id)) {
        return json(res, 400, { error: 'Запрос пуст.' });
      }
      for (const [id, request] of requests) {
        if (Date.now() - request.started > 15 * 60_000) requests.delete(id);
      }
      const existing = requests.get(payload.id);
      if (existing) return json(res, 200, { text: await existing.work });
      if (busy) return json(res, 409, { error: 'Агент уже обрабатывает запрос.' });
      busy = true;
      const work = askPlanner(payload.prompt).finally(() => { busy = false; });
      requests.set(payload.id, { started: Date.now(), work });
      if (requests.size > 24) requests.delete(requests.keys().next().value!);
      return json(res, 200, { text: await work });
    } catch (reason) {
      const safe = reason instanceof Error && !('code' in reason) && !('stderr' in reason) &&
        !(reason instanceof SyntaxError) ? reason.message : 'Rune или OpenCode Go недоступен. Проверьте запуск Rune и аккаунт.';
      return json(res, 502, { error: safe });
    }
  }
  return {
    name: 'life-galaxy-planner-transport',
    configureServer(server) {
      server.middlewares.use(endpoint, (req, res) => void handle(req, res));
    },
    configurePreviewServer(server) {
      server.middlewares.use(endpoint, (req, res) => void handle(req, res));
    },
  };
}
