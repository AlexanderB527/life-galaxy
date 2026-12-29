# E2E selector contract (QA → ui-galaxy / ui-daily / release)

Assumed by `tests/e2e/**`. Prefer accessible roles/labels; `data-testid` only where
specified below. Exact Russian labels are listed where tests use them. If the UI cannot
match a selector, tell QA so the test (not the contract silently) is updated.

## Global shell (already implemented in Lead scaffold)

- Hash routes: `#/galaxy`, `#/today`, `#/results`, `#/notes`, `#/settings`.
- `nav[aria-label="Основная навигация"]` (desktop `.desktop-nav` / mobile `.bottom-nav`), links with exact names `Галактика`, `Сегодня`, `Итоги`, `Заметки`; active link has `aria-current="page"`.
- Settings link `a[aria-label="Настройки"]`; active has `aria-current="page"`.
- Each page renders an `<h1>` inside `main#main` with text: `Галактика`, `Сегодня`, `Итоги`, `Заметки`, `Настройки`.
- Skip link is the first focusable element; pressing Enter on it must NOT change the current route (it must only move focus into `main#main`).

## Dialogs / confirmations

- Any modal dialog: `role="dialog"` or `role="alertdialog"`.
- Delete confirmation: confirm button has exact accessible name `Удалить`, cancel button `Отмена`.
- Dismiss on `Escape`.
- Form dialogs: cancel button `Отмена`; submit button one of `Сохранить`, `Создать`, `Добавить <сущность>` (e.g. `Сохранить`, `Создать сферу`, `Добавить задачу`, `Добавить измерение`, `Добавить привычку`).
- Validation / error text inside a form/page: `role="alert"` (or class `.lg-error` / `data-testid="*-error"`).

## Labels (no asterisks/colons inside the label text; use hint text instead)

- Sphere form: `Название`, `Описание`.
- Goal form (`data-testid="goal-form"`): `Название`, `Описание`, `Причина`, `Исходное состояние`, `Целевое состояние`, `Тип метрики`, `Единица измерения`, `Направление`, `Базовое значение`, `Целевое значение`, `Горизонт`, `Родитель`, `Дата начала`, `Целевая дата`, `Статус`.
  - Select labels: metric `Числовая` / `Этапы`; direction `Рост` / `Снижение`; horizon `Глобальная` / `Год` / `Квартал` / `Месяц` / `Неделя` / `День`; parent `Без родителя` + goal titles.
  - Parent `<select>` offers only parents allowed by `validateGoal` (no self/descendants, horizon strictly higher).
  - Stage rows in goal form: `data-testid="stage-title-input"`; add button `Добавить этап`.
- Sphere creation button: `Создать сферу`.
- Goal creation button: `Создать цель` (or `Добавить цель`).
- Measurement form (`data-testid="measurement-form"`): `Значение`, `Дата измерения`, `Комментарий`; submit `Добавить измерение`; edit submit `Сохранить`.
- Task form (`data-testid="task-form"`): `Название задачи`, `Описание`, `Дата` (prefilled with the selected date), `Цель` (select with `Без цели` + goal titles); submit `Добавить задачу`. After a successful save the title input is cleared.
- Task reschedule form (`data-testid="task-reschedule-form"`): date label `Новая дата`; submit button `data-testid="task-reschedule-submit"`.
- Habit form (`data-testid="habit-form"`): `Название`, `Описание`; mode checkboxes labelled `Минимальный`, `Стандартный`, `Интенсивный`; submit `Сохранить` (or `Добавить привычку`).
- Note form (`data-testid="note-form"`): `Заголовок`, `Текст`, `Сфера`, `Цель`; submit `Сохранить` (or `Добавить заметку`).
- Backup import confirmation: `data-testid="backup-import-confirm"`; cancel `Отмена` or `data-testid="backup-import-cancel"`.

## Galaxy / spheres (AC1)

- Map container `data-testid="galaxy-map"`; each sphere is a button/element with role `button` inside the map whose accessible name contains the sphere name (e.g. `aria-label="Сфера: Карьера"`).
- View toggle buttons `Карта` and `Список` (accessible names). Sphere list `data-testid="sphere-list"` with items `data-testid="sphere-list-item"` (visible ones; each item is a button/link whose accessible name/text contains the sphere name), `data-archived="false" | "true"`.
- Active list excludes archived spheres; archived sphere is reachable via `data-testid="sphere-archived-toggle"` and then `sphere-list-item[data-archived="true"]`.
- Sphere panel: `data-testid="sphere-panel"` with the sphere name; back button `data-testid="sphere-back"` (accessible name contains `Галактика`); tabs with role `tab` named `Цели`, `Задачи`, `Итоги`, `Заметки`.
- Panel actions (buttons): `Редактировать`, `Архивировать` (active) / `Восстановить` (archived), `Удалить`.
- Delete confirm dialog mentions the related data (text matches `/цел|задач|измерен/i`).

