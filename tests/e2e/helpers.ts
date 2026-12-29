import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const E2E_PORT = process.env.E2E_PORT ?? '4173';
export const BASE_URL = `http://127.0.0.1:${E2E_PORT}`;
export const APP_DB_NAME = 'life-galaxy';

export type RouteName = 'galaxy' | 'today' | 'results' | 'notes' | 'settings';

export const ROUTE_HEADINGS: Record<RouteName, string> = {
  galaxy: 'Галактика',
  today: 'Сегодня',
  results: 'Итоги',
  notes: 'Заметки',
  settings: 'Настройки',
};

export const MAIN_NAV: { label: string; route: RouteName }[] = [
  { label: 'Галактика', route: 'galaxy' },
  { label: 'Сегодня', route: 'today' },
  { label: 'Итоги', route: 'results' },
  { label: 'Заметки', route: 'notes' },
];

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function todayKey(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Query parameters parsed from the current hash route, e.g. `#/today?date=...&period=week`. */
export async function hashParams(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const hash = window.location.hash;
    const queryIndex = hash.indexOf('?');
    const params = new URLSearchParams(queryIndex >= 0 ? hash.slice(queryIndex + 1) : '');
    const result: Record<string, string> = {};
    params.forEach((value, key) => {
      result[key] = value;
    });
    return result;
  });
}

export async function expectActivePeriod(
  page: Page,
  period: 'day' | 'week' | 'month' | 'quarter',
): Promise<void> {
  const button = page.getByTestId(`period-${period}`);
  await expect(button).toBeVisible();
  const active = await button.evaluate((el) => {
    if (el.getAttribute('aria-pressed') === 'true') return true;
    if (el.getAttribute('aria-selected') === 'true') return true;
    return el.classList.contains('is-active');
  });
  expect(active, `period ${period} active`).toBe(true);
}

// ---------- navigation ----------

export async function waitForAppReady(page: Page): Promise<void> {
  await expect(page.locator('main#main')).toBeVisible();
  await expect(page.getByText('Загрузка…', { exact: true })).toHaveCount(0);
}

export async function openApp(page: Page, route: RouteName = 'galaxy'): Promise<void> {
  await page.goto(`/#/${route}`);
  await waitForAppReady(page);
}

export async function openRoute(page: Page, route: RouteName): Promise<void> {
  await page.goto(`/#/${route}`);
  await waitForAppReady(page);
  await expect(page).toHaveURL(new RegExp(`#/${route}(\\?.*)?$`));
}

export async function reloadApp(page: Page): Promise<void> {
  await page.reload();
  await waitForAppReady(page);
}

export async function expectNoFatalError(page: Page): Promise<void> {
  await expect(page.getByText('Не удалось открыть локальное хранилище')).toHaveCount(0);
}

export function visibleMainNav(page: Page): Locator {
  return page.locator('nav[aria-label="Основная навигация"]:visible');
}

export async function clickNav(page: Page, label: string, route: RouteName): Promise<void> {
  const link = visibleMainNav(page).getByRole('link', { name: label, exact: true });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(new RegExp(`#/${route}$`));
}

export async function clickSettings(page: Page): Promise<void> {
  const link = page.locator('a[aria-label="Настройки"]:visible');
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/#\/settings$/);
}

export async function expectHeading(page: Page, text: string): Promise<void> {
  await expect(page.locator('main#main').getByRole('heading', { level: 1 })).toContainText(text);
}

// ---------- layout / screenshots ----------

