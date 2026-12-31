import { cloudRequest, readCloudKey } from '../../persistence/cloudClient';

const endpoint = '/__life-galaxy/planner';
const instructionKey = 'life-galaxy.planner.instruction';
const modeKey = 'life-galaxy.planner.mode';
export const supportsPlannerTransport = () => window.location.hostname === '127.0.0.1' || Boolean(readCloudKey());

export function prefersOpenCode(): boolean {
  if (!supportsPlannerTransport()) return false;
  try {
    return localStorage.getItem(modeKey) !== 'local';
  } catch {
    return true;
  }
}

export function savePlannerMode(remote: boolean) {
  try {
    localStorage.setItem(modeKey, remote ? 'remote' : 'local');
  } catch {
    // The selection still applies to the open conversation.
  }
}

export function getPlannerInstruction(): string {
  try {
    return localStorage.getItem(instructionKey) ?? '';
  } catch {
    return '';
  }
}

export function savePlannerInstruction(value: string) {
  if (value.trim()) localStorage.setItem(instructionKey, value.trim());
  else localStorage.removeItem(instructionKey);
}

async function plannerRequest(input?: { id: string; prompt?: string }) {
  const key = readCloudKey();
  if (key) {
    if (!input) return cloudRequest(key, '/api/planner');
    if (input.prompt !== undefined) await cloudRequest(key, '/api/planner', input);
    const target = '/api/planner?request=' + encodeURIComponent(input.id);
    for (let attempt = 0; attempt < 48; attempt += 1) {
      const reply = await cloudRequest(key, target);
      if (reply.text) return reply;
      await new Promise(resolve => setTimeout(resolve, 2500));
    }
    throw new Error('Агент не ответил вовремя. Проверьте запуск Rune на ПК.');
  }
  const url = input && input.prompt === undefined ? `${endpoint}?request=${encodeURIComponent(input.id)}` : endpoint;
  const response = await fetch(url, input?.prompt === undefined ? { cache: 'no-store', signal: AbortSignal.timeout(105_000) } : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(105_000),
  });
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('Запустите локальное приложение командой npm run planner:dev для порта 5173 или npm run planner для порта 4173.');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Связь с OpenCode Go прервана.');
  return result;
}

export async function checkPlannerConnection(): Promise<string> {
  const result = await plannerRequest();
  return `${result.model} · ${result.variant}`;
}

export async function submitPlannerPrompt(id: string, prompt?: string): Promise<string> {
  const result = await plannerRequest({ id, prompt });
  if (typeof result.text !== 'string' || !result.text.trim()) throw new Error('OpenCode Go вернул пустой ответ.');
  return result.text;
}
