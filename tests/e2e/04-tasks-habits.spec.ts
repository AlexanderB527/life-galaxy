import { test, expect, type Page } from '@playwright/test';
import {
  addTask,
  byLabel,
  cancelTask,
  clickNav,
  confirmDelete,
  expectNoFatalError,
  habitMark,
  markTaskDone,
  openApp,
  readStore,
  reloadApp,
  screenshot,
  setHabitMode,
  taskItem,
  todayKey,
  visibleDialog,
} from './helpers';

const DAY = '2026-12-15';

async function fillHabitForm(
  page: Page,
  name: string,
  description: string,
  modes: Record<string, boolean>,
): Promise<void> {
  const testIdForm = page.locator('[data-testid="habit-form"]:visible');
  const form = (await testIdForm.count()) > 0 ? testIdForm.last() : visibleDialog(page);
  await expect(form).toBeVisible();
  await byLabel(form, 'Название').fill(name);
  await byLabel(form, 'Описание').fill(description);
  for (const [label, enabled] of Object.entries(modes)) {
    const checkbox = form.getByRole('checkbox', { name: label, exact: true });
    if (enabled) await checkbox.check();
    else await checkbox.uncheck();
  }
  await form.getByRole('button', { name: /^(Сохранить|Добавить привычку|Добавить)$/ }).first().click();
  await expect(form).toBeHidden();
}

async function activeHabitMode(page: Page): Promise<string> {
  const modes = page.getByTestId('habit-modes');
  for (const label of ['Минимальный', 'Стандартный', 'Интенсивный']) {
    const radio = modes.getByRole('radio', { name: label, exact: true });
    if ((await radio.count()) > 0) {
      if (await radio.first().isChecked()) return label;
      continue;
    }
    const button = modes.getByRole('button', { name: label, exact: true }).first();
    if ((await button.getAttribute('aria-pressed')) === 'true' || (await button.getAttribute('aria-selected')) === 'true') {
      return label;
    }
  }
  return '';
}