export async function expectNoHorizontalOverflow(page: Page, label = ''): Promise<void> {
  const metrics = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    htmlScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));
  expect(
    metrics.htmlScrollWidth,
    `document scrollWidth ${metrics.htmlScrollWidth} > innerWidth ${metrics.innerWidth} (${label})`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
  expect(
    metrics.bodyScrollWidth,
    `body scrollWidth ${metrics.bodyScrollWidth} > innerWidth ${metrics.innerWidth} (${label})`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

export async function screenshot(page: Page, testInfo: TestInfo, name: string, fullPage = false): Promise<string> {
  const dir = join(process.cwd(), 'reports', 'screenshots');
  mkdirSync(dir, { recursive: true });
  const device = testInfo.project.name.replace('-chrome', '');
  const safeName = name.replace(/[^a-zA-Z0-9-_]+/g, '-');
  const file = join(dir, `${device}-${safeName}.png`);
  await page.screenshot({ path: file, fullPage, animations: 'disabled' });
  return file;
}

// ---------- network monitor ----------

export interface NetworkEntry {
  url: string;
  method: string;
  resourceType: string;
  postData: string | null;
}

export function monitorNetwork(page: Page): NetworkEntry[] {
  const entries: NetworkEntry[] = [];
  page.on('request', (request) => {
    entries.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      postData: request.postData(),
    });
  });
  return entries;
}

export function assertLocalNetworkOnly(
  entries: NetworkEntry[],
  options: { allowGithub?: boolean; forbiddenMarkers?: string[] } = {},
): void {
  const markers = options.forbiddenMarkers ?? [];
  for (const entry of entries) {
    if (entry.url.startsWith('data:') || entry.url.startsWith('blob:')) continue;
    let parsed: URL;
    try {
      parsed = new URL(entry.url);
    } catch {
      throw new Error(`Unparseable request URL: ${entry.url}`);
    }
    const local =
      parsed.origin === BASE_URL ||
      ((parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') && parsed.port === E2E_PORT);
    const github =
      !!options.allowGithub &&
      (parsed.hostname === 'api.github.com' ||
        parsed.hostname === 'github.com' ||
        parsed.hostname.endsWith('.github.com') ||
        parsed.hostname.endsWith('.githubusercontent.com'));
    expect(local || github, `Unexpected external request: ${entry.method} ${entry.url}`).toBe(true);
    for (const marker of markers) {
      expect(entry.url.includes(marker), `Request URL leaks "${marker}": ${entry.url}`).toBe(false);
      expect((entry.postData ?? '').includes(marker), `Request body leaks "${marker}": ${entry.url}`).toBe(false);
    }
  }
}

// ---------- IndexedDB inspection ----------

export type StoredRecord = Record<string, unknown>;

export async function readStore(page: Page, store: string): Promise<StoredRecord[]> {
  return page.evaluate(
    ({ dbName, storeName }) =>
      new Promise<StoredRecord[]>((resolve, reject) => {
        const request = indexedDB.open(dbName);
        request.onerror = () => reject(new Error(request.error?.message ?? 'indexedDB.open failed'));
        request.onsuccess = () => {
          const db = request.result;
          try {
            const tx = db.transaction(storeName, 'readonly');
            const getAll = tx.objectStore(storeName).getAll();
            getAll.onsuccess = () => {
              const rows = getAll.result as StoredRecord[];
              db.close();
              resolve(rows);
            };
            getAll.onerror = () => {
              db.close();
              reject(new Error(getAll.error?.message ?? 'getAll failed'));
            };
          } catch (error) {
            db.close();
            reject(error instanceof Error ? error : new Error(String(error)));
          }
        };
      }),
    { dbName: APP_DB_NAME, storeName: store },
  );
}

// ---------- form / selector helpers ----------

/** Match a form control by any of the exact label variants (case-insensitive, Russian labels). */
export function byLabel(scope: Page | Locator, ...variants: string[]): Locator {
  const rx = new RegExp(`^\\s*(?:${variants.map(escapeRegExp).join('|')})\\s*$`, 'i');
  return scope.getByLabel(rx);
}

export async function selectMatching(select: Locator, pattern: RegExp): Promise<void> {
  const options = await select
    .locator('option')
    .evaluateAll((els) =>
      els.map((el) => ({
        value: (el as HTMLOptionElement).value,
        label: (el.textContent ?? '').trim(),
      })),
    );
  const match = options.find((option) => pattern.test(option.label));
  expect(match, `No <option> matching ${pattern} in [${options.map((o) => o.label).join(' | ')}]`).toBeTruthy();
  await select.selectOption(match!.value);
}

export async function expectValidationError(scope: Page | Locator): Promise<void> {
  const alert = scope.locator('[role="alert"]:visible, [data-testid$="-error"]:visible, .lg-error:visible');
  await expect(alert.first()).toBeVisible();
}

export function visibleDialog(page: Page): Locator {
  return page.locator('[role="alertdialog"]:visible, [role="dialog"]:visible, dialog[open]:visible').last();
}

const SUBMIT_LABEL =
  /^(Сохранить|Создать|Сохранить цель|Создать цель|Сохранить сферу|Создать сферу|Добавить задачу|Сохранить задачу|Добавить привычку|Сохранить привычку|Сохранить заметку|Добавить заметку|Импортировать|Заменить данные)$/;

export async function submitDialog(dialog: Locator): Promise<void> {
  await dialog.getByRole('button', { name: SUBMIT_LABEL }).first().click();
}

export async function confirmDelete(page: Page): Promise<void> {
  // Prefer the topmost confirmation alertdialog (a sphere-overlay dialog may stay open underneath).
  const alertDialog = page.locator('[role="alertdialog"]:visible');
  const dialog = (await alertDialog.count()) > 0 ? alertDialog.last() : visibleDialog(page);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: /^Удалить$/ }).click();
  await expect(dialog).toBeHidden();
}

