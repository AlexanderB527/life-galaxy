import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { CredentialsProvider } from '@ydbjs/auth';
import { Driver } from '@ydbjs/core';
import { query } from '@ydbjs/query';
import { eveningJournal, EVENING_SCHEDULE_ID } from '../../src/domain/notes';
import { validateBackup } from '../../src/domain/backup';

class FunctionCredentials extends CredentialsProvider {
  token = '';
  async getToken() { return this.token; }
}

const credentials = new FunctionCredentials();
let connection: Promise<ReturnType<typeof query>> | undefined;

async function connect(token: string) {
  credentials.token = token;
  if (!connection) {
    const driver = new Driver(process.env.YDB_CONNECTION_STRING!, { credentialsProvider: credentials });
    connection = (async () => {
      await driver.ready();
      const sql = query(driver);
      await sql`CREATE TABLE IF NOT EXISTS life_galaxy (
        id Utf8 NOT NULL, payload Utf8 NOT NULL, PRIMARY KEY (id)
      )`;
      return sql;
    })().catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

function authenticated(header: string | undefined, secret: string | undefined) {
  if (!secret || !header?.startsWith('Bearer ')) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(header.slice(7)), digest(secret));
}

type Event = {
  path?: string;
  url?: string;
  httpMethod: string;
  headers?: Record<string, string>;
  body?: string;
  isBase64Encoded?: boolean;
  queryStringParameters?: Record<string, string>;
};

type SyncRecord = { revision: string; backup: unknown };
type Job = { id: string; prompt?: string; text?: string; error?: string; expires: number; claimed?: boolean };
const recordId = 'progress';
const jobId = 'planner';
let reviewCheckedAt = 0;
const model = 'opencode-go/deepseek-v4.1-flash';

export async function handleApi(event: Event, context: { token?: { access_token?: string } }) {
  const request = new URL(event.path ?? event.url ?? '/', 'https://localhost');
  const headers = Object.fromEntries(Object.entries(event.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]));
  const origin = headers.origin;
  const origins = new Set([process.env.LIFE_GALAXY_ORIGIN, 'https://localhost', 'http://127.0.0.1:5173']);
  const cors = origin && origins.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {};
  const reply = (statusCode: number, body: unknown) => ({
    statusCode,
    headers: {
      ...cors, Vary: 'Origin', 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    },
    body: JSON.stringify(body),
  });
  if (origin && !origins.has(origin)) return reply(403, { error: 'Origin is not allowed.' });
  if (event.httpMethod === 'OPTIONS') return reply(200, {});
  const worker = request.pathname === '/api/worker';
  const secret = worker ? process.env.LIFE_GALAXY_WORKER_KEY : process.env.LIFE_GALAXY_ACCESS_KEY;
  if (!authenticated(headers.authorization, secret)) return reply(401, { error: 'Укажите ключ Life Galaxy.' });
  const method = event.httpMethod;
  if (method !== 'GET' && method !== 'POST') return reply(405, {});
  let body: Record<string, unknown> = {};
  if (method === 'POST') {
    const raw = Buffer.from(event.body ?? '', event.isBase64Encoded ? 'base64' : 'utf8');
    if (raw.length > (request.pathname === '/api/sync' ? 768_000 : 16_384)) return reply(413, { error: 'Запрос слишком большой.' });
    try {
      body = JSON.parse(raw.toString('utf8'));
      if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, {});
    } catch { return reply(400, {}); }
  }
  try {
    const token = context.token?.access_token;
    if (!token) throw Error('Service account is missing');
    const sql = await connect(token);
    const id = request.pathname === '/api/sync' ? recordId : jobId;
    if (request.pathname === '/api/sync') {
      if (method === 'GET') {
        const [rows] = await sql`SELECT payload FROM life_galaxy WHERE id = ${id}`;
        return reply(200, rows[0] ? JSON.parse(String(rows[0].payload)) : null);
      }
      const validation = validateBackup(body.backup);
      if (!validation.ok) return reply(400, { error: 'Данные Life Galaxy не прошли проверку.' });
      const next = { revision: randomUUID(), backup: validation.backup };
      const revision = await sql.begin(async tx => {
        const [rows] = await tx`SELECT payload FROM life_galaxy WHERE id = ${id}`;
        const current: SyncRecord | null = rows[0] ? JSON.parse(String(rows[0].payload)) : null;
        if ((current?.revision ?? null) !== body.revision) return null;
        await tx`UPSERT INTO life_galaxy (id, payload) VALUES (${id}, ${JSON.stringify(next)})`;
        return next.revision;
      });
      return revision ? reply(200, { revision }) : reply(409, { error: 'Прогресс изменился на другом устройстве.' });
    }
    if (worker && method === 'GET' && Date.now() >= reviewCheckedAt) {
      reviewCheckedAt = Date.now() + 60_000;
      await sql.begin(async tx => {
        const [rows] = await tx`SELECT payload FROM life_galaxy WHERE id = ${recordId}`;
        if (!rows[0]) return;
        const state = JSON.parse(String(rows[0].payload));
        const checked = validateBackup(state.backup);
        if (!checked.ok) return;
        const data = checked.backup.data;
        const schedule = data.notes.find(note => note.id === EVENING_SCHEDULE_ID && note.journalKind === 'schedule');
        if (!schedule || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(schedule.title)) return;
        let parts: Record<string, string>;
        try {
          parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: schedule.body,
            year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
            .formatToParts(new Date()).map(part => [part.type, part.value]));
        } catch { return; }
        if (parts.hour + ':' + parts.minute < schedule.title) return;
        const review = eveningJournal(data, parts.year + '-' + parts.month + '-' + parts.day);
        if (!review) return;
        const notes = [...data.notes, review].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
        const next = { revision: randomUUID(), backup: { ...checked.backup, data: { ...data, notes } } };
        await tx`UPSERT INTO life_galaxy (id, payload) VALUES (${recordId}, ${JSON.stringify(next)})`;
      });
    }
    if (request.pathname !== '/api/planner' && !worker) return reply(404, {});
    const requestId = event.queryStringParameters?.request ?? request.searchParams.get('request');
    return await sql.begin(async tx => {
      const [rows] = await tx`SELECT payload FROM life_galaxy WHERE id = ${jobId}`;
      const saved: Job | null = rows[0] ? JSON.parse(String(rows[0].payload)) : null;
      const active = saved && saved.expires > Date.now() ? saved : null;
      const put = async (job: Job) => {
        await tx`UPSERT INTO life_galaxy (id, payload) VALUES (${jobId}, ${JSON.stringify(job)})`;
      };
      if (worker) {
        if (method === 'GET') {
          if (saved && !active) await tx`DELETE FROM life_galaxy WHERE id = ${jobId}`;
          if (!active?.prompt || active.claimed) return reply(200, null);
          await put({ ...active, claimed: true });
          return reply(200, { id: active.id, prompt: active.prompt });
        }
        if (!active || active.id !== body.id || !active.claimed || !active.prompt) return reply(409, {});
        const text = typeof body.text === 'string' ? body.text : undefined;
        await put({ id: active.id, expires: active.expires, text, error: text ? undefined : 'Rune не ответил.' });
        return reply(200, {});
      }
      if (method === 'GET') {
        if (!requestId) return reply(200, { model, variant: 'high' });
        if (active?.id !== requestId) return reply(404, { error: 'Запрос больше недоступен.' });
        if (active.error) return reply(502, { error: active.error });
        return active.text ? reply(200, { text: active.text }) : reply(202, {});
      }
      if (typeof body.id !== 'string' || !/^[a-zA-Z0-9_-]{12,90}$/.test(body.id) ||
          typeof body.prompt !== 'string' || !body.prompt.trim()) return reply(400, {});
      if (active?.id === body.id) return reply(202, {});
      if (active?.prompt) return reply(409, { error: 'Агент уже обрабатывает запрос.' });
      await put({ id: body.id, prompt: body.prompt, expires: Date.now() + 180_000 });
      return reply(202, {});
    });
  } catch {
    return reply(503, { error: 'Сервис Life Galaxy временно недоступен.' });
  }
}