test.describe('AC4: задачи, статусы, переносы, периоды, привычки', () => {
  test('задача: дата, статусы, отмена вне знаменателя, перенос с историей, reload', async ({ page }, testInfo) => {
    await openApp(page);
    await expectNoFatalError(page);
    await clickNav(page, 'Сегодня', 'today');
    await page.getByTestId('today-date').fill(DAY);

    await addTask(page, { title: 'Задача A — выполнить', date: DAY });
    await addTask(page, { title: 'Задача B — отменить', date: DAY });
    await addTask(page, { title: 'Задача C — перенести', date: DAY });
    await expect(page.locator('[data-testid="task-item"]:visible')).toHaveCount(3);

    const taskA = taskItem(page, 'Задача A — выполнить');
    const taskB = taskItem(page, 'Задача B — отменить');
    const taskC = taskItem(page, 'Задача C — перенести');

    await markTaskDone(taskA);
    await expect(taskA).toHaveAttribute('data-status', 'done');
    await cancelTask(taskB);
    await expect(taskB).toHaveAttribute('data-status', 'cancelled');
    await expect(taskC).toHaveAttribute('data-status', 'planned');

    // A done (1), C planned (1), B cancelled (excluded) → 1/2 = 50% (не 33%)
    const stats = page.getByTestId('task-stats').first();
    await expect(stats).toContainText('50%');
    await expect(stats).not.toContainText('33%');
    await screenshot(page, testInfo, 'today-tasks-statuses');

    await reloadApp(page);
    await expectNoFatalError(page);
    await page.getByTestId('today-date').fill(DAY);
    await expect(taskItem(page, 'Задача A — выполнить')).toHaveAttribute('data-status', 'done');
    await expect(taskItem(page, 'Задача B — отменить')).toHaveAttribute('data-status', 'cancelled');
    await expect(taskItem(page, 'Задача C — перенести')).toHaveAttribute('data-status', 'planned');
    await expect(page.getByTestId('task-stats').first()).toContainText('50%');

    // перенос C на 2026-12-16
    const taskCNow = taskItem(page, 'Задача C — перенести');
    await taskCNow.getByTestId('task-reschedule').click();
    const rescheduleForm = taskCNow.getByTestId('task-reschedule-form');
    await expect(rescheduleForm).toBeVisible();
    await byLabel(rescheduleForm, 'Новая дата').fill('2026-12-16');
    await rescheduleForm.getByTestId('task-reschedule-submit').click();
    await expect(taskItem(page, 'Задача C — перенести')).toHaveCount(0);

    await page.getByTestId('today-date').fill('2026-12-16');
    const movedTask = taskItem(page, 'Задача C — перенести');
    await expect(movedTask).toBeVisible();
    const rescheduleEvent = movedTask
      .locator('[data-testid="task-history-item"][data-event-type="reschedule"]')
      .first();
    await expect(rescheduleEvent).toHaveAttribute('data-from-date', DAY);
    await expect(rescheduleEvent).toHaveAttribute('data-to-date', '2026-12-16');

    // выполненную задачу нельзя переносить; история статуса сохранена
    await page.getByTestId('today-date').fill(DAY);
    const doneTask = taskItem(page, 'Задача A — выполнить');
    await expect(doneTask.getByTestId('task-reschedule')).toBeDisabled();
    const statusEvent = doneTask.locator('[data-testid="task-history-item"][data-event-type="status"]').first();
    await expect(statusEvent).toHaveAttribute('data-event-type', 'status');

    // удаление перенесённой задачи с подтверждением
    await page.getByTestId('today-date').fill('2026-12-16');
    await taskItem(page, 'Задача C — перенести').getByTestId('task-delete').click();
    await confirmDelete(page);
    await expect(taskItem(page, 'Задача C — перенести')).toHaveCount(0);
  });

  test('периоды день/неделя/месяц/квартал используют реальные календарные даты', async ({ page }) => {
    await openApp(page);
    await clickNav(page, 'Сегодня', 'today');
    await page.getByTestId('today-date').fill(DAY);

    // Неделя 2026-12-14..2026-12-20; месяц декабрь 2026; квартал Q4 2026 (окт–дек)
    await addTask(page, { title: 'День задачи QA', date: '2026-12-15' });
    await addTask(page, { title: 'Неделя задачи QA', date: '2026-12-16' });
    await addTask(page, { title: 'Месяц задачи QA', date: '2026-12-05' });
    await addTask(page, { title: 'Квартал задачи QA', date: '2026-11-20' });
    await addTask(page, { title: 'Вне квартала QA', date: '2026-09-10' });

    await page.getByTestId('today-date').fill(DAY);
    const visibleTasks = () => page.locator('[data-testid="task-item"]:visible');
    const expectVisibleTitles = async (titles: string[]) => {
      await expect(visibleTasks()).toHaveCount(titles.length);
      for (const title of titles) {
        await expect(visibleTasks().filter({ hasText: title })).toHaveCount(1);
      }
    };

    await page.getByTestId('period-day').click();
    await expectVisibleTitles(['День задачи QA']);

    await page.getByTestId('period-week').click();
    await expectVisibleTitles(['День задачи QA', 'Неделя задачи QA']);

    await page.getByTestId('period-month').click();
    await expectVisibleTitles(['День задачи QA', 'Неделя задачи QA', 'Месяц задачи QA']);

    await page.getByTestId('period-quarter').click();
    await expectVisibleTitles(['День задачи QA', 'Неделя задачи QA', 'Месяц задачи QA', 'Квартал задачи QA']);
    await expect(visibleTasks().filter({ hasText: 'Вне квартала QA' })).toHaveCount(0);
  });

  test('привычки: режимы, отметки по датам, смена режима не теряет отметки, reload', async ({ page }, testInfo) => {
    await openApp(page);
    await expectNoFatalError(page);
    await clickNav(page, 'Сегодня', 'today');

    const habits = page.getByTestId('habits-section');
    await expect(habits).toBeVisible();
    await habits.getByRole('button', { name: 'Добавить привычку' }).first().click();
    await fillHabitForm(page, 'Зарядка QA', 'Синтетическая привычка 1', {
      Минимальный: true,
      Стандартный: true,
      Интенсивный: false,
    });
    await habits.getByRole('button', { name: 'Добавить привычку' }).first().click();
    await fillHabitForm(page, 'Чтение QA', 'Синтетическая привычка 2', {
      Минимальный: false,
      Стандартный: true,
      Интенсивный: true,
    });

    await page.getByTestId('today-date').fill(DAY);
    await setHabitMode(page, 'Стандартный');
    await expect(habitMark(page, 'Зарядка QA')).toBeVisible();
    await expect(habitMark(page, 'Чтение QA')).toBeVisible();
    await habitMark(page, 'Зарядка QA').check();
    await habitMark(page, 'Чтение QA').check();
    await expect(habitMark(page, 'Зарядка QA')).toBeChecked();
    await expect(habitMark(page, 'Чтение QA')).toBeChecked();

    // минимальный режим: доступна только Зарядка, её отметка сохранена
    await setHabitMode(page, 'Минимальный');
    await expect(page.getByTestId('habit-marks').getByRole('checkbox', { name: /Чтение QA/ })).toHaveCount(0);
    await expect(habitMark(page, 'Зарядка QA')).toBeChecked();

    // возврат в стандартный: обе отметки на месте
    await setHabitMode(page, 'Стандартный');
    await expect(habitMark(page, 'Зарядка QA')).toBeChecked();
    await expect(habitMark(page, 'Чтение QA')).toBeChecked();

    // другой день: отметки независимы; интенсивный режим
    await page.getByTestId('today-date').fill('2026-12-16');
    await expect(habitMark(page, 'Зарядка QA')).not.toBeChecked();
    await expect(habitMark(page, 'Чтение QA')).not.toBeChecked();
    await setHabitMode(page, 'Интенсивный');
    await expect(page.getByTestId('habit-marks').getByRole('checkbox', { name: /Зарядка QA/ })).toHaveCount(0);
    await habitMark(page, 'Чтение QA').check();
    await expect(habitMark(page, 'Чтение QA')).toBeChecked();

    // возврат на 15-е: режим и отметки сохранены
    await page.getByTestId('today-date').fill(DAY);
    expect(await activeHabitMode(page)).toBe('Стандартный');
    await expect(habitMark(page, 'Зарядка QA')).toBeChecked();
    await expect(habitMark(page, 'Чтение QA')).toBeChecked();
    await screenshot(page, testInfo, 'today-habits');

    await reloadApp(page);
    await expectNoFatalError(page);
    await page.getByTestId('today-date').fill(DAY);
    expect(await activeHabitMode(page)).toBe('Стандартный');
    await expect(habitMark(page, 'Зарядка QA')).toBeChecked();
    await expect(habitMark(page, 'Чтение QA')).toBeChecked();

    const habitsRows = await readStore(page, 'habits');
    const idByName = new Map(habitsRows.map((row) => [String(row.name), String(row.id)]));
    const habitDays = await readStore(page, 'habitDays');
    const day15 = habitDays.find((day) => day.date === DAY);
    const day16 = habitDays.find((day) => day.date === '2026-12-16');
    expect(day15, 'habit day 2026-12-15 stored').toBeTruthy();
    expect(day16, 'habit day 2026-12-16 stored').toBeTruthy();
    expect(day15!.mode).toBe('standard');
    expect(day15!.completedHabitIds).toEqual(
      expect.arrayContaining([idByName.get('Зарядка QA'), idByName.get('Чтение QA')]),
    );
    expect(day16!.mode).toBe('intense');
    expect(day16!.completedHabitIds).toEqual(expect.arrayContaining([idByName.get('Чтение QA')]));
  });
});