export async function openTab(scope: Page | Locator, name: string): Promise<void> {
  const exact = new RegExp(`^${escapeRegExp(name)}$`);
  const tab = scope.getByRole('tab', { name: exact });
  if ((await tab.count()) > 0) {
    await tab.first().click();
    return;
  }
  await scope.getByRole('button', { name: exact }).first().click();
}

// ---------- galaxy helpers ----------

export async function ensureSphereListVisible(page: Page): Promise<Locator> {
  const list = page.getByTestId('sphere-list');
  if (!(await list.isVisible().catch(() => false))) {
    const toggle = page.getByRole('button', { name: /^Список$/ }).first();
    if ((await toggle.count()) > 0) await toggle.click();
  }
  await expect(list).toBeVisible();
  return list;
}

export function sphereListItem(page: Page, name: string): Locator {
  return page.locator('[data-testid="sphere-list-item"]:visible').filter({ hasText: name });
}

/** Wheel root container (v1.3): accepts `wheel` or legacy `galaxy-map` testid. */
export function wheelRoot(page: Page): Locator {
  return page.locator('[data-testid="wheel"], [data-testid="galaxy-map"]').first();
}

/** Spiral galaxy constellation button (v1.4): data-testid="constellation" with aria-label "Сфера: <name>". */
export function constellation(page: Page, name: string): Locator {
  return page.locator(`[data-testid="constellation"][aria-label="Сфера: ${name}"]`);
}

export async function createSphere(page: Page, name: string, description = ''): Promise<void> {
  await page.getByRole('button', { name: 'Создать сферу' }).first().click();
  const dialog = visibleDialog(page);
  await expect(dialog).toBeVisible();
  await byLabel(dialog, 'Название').fill(name);
  if (description) await byLabel(dialog, 'Описание').fill(description);
  await submitDialog(dialog);
  await expect(dialog).toBeHidden();
}

/** v1.8: sphere panel lives in a modal overlay opened by `sphere-panel-open`. */
export async function openSphereOverlay(page: Page): Promise<Locator> {
  const overlay = page.getByTestId('sphere-overlay');
  if (!(await overlay.isVisible().catch(() => false))) {
    const openButton = page.getByTestId('sphere-panel-open');
    await expect(openButton).toBeVisible();
    await openButton.click();
  }
  await expect(overlay).toBeVisible();
  const panel = page.getByTestId('sphere-panel');
  await expect(panel).toBeVisible();
  return panel;
}

export async function closeSphereOverlay(page: Page): Promise<void> {
  const overlay = page.getByTestId('sphere-overlay');
  if (await overlay.isVisible().catch(() => false)) {
    await page.getByTestId('sphere-overlay-close').click();
    await expect(overlay).toBeHidden();
  }
}

