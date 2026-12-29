import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  addNote,
  assertLocalNetworkOnly,
  clickNav,
  clickSettings,
  expectNoFatalError,
  expectNoHorizontalOverflow,
  monitorNetwork,
  noteItem,
  openApp,
  readStore,
  screenshot,
} from './helpers';

interface MockAgentState {
  fileName: string;
  content: string;
  writes: number;
  pickerCalls: number;
}

interface BackupEnvelope {
  format: string;
  schemaVersion: number;
  exportedAt: string;
  data: Record<string, Array<Record<string, unknown>>>;
}

/** Installs a fake File System Access picker + in-memory file handle before the app loads. */
async function installPickerMock(
  page: Page,
  initial: { fileName?: string; content?: string } = {},
): Promise<void> {
  await page.addInitScript(
    ({ fileName, content }) => {
      const state: MockAgentState = {
        fileName,
        content,
        writes: 0,
        pickerCalls: 0,
      };
      (window as unknown as { __agentMock: MockAgentState }).__agentMock = state;
      (window as unknown as { showOpenFilePicker: unknown }).showOpenFilePicker = async () => {
        state.pickerCalls += 1;
        return [
          {
            kind: 'file',
            name: state.fileName,
            getFile: async () => ({
              name: state.fileName,
              text: async () => state.content,
            }),
            createWritable: async () => ({
              write: async (data: unknown) => {
                state.content = typeof data === 'string' ? data : String(data);
                state.writes += 1;
              },
              close: async () => undefined,
            }),
            queryPermission: async () => 'granted',
            requestPermission: async () => 'granted',
          },
        ];
      };
    },
    { fileName: initial.fileName ?? 'agent-data.json', content: initial.content ?? '' },
  );
}

async function getAgentFileContent(page: Page): Promise<string> {
  return page.evaluate(
    () => (window as unknown as { __agentMock: MockAgentState }).__agentMock.content,
  );
}

async function setAgentFileContent(page: Page, content: string): Promise<void> {
  await page.evaluate((text) => {
    (window as unknown as { __agentMock: MockAgentState }).__agentMock.content = text;
  }, content);
}

async function getAgentWrites(page: Page): Promise<number> {
  return page.evaluate(
    () => (window as unknown as { __agentMock: MockAgentState }).__agentMock.writes,
  );
}

async function getPickerCalls(page: Page): Promise<number> {
  return page.evaluate(
    () => (window as unknown as { __agentMock: MockAgentState }).__agentMock.pickerCalls,
  );
}

/** Adds a new valid note to a backup JSON string (uses an existing note as a shape template). */
function addNoteToBackup(jsonText: string, title: string, body: string): string {
  const backup = JSON.parse(jsonText) as BackupEnvelope;
  const template = backup.data.notes?.[0] ?? {};
  const now = new Date().toISOString();
  backup.data.notes = [
    ...(backup.data.notes ?? []),
    {
      id: randomUUID(),
      title,
      body,
      sphereId: template.sphereId ?? null,
      goalId: template.goalId ?? null,
      createdAt: now,
      updatedAt: now,
    },
  ];
  backup.exportedAt = now;
  return JSON.stringify(backup, null, 2);
}

async function exportBackup(page: Page): Promise<BackupEnvelope> {
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('backup-export').click();
  const download = await downloadPromise;
  const filePath = await download.path();
  expect(filePath, 'download path').toBeTruthy();
  return JSON.parse(readFileSync(filePath!, 'utf8')) as BackupEnvelope;
}

