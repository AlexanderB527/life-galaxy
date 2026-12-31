import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { askPlanner } from './plannerTransport';

const keyFile = process.env.LIFE_GALAXY_WORKER_KEY_FILE;
if (!keyFile) throw Error('Set LIFE_GALAXY_WORKER_KEY_FILE.');
const key = (await readFile(keyFile, 'utf8')).trim();
const endpoint = 'https://d5dtkmg37pom11uf1gg7.pzzsjmlr.apigw.yandexcloud.net/api/worker';
async function request(body?: { id: string; text?: string }) {
  const response = await fetch(endpoint, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw Error('Cloud worker HTTP ' + response.status);
  return response.json();
}

console.log('Life Galaxy worker started.');
while (true) {
  try {
    const job = await request();
    if (job?.prompt && job.id) {
      let text: string | undefined;
      try { text = await askPlanner(job.prompt); } catch { console.warn('Rune could not complete a request.'); }
      const result = { id: job.id, text };
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await request(result);
          break;
        } catch {
          await delay(2500);
        }
      }
    }
  } catch {
    await delay(10_000);
  }
  await delay(6000);
}