## Goals / measurements (AC2, AC3)

- Goal cards: `data-testid="goal-item"` with `data-goal-id`, text includes goal title; inside:
  - `data-testid="goal-progress"` — contains `50%`, `25%`, `100%`, or `нет данных`; never `NaN`/`Infinity`.
  - overachieved goal: card text contains `перевыполнена`.
  - `data-testid="goal-edit"` (opens edit form), `data-testid="goal-delete"`, optional `data-testid="goal-open"` (expands details; if details are open by default that is also fine).
  - `data-testid="goal-details"` — visible (directly or after `goal-open`), contains measurement form/history and stage list.
- Measurement form `data-testid="measurement-form"`; history `data-testid="measurement-history"` with rows `data-testid="measurement-row"` (text includes value, unit, comment); row actions `data-testid="measurement-edit"` (opens prefilled edit form in place or dialog) and `data-testid="measurement-delete"` (confirm `Удалить`). Empty history shows `нет данных`.
- Stage goals: stage rows `data-testid="stage-row"` (text includes stage title) with a checkbox (`role=checkbox`, name/aria-label includes stage title). Toggling a stage persists immediately (via store) and updates `goal-progress` to `0%` / `50%` / `100%`.

## Today / tasks / habits (AC4)

- Date picker `data-testid="today-date"` (`input[type="date"]`).
- Period buttons `data-testid="period-day"`, `period-week`, `period-month`, `period-quarter`; active has `aria-pressed="true"` or `aria-selected="true"`.
- Task cards `data-testid="task-item"` with `data-task-id`, `data-status="planned|done|cancelled"`; text includes title and the linked goal title when set.
  - Status buttons inside card: `Выполнено` (to done), `Отменить` (to cancelled), `Вернуть в план` (to planned). Done state may hide `Выполнено`; tests look for `Вернуть в план` and `Отменить` when relevant.
  - Reschedule: `data-testid="task-reschedule"` toggles `data-testid="task-reschedule-form"`; must be disabled (`disabled`) when `data-status="done"`; submit `data-testid="task-reschedule-submit"`.
  - History inside card: `data-testid="task-history"` with items `data-testid="task-history-item"`; reschedule items carry `data-event-type="reschedule"`, `data-from-date="YYYY-MM-DD"`, `data-to-date="YYYY-MM-DD"`; status items carry `data-event-type="status"` (and text). Items may be in a `<details>`; attributes are asserted.
  - Delete `data-testid="task-delete"` + confirm `Удалить`.
- Stats `data-testid="task-stats"` — text with done/active counts and percent (`50%`), or `нет данных` when no active tasks; cancelled tasks never in denominator.
- Period views reuse `data-testid="task-item"` and show only tasks in the selected day / week (Mon–Sun) / month / calendar quarter.
- Habits section `data-testid="habits-section"`; add button `Добавить привычку`.
  - Day mode controls container `data-testid="habit-modes"` with radio or button controls named exactly `Минимальный`, `Стандартный`, `Интенсивный`.
  - Marks container `data-testid="habit-marks"` renders ONLY applicable habits for the selected date's mode; each mark is `role=checkbox` whose accessible name includes the habit name; marks persist per date and survive mode switches.

## Notes (AC5)

- Form `data-testid="note-form"`; cards `data-testid="note-item"` (text includes title, body as plain text, linked sphere/goal name when set).
- Card buttons `data-testid="note-edit"`, `data-testid="note-delete"` (confirm `Удалить`).
- Search input `data-testid="notes-search"` (filters by title/body, case-insensitive; empty query shows all).
- HTML in title/body is rendered as text (no injected elements / script execution).

## Settings / backup / updates (AC6, AC10/11)

- App version `data-testid="app-version"` (semver text; `update-current-version` inside UpdatePanel is also accepted).
- Export button `data-testid="backup-export"` triggers a JSON download (`life-galaxy-backup`, `schemaVersion: 1`).
- Import file input `data-testid="backup-import-input"`; after a valid file is chosen, a confirmation with `data-testid="backup-import-confirm"` becomes visible; cancel via `Отмена` or `data-testid="backup-import-cancel"`.
- Import error/success feedback: `data-testid="backup-status"` and/or `role="alert"`; error must keep existing data.
- Update panel: heading `Обновления`; button `Проверить обновления`; status `data-testid="update-status"`. In browser/PWA clicking shows a message containing `Android` (updates only in Android app) and makes no network request.

## Results (quarterly review)

- `data-testid="review-tasks"` contains task stats (`data-testid="task-stats"`) for the selected quarter.
- `data-testid="review-goals"` lists goals with `data-testid="goal-progress"`.
- Fresh profile shows `нет данных` empty states; never a fake "успешность жизни" percent.