test('рутина создаёт отдельные задачи, которые можно выполнить или остановить', async ({ page }) => {
  await openApp(page, 'today');
  const form = page.getByTestId('task-form');
  await form.getByLabel('Название задачи').fill('Чтение по расписанию');
  await form.getByText('Повтор и напоминание').click();
  await form.getByLabel('Повторять', { exact: true }).selectOption('daily');
  await form.getByLabel('Повторять до').fill(todayKey(2));
  await form.getByLabel('Напомнить в').fill('08:15');
  await form.getByRole('button', { name: 'Добавить задачу' }).click();
  const task = taskItem(page, 'Чтение по расписанию');
  await expect(task).toContainText('Напоминание: 08:15');
  await expect(task).toContainText('По расписанию');
  await markTaskDone(task);
  const rows = async () => (await readStore(page, 'tasks')).filter((item) => item.title === 'Чтение по расписанию');
  expect((await rows()).map((item) => item.date).sort()).toEqual([todayKey(), todayKey(1), todayKey(2)]);
  await page.getByRole('button', { name: 'Неделя', exact: true }).click();
  await page.goto(`/#/today?date=${todayKey(1)}&period=day`);
  await task.getByRole('button', { name: 'Остановить серию' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Остановить серию' }).click();
  await expect.poll(async () => (await rows()).filter((item) => item.status === 'cancelled')).toHaveLength(2);
  expect((await rows()).find((item) => item.date === todayKey())?.status).toBe('done');
});

test('напоминание видно в приложении, Pomodoro переживает уход со страницы и перезагрузку', async ({ page }) => {
  await openApp(page, 'today');
  await addTask(page, { title: 'Проверить расчёт' });
  const task = taskItem(page, 'Проверить расчёт');
  await task.getByRole('button', { name: 'Pomodoro', exact: true }).click();
  const tools = page.getByRole('region', { name: 'Концентрация и напоминания' });
  await expect(tools).toContainText('Pomodoro · Проверить расчёт');
  await tools.getByRole('button', { name: 'Пауза' }).click();
  const paused = await tools.getByRole('timer').innerText();
  await clickNav(page, 'Итоги', 'results');
  await page.reload();
  await expect(tools.getByRole('timer')).toHaveText(paused);
  await tools.getByRole('button', { name: 'Продолжить' }).click();
  await page.evaluate(() => {
    const key = 'life-galaxy:focus-timer';
    const session = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...session, endsAt: Date.now() - 10 }));
    window.dispatchEvent(new Event('life-galaxy:focus-timer-change'));
  });
  await expect(tools.getByRole('status')).toContainText('Pomodoro завершён');
  await tools.getByRole('button', { name: 'Начать перерыв' }).click();
  await expect(tools).toContainText('Перерыв');
  await tools.getByRole('button', { name: 'Сбросить таймер' }).click();
  expect((await readStore(page, 'tasks')).find((item) => item.title === 'Проверить расчёт')?.status).toBe('planned');

  const due = await page.evaluate(() => {
    const time = new Date(Date.now() - 60_000);
    const pad = (value: number) => String(value).padStart(2, '0');
    return {
      date: `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`,
      time: `${pad(time.getHours())}:${pad(time.getMinutes())}`,
    };
  });
  await page.goto(`/#/today?date=${due.date}`);
  await addTask(page, { title: 'Сверить список', date: due.date });
  const reminder = taskItem(page, 'Сверить список');
  await reminder.getByText('Настроить напоминание').click();
  await reminder.getByLabel('Напомнить в').fill(due.time);
  await reminder.getByRole('button', { name: 'Сохранить время' }).click();
  await expect(tools.getByRole('status')).toContainText('Напоминание о задаче: Сверить список');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
});