test.describe('v2.0: Настройки → AI-агенты и живой файл-мост', () => {
  test('секция AI-агенты: MCP/локальность, fallback экспорт/импорт, без showOpenFilePicker — подключение недоступно', async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'showOpenFilePicker', {
        value: undefined,
        configurable: true,
        writable: true,
      });
    });
    const network = monitorNetwork(page);
    await openApp(page, 'settings');
    await expectNoFatalError(page);

    const section = page.getByTestId('ai-agents-section');
    await expect(section).toBeVisible();
    await expect(section.getByRole('heading', { name: 'AI-агенты' })).toBeVisible();

    const text = await section.innerText();
    expect(text, 'упоминает MCP').toMatch(/MCP/);
    expect(text, 'команда MCP npm run mcp').toContain('npm run mcp');
    expect(text, 'путь файла данных по умолчанию').toContain('data/life-galaxy.json');
    expect(text, 'переменная LIFE_GALAXY_DATA').toContain('LIFE_GALAXY_DATA');
    expect(text, 'локальность без облака/сети').toMatch(/локальн/i);
    expect(text, 'ничего не отправляется в интернет').toMatch(/не отправляется|без облака|не синхронизируется/i);
    expect(text, 'без NaN/undefined').not.toMatch(/NaN|undefined/);

    // fallback на существующие экспорт/импорт JSON
    await expect(page.getByTestId('backup-export')).toBeVisible();
    await expect(page.getByTestId('backup-import-input')).toHaveCount(1);

    // без showOpenFilePicker: кнопка disabled/скрыта + пояснение
    const connect = page.getByTestId('agent-file-connect');
    if ((await connect.count()) > 0) {
      await expect(connect).toBeDisabled();
    }
    const unsupported = page.getByTestId('agent-bridge-unsupported');
    await expect(unsupported).toBeVisible();
    await expect(unsupported).toContainText(/Chrome\/Edge/);
    await expect(unsupported).toContainText(/Android/i);
    await expect(unsupported).toContainText(/экспорт\/импорт|экспорт и импорт/i);

    const status = page.getByTestId('agent-bridge-status');
    await expect(status).toBeVisible();
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toContainText('не подключён');
    await expect(page.getByTestId('agent-file-disconnect')).toHaveCount(0);

    await section.scrollIntoViewIfNeeded();
    await expectNoHorizontalOverflow(page, 'ai-agents unsupported');
    await screenshot(page, testInfo, 'ai-agents-section');
    assertLocalNetworkOnly(network);
  });

  test('живой мост с mock picker: пустой файл, локальная запись, внешнее изменение агентом, невалидный JSON, отключение', async ({ page }) => {
    test.setTimeout(90_000);
    await installPickerMock(page, { content: '' });
    const network = monitorNetwork(page);
    await openApp(page, 'settings');
    await expectNoFatalError(page);

    const section = page.getByTestId('ai-agents-section');
    const connect = page.getByTestId('agent-file-connect');
    const status = page.getByTestId('agent-bridge-status');
    await expect(section).toBeVisible();
    await expect(connect).toBeEnabled();
    await expect(page.getByTestId('agent-bridge-unsupported')).toHaveCount(0);

    // 1. Подключение пустого файла → записывается текущий бэкап (6 стартовых сфер)
    await connect.click();
    await expect(connect).toBeDisabled();
    await expect(page.getByTestId('agent-file-disconnect')).toBeVisible();
    await expect(status).toHaveText(/Файл подключён: agent-data\.json · синхронизировано/);
    expect(await getPickerCalls(page)).toBe(1);
    await expect
      .poll(
        async () => {
          try {
            const parsed = JSON.parse(await getAgentFileContent(page)) as BackupEnvelope;
            return {
              format: parsed.format,
              schemaVersion: parsed.schemaVersion,
              spheres: parsed.data.spheres.map((row) => String(row.name)).sort(),
            };
          } catch {
            return null;
          }
        },
        { timeout: 10_000 },
      )
      .toEqual({
        format: 'life-galaxy-backup',
        schemaVersion: 1,
        spheres: ['Здоровье', 'Карьера и финансы', 'Личностный рост', 'Отдых', 'Отношения', 'Семья'].sort(),
      });
    const writesAfterConnect = await getAgentWrites(page);
    expect(writesAfterConnect).toBe(1);

    // 2. Локальное изменение (новая заметка) → через debounce пишется в файл
    await clickNav(page, 'Заметки', 'notes');
    await addNote(page, { title: 'Локальная заметка QA', body: 'Записана в файл агентом-мостом' });
    await expect(noteItem(page, 'Локальная заметка QA')).toBeVisible();
    await expect
      .poll(
        async () => {
          try {
            const parsed = JSON.parse(await getAgentFileContent(page)) as BackupEnvelope;
            return parsed.data.notes.map((row) => row.title);
          } catch {
            return [];
          }
        },
        { timeout: 10_000 },
      )
      .toContain('Локальная заметка QA');

    // 3. Внешнее валидное изменение «агентом» → приложение подхватывает по poll и показывает
    const withAgentNote = addNoteToBackup(
      await getAgentFileContent(page),
      'Заметка от агента QA',
      'Добавлена внешним агентом в JSON-файл',
    );
    await setAgentFileContent(page, withAgentNote);
    await expect(noteItem(page, 'Заметка от агента QA')).toBeVisible({ timeout: 10_000 });
    await expect(noteItem(page, 'Локальная заметка QA')).toBeVisible();
    await expect
      .poll(async () => (await readStore(page, 'notes')).map((row) => row.title), { timeout: 10_000 })
      .toContain('Заметка от агента QA');

    await clickSettings(page);
    await expect(status).toContainText('Изменения из файла загружены: agent-data.json');
    await expect(status).toContainText('Файл подключён: agent-data.json');
    await expect(page.getByTestId('agent-bridge-status')).toHaveAttribute('role', 'status');
    // Нет цикла запись↔чтение: после возможной однократной нормализующей записи файл и счётчик записей стабильны.
    await page.waitForTimeout(900);
    const settledContent = await getAgentFileContent(page);
    const settledWrites = await getAgentWrites(page);
    expect(settledWrites).toBeLessThanOrEqual(writesAfterConnect + 2);
    expect(JSON.parse(settledContent).data.notes.map((n: { title: string }) => n.title)).toContain(
      'Заметка от агента QA',
    );
    await page.waitForTimeout(1800);
    expect(await getAgentFileContent(page), 'no repeated write loop after import').toBe(settledContent);
    expect(await getAgentWrites(page)).toBe(settledWrites);

    // 4. Внешний невалидный JSON → role=alert, данные приложения и файл не изменены
    const notesBeforeInvalid = await readStore(page, 'notes');
    const invalidContent = '{"format":"life-galaxy-backup","data":';
    await setAgentFileContent(page, invalidContent);
    await expect(status).toHaveAttribute('role', 'alert', { timeout: 10_000 });
    await expect(status).toContainText('некорректные данные');
    await expect(status).toContainText('не изменены');
    await expect(status).toContainText('файл не перезаписан');
    await page.waitForTimeout(2200);
    expect(await getAgentFileContent(page), 'invalid external file is not overwritten').toBe(invalidContent);
    expect((await readStore(page, 'notes')).length, 'app data unchanged by invalid file').toBe(notesBeforeInvalid.length);

    // локальное изменение при невалидном файле не перезаписывает файл
    await clickNav(page, 'Заметки', 'notes');
    await addNote(page, { title: 'Заметка при ошибке QA', body: 'Локальное изменение во время ошибки файла' });
    await expect(noteItem(page, 'Заметка при ошибке QA')).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await getAgentFileContent(page), 'file still not overwritten while invalid').toBe(invalidContent);

    // 5. Отключение останавливает синхронизацию в обе стороны
    await clickSettings(page);
    await expect(status).toHaveAttribute('role', 'alert');
    await page.getByTestId('agent-file-disconnect').click();
    await expect(status).toContainText('Файл агента отключён');
    await expect(status).toHaveAttribute('role', 'status');
    await expect(connect).toBeEnabled();
    await expect(page.getByTestId('agent-file-disconnect')).toHaveCount(0);

    const afterDisconnect = addNoteToBackup(withAgentNote, 'Заметка после отключения QA', 'Не должна попасть в приложение');
    await setAgentFileContent(page, afterDisconnect);
    await clickNav(page, 'Заметки', 'notes');
    await addNote(page, { title: 'Заметка после отключения локальная', body: 'Не должна попасть в файл' });
    await expect(noteItem(page, 'Заметка после отключения локальная')).toBeVisible();
    await page.waitForTimeout(2200);
    expect(await getAgentFileContent(page), 'disconnected: external valid file ignored and not overwritten').toBe(afterDisconnect);
    const finalTitles = (await readStore(page, 'notes')).map((row) => row.title);
    expect(finalTitles).toContain('Заметка после отключения локальная');
    expect(finalTitles).not.toContain('Заметка после отключения QA');
    assertLocalNetworkOnly(network);
  });

  test('подключение существующего валидного файла: отмена не меняет данные, подтверждение загружает файл; скриншот подключённого моста', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await installPickerMock(page, { content: '' });
    const network = monitorNetwork(page);
    await openApp(page, 'notes');
    await expectNoFatalError(page);
    await addNote(page, { title: 'Исходная заметка QA', body: 'Будет заменена файлом агента' });
    await expect(noteItem(page, 'Исходная заметка QA')).toBeVisible();
    await clickSettings(page);

    const backup = await exportBackup(page);
    expect(backup.data.notes.map((row) => row.title)).toEqual(['Исходная заметка QA']);
    // Файл агента содержит только свою заметку (без «Исходная заметка QA») → подтверждение заменяет данные.
    const now = new Date().toISOString();
    backup.data.notes = [
      {
        id: randomUUID(),
        title: 'Заметка из файла QA',
        body: 'Загружена из файла агента',
        sphereId: null,
        goalId: null,
        createdAt: now,
        updatedAt: now,
      },
    ];
    backup.exportedAt = now;
    const fileJson = JSON.stringify(backup, null, 2);
    await setAgentFileContent(page, fileJson);

    const connect = page.getByTestId('agent-file-connect');
    const status = page.getByTestId('agent-bridge-status');
    const confirm = page.getByTestId('agent-file-confirm');

    // Отмена подтверждения: данные браузера и файл не меняются, подключения нет
    await connect.click();
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('Загрузить данные из файла?');
    await expect(confirm).toContainText('agent-data.json');
    await page.getByTestId('agent-file-confirm-no').click();
    await expect(confirm).toBeHidden();
    await expect(status).toContainText('отменена');
    await expect(status).toHaveAttribute('role', 'status');
    expect((await readStore(page, 'notes')).map((row) => row.title)).toEqual(['Исходная заметка QA']);
    await expect(connect).toBeEnabled();
    await expect(page.getByTestId('agent-file-disconnect')).toHaveCount(0);
    expect(await getAgentFileContent(page), 'cancelled connect leaves file untouched').toBe(fileJson);

    // Подтверждение: данные заменяются данными из файла, мост подключён
    await connect.click();
    await expect(confirm).toBeVisible();
    await page.getByTestId('agent-file-confirm-yes').click();
    await expect(confirm).toBeHidden();
    await expect(status).toContainText('Загружено из файла: agent-data.json');
    await expect(status).toContainText('Файл подключён: agent-data.json');
    await expect(status).toHaveAttribute('role', 'status');
    await expect(page.getByTestId('agent-file-disconnect')).toBeVisible();
    await expect
      .poll(async () => (await readStore(page, 'notes')).map((row) => row.title), { timeout: 10_000 })
      .toEqual(['Заметка из файла QA']);
    await expect(page.getByTestId('agent-file-connect')).toBeDisabled();

    await clickNav(page, 'Заметки', 'notes');
    await expect(noteItem(page, 'Заметка из файла QA')).toBeVisible();
    await expect(noteItem(page, 'Исходная заметка QA')).toHaveCount(0);

    await clickSettings(page);
    const section = page.getByTestId('ai-agents-section');
    await expect(section).toBeVisible();
    await expect(status).toContainText('Файл подключён: agent-data.json · синхронизировано');
    await section.scrollIntoViewIfNeeded();
    await expectNoHorizontalOverflow(page, 'ai-agents connected');
    await screenshot(page, testInfo, 'ai-agents-connected');
    assertLocalNetworkOnly(network);
  });
});