## Веб-портал v1.2 (added in 12–15 web portal tests)

- **Galaxy deep links / history**: `#/galaxy?sphere=<id>&goal=<id>`.
  - Selecting a sphere pushes `#/galaxy?sphere=<id>`; browser Back returns to `#/galaxy` (map, panel closed), Forward reopens it.
  - Direct load with valid `sphere`+`goal` opens `sphere-panel` and marks that goal `data-selected="true"` with `goal-details` visible.
  - Invalid `sphere`/`goal` fall back to map (or the valid sphere with goal unselected) and clean the URL via `replaceState`; no page errors.
  - Optional `sphere-copy-link` button in `sphere-panel`.
- **Today deep links / history**: `#/today?date=YYYY-MM-DD&period=day|week|month|quarter`.
  - Direct load sets `today-date` value and active period (`aria-pressed="true"` on `period-*`).
  - Changing date/period updates the hash query with `pushState`; browser Back/Forward restores previous date/period.
  - Invalid/missing date → today; invalid/missing period → `day` (independently).
- **Settings web portal block**:
  - `data-testid="web-portal-info"` explains: data stored locally in this browser (IndexedDB), no sync between devices/browsers, transfer via backup export/import, PWA install hint.
  - `data-testid="storage-usage"` shows usage/quota or fallback; `data-testid="storage-persist"` rendered when `navigator.storage.persist` is supported; clicking it updates `data-testid="storage-status"` (`role="status"` or `"alert"`).
- **Same-browser tab sync**: two pages in the same browser context share IndexedDB; mutations/import/cascades broadcast on `BroadcastChannel('life-galaxy-data')` and the other tab reloads its snapshot without a page reload.
- **GitHub Pages subpath**: build with `APP_BASE=/life-galaxy/`; all local `src`/`href` under `/life-galaxy/`, manifest `start_url`/`scope` `/life-galaxy/`, icon URLs under `/life-galaxy/`, SW at `/life-galaxy/sw.js` scope `/life-galaxy/`, navigateFallback `/life-galaxy/index.html`; root build (`APP_BASE` unset/`/`) unchanged.
- **Pages workflow**: `.github/workflows/pages.yml` builds with `APP_BASE: /life-galaxy/` on `main`/`workflow_dispatch` and deploys via `actions/deploy-pages`.

## Колесо сфер жизни v1.3 (added in 01/08/12/16 wheel tests)

- **Default Galaxy view = wheel**: root `data-testid="galaxy-map"` (accepted alias `data-testid="wheel"`), 8 active sectors as
  `data-testid="wheel-segment"` with `data-sphere-id`, `aria-label="Сфера: <name>"`, `aria-pressed="true|false"`, `role="button"`,
  keyboard Enter/Space selects. No sidebar: `main aside` absent; `data-testid="sphere-list"` hidden/absent in wheel view.
- **Start spheres (fresh profile)**: order clockwise from top = Здоровье, Финансы, Карьера, Личностный рост, Духовность, Отдых,
  Отношения, Семья; names/descriptions/colors per `docs/CONTRACTS.md` v1.3; `data-testid="wheel-callout"` boxes around the wheel
  show name + description (also compact on mobile 390, no horizontal overflow).
- **View toggle**: buttons `Колесо` (default) / `Список`; full-page list view shows `data-testid="sphere-list"` with
  `sphere-list-item` (`data-archived`), `sphere-archived-toggle` in list view only; clicking a `sphere-list-item` opens
  `sphere-panel` with tabs `Цели`/`Задачи`/`Итоги`/`Заметки` and actions `Редактировать`/`Архивировать`/`Восстановить`/`Удалить`/`Скопировать ссылку`.
  Existing `sphere-panel`, `sphere-back`, tabs, goal/measurement selectors remain unchanged.
- **Quick task from wheel/panel**: button `data-testid="wheel-task-add"` («Поставить задачу») → modal form
  `data-testid="quick-task-form"` with labels `Название задачи`, `Дата` (default today), `Цель` (`Без цели` + goals of the selected
  sphere only); submit `Добавить задачу`, cancel `Отмена`; validation error `role="alert"`; on success dialog closes, stays on wheel,
  status `role="status"` and Tasks tab update; saved Task has `sphereId` = selected sphere id, `goalId` = chosen goal or null,
  `date`, `status='planned'`.
- **Today task cards**: tasks with `sphereId` display the sphere name (e.g. `Здоровье`) even without a goal; tasks created in Today
  with a selected goal get `sphereId` of that goal's sphere; cards with a goal show goal title too.
- **Deep links**: `#/galaxy?sphere=<id>&goal=<id>` unchanged; Back from sphere selection returns to `#/galaxy` wheel view;
  invalid ids cleaned via replaceState.