/** Selects the sphere in the list view and opens its sphere-overlay (returns SpherePanel). */
export async function openSphere(page: Page, name: string): Promise<Locator> {
  await closeSphereOverlay(page);
  await ensureSphereListVisible(page);
  const item = sphereListItem(page, name).first();
  await expect(item).toBeVisible();
  await item.click();
  await expect(page.getByTestId('sphere-back')).toBeVisible();
  const panel = await openSphereOverlay(page);
  await expect(panel).toContainText(name);
  return panel;
}

export async function openSphereGoals(page: Page, sphereName: string): Promise<Locator> {
  const panel = await openSphere(page, sphereName);
  await openTab(panel, 'Цели');
  return panel;
}

// ---------- goal / measurement helpers ----------

export function goalItem(page: Page, title: string): Locator {
  return page.getByTestId('goal-item').filter({ hasText: title });
}

export async function ensureGoalDetails(goal: Locator): Promise<Locator> {
  const details = goal.getByTestId('goal-details');
  if (!(await details.isVisible().catch(() => false))) {
    const open = goal.getByTestId('goal-open');
    if ((await open.count()) > 0) await open.first().click();
  }
  await expect(details).toBeVisible();
  return details;
}

export async function addMeasurement(
  goal: Locator,
  value: number,
  date: string,
  comment: string,
): Promise<void> {
  const details = await ensureGoalDetails(goal);
  const form = details.getByTestId('measurement-form');
  await expect(form).toBeVisible();
  await byLabel(form, 'Значение').fill(String(value));
  await byLabel(form, 'Дата измерения', 'Дата').fill(date);
  await byLabel(form, 'Комментарий').fill(comment);
  await form.getByRole('button', { name: /^Добавить измерение$/ }).click();
}

export async function editMeasurement(
  page: Page,
  row: Locator,
  value: number,
  comment: string,
): Promise<void> {
  await row.getByTestId('measurement-edit').click();
  const dialog = page.locator('[role="dialog"]:visible');
  const scope = (await dialog.count()) > 0 ? dialog.last() : row;
  await byLabel(scope, 'Значение').fill(String(value));
  await byLabel(scope, 'Комментарий').fill(comment);
  await scope
    .getByRole('button', { name: /^(Сохранить|Сохранить измерение|Обновить|Обновить измерение)$/ })
    .first()
    .click();
}

export interface GoalInput {
  title: string;
  metric: 'numeric' | 'stages';
  direction?: 'increase' | 'decrease';
  baseline?: number;
  target?: number;
  horizon?: 'Год' | 'Квартал' | 'Месяц' | 'Неделя' | 'День';
  parent?: string;
  startDate?: string;
  targetDate?: string;
  description?: string;
  unit?: string;
  stages?: string[];
}

/** Fill the open goal form dialog (create or edit). Caller opens the dialog. */
export async function fillGoalForm(dialog: Locator, input: GoalInput): Promise<void> {
  await byLabel(dialog, 'Название', 'Название цели').fill(input.title);
  if (input.description) await byLabel(dialog, 'Описание').fill(input.description);
  if (input.metric === 'numeric') {
    await selectMatching(byLabel(dialog, 'Тип метрики'), /Числов|Число/i);
    await selectMatching(byLabel(dialog, 'Направление'), input.direction === 'decrease' ? /Снижен/i : /Рост|Увелич/i);
    if (input.baseline !== undefined) {
      await byLabel(dialog, 'Базовое значение', 'Стартовое значение').fill(String(input.baseline));
    }
    if (input.target !== undefined) {
      await byLabel(dialog, 'Целевое значение').fill(String(input.target));
    }
    if (input.unit) await byLabel(dialog, 'Единица измерения', 'Единица').fill(input.unit);
  } else {
    await selectMatching(byLabel(dialog, 'Тип метрики'), /Этап/i);
    for (const [index, stage] of (input.stages ?? []).entries()) {
      if (index > 0) {
        await dialog.getByRole('button', { name: /Добавить этап/ }).first().click();
      }
      const stageInputs = dialog.getByTestId('stage-title-input');
      await stageInputs.nth(index).fill(stage);
    }
  }
  if (input.horizon) await selectMatching(byLabel(dialog, 'Горизонт'), new RegExp(`^${input.horizon}`, 'i'));
  if (input.parent) await selectMatching(byLabel(dialog, 'Родитель'), new RegExp(escapeRegExp(input.parent)));
  if (input.startDate) await byLabel(dialog, 'Дата начала').fill(input.startDate);
  if (input.targetDate) await byLabel(dialog, 'Целевая дата').fill(input.targetDate);
}

export async function currentGoalDialog(page: Page): Promise<Locator> {
  const testIdForm = page.locator('[data-testid="goal-form"]:visible');
  if ((await testIdForm.count()) > 0) return testIdForm.last();
  return visibleDialog(page);
}

export async function createGoalInPanel(page: Page, panel: Locator, input: GoalInput): Promise<void> {
  await panel.getByRole('button', { name: /Создать цель|Добавить цель/ }).first().click();
  const dialog = await currentGoalDialog(page);
  await expect(dialog).toBeVisible();
  await fillGoalForm(dialog, input);
  await submitDialog(dialog);
  await expect(dialog).toBeHidden();
}

// ---------- task helpers ----------

export function taskItem(page: Page, title: string): Locator {
  return page.locator('[data-testid="task-item"]:visible').filter({ hasText: title });
}

export async function addTask(
  page: Page,
  input: { title: string; date?: string; goal?: string; description?: string },
): Promise<void> {
  const form = page.getByTestId('task-form');
  await expect(form).toBeVisible();
  await byLabel(form, 'Название задачи', 'Название').fill(input.title);
  if (input.description) await byLabel(form, 'Описание').fill(input.description);
  if (input.date) await byLabel(form, 'Дата', 'Дата задачи').fill(input.date);
  if (input.goal) await selectMatching(byLabel(form, 'Цель'), new RegExp(escapeRegExp(input.goal)));
  await form.getByRole('button', { name: /^(Добавить задачу|Добавить|Сохранить)$/ }).first().click();
  await expect(form.getByLabel(/Название задачи|Название/i).first()).toHaveValue('');
}

export async function markTaskDone(task: Locator): Promise<void> {
  const doneButton = task.getByRole('button', { name: /^Выполнено$/ });
  if ((await doneButton.count()) > 0) {
    await doneButton.first().click();
    return;
  }
  await task.getByRole('checkbox', { name: /Выполнено/ }).first().check();
}

export async function cancelTask(task: Locator): Promise<void> {
  await task.getByRole('button', { name: /^Отменить$/ }).first().click();
}

// ---------- habits helpers ----------

export async function setHabitMode(page: Page, label: string): Promise<void> {
  const modes = page.getByTestId('habit-modes');
  const radio = modes.getByRole('radio', { name: label, exact: true });
  if ((await radio.count()) > 0) {
    await radio.first().check();
    return;
  }
  await modes.getByRole('button', { name: label, exact: true }).first().click();
}

export function habitMark(page: Page, habitName: string): Locator {
  return page
    .getByTestId('habit-marks')
    .getByRole('checkbox', { name: new RegExp(escapeRegExp(habitName)) })
    .first();
}

// ---------- notes helpers ----------

export function noteItem(page: Page, title: string): Locator {
  return page.locator('[data-testid="note-item"]:visible').filter({ hasText: title });
}

export async function addNote(
  page: Page,
  input: { title: string; body: string; goal?: string; sphere?: string },
): Promise<void> {
  const form = page.getByTestId('note-form');
  await expect(form).toBeVisible();
  await byLabel(form, 'Заголовок').fill(input.title);
  await byLabel(form, 'Текст').fill(input.body);
  if (input.goal) await selectMatching(byLabel(form, 'Цель'), new RegExp(escapeRegExp(input.goal)));
  if (input.sphere) await selectMatching(byLabel(form, 'Сфера'), new RegExp(escapeRegExp(input.sphere)));
  await form.getByRole('button', { name: /^(Сохранить|Добавить заметку|Добавить)$/ }).first().click();
}
