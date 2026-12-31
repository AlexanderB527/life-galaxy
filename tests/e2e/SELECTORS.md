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
  - Parent `<select>` offers only parents allowed by `validateGoal` (no self/descendants, independent of horizon).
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

## Колесо сфер жизни v1.3 (historical, superseded by v1.4/v1.5/v1.6)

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

## Спиральная галактика и созвездия v1.4 (historical; superseded by v1.5/v1.6: 6 spheres, no callouts, backdrop + node creation)

- **Default Galaxy view = spiral** (`data-testid="galaxy-map"` wrapper + SVG `data-testid="spiral-galaxy"`): star field,
  glowing core with the «Агент» button («Моя жизнь») opening the planner chat, spiral arms, 6 default sphere constellations on the arms. No pie `wheel-segment`
  elements; no `main aside`/`.galaxy-side`; `data-testid="sphere-list"` hidden/absent in galaxy view. View toggle buttons
  `Галактика` (default, `aria-pressed="true"`) / `Список` (full-page `sphere-list` + `sphere-archived-toggle`; spiral hidden).
- **Constellations**: `data-testid="constellation"`, `data-sphere-id`, `role="button"`, `aria-label="Сфера: <name>"`,
  `aria-pressed`, keyboard Enter/Space, `.constellation-label` text with sphere name. Order follows sphere sort order
  (Здоровье → … → Семья), each has a distinct `transform` on the spiral.
  - Original designs 0–6 restored unchanged: `path.constellation-path` `d` equals the original git `0f321d6` pattern
    strings (`tests/e2e/fixtures/original-constellations.ts`, `spiralGeometry.ts`); pattern 7 (`Семья`) is a compatible
    8th design (unique, not equal to 0–6).
- **Descriptions**: 8 `data-testid="sphere-callout"` buttons (`aria-label="Описание сферы: <name>"`, `aria-pressed`)
  with inner `data-testid="wheel-callout"` containing name + description; grid below spiral on mobile, legend around/below
  on desktop; all visible without horizontal overflow. Clicking a callout selects the sphere too.
- **Selection & zoom**:
  - Clicking a constellation (or callout) pushes `#/galaxy?sphere=<id>` and zooms the SVG layer `.spiral-zoom-layer`
    (has `data-zoom-scale` and inline `transform`) to the selected system; `sphere-panel` opens with tabs
    Цели/Задачи/Итоги/Заметки and actions (Поставить задачу / Редактировать / Архивировать|Восстановить / Удалить / Скопировать ссылку).
  - `data-testid="constellation-root-star"` (root star, `data-sphere-id`, `aria-label="Ядро созвездия: <name>"`).
  - `data-testid="goal-star"` per goal of the sphere: `data-goal-id`, `data-selected`, `role="button"`, `tabIndex=0`,
    `aria-label="Цель: <title>"`, `aria-pressed`; click/Enter pushes `goal=<id>` and selects the goal (panel goal card
    `data-selected="true"`, `goal-details` visible).
  - `data-testid="goal-branch"` lines only for real edges: `data-from-id="root"`/parent goal id, `data-to-id` child goal id;
    top-level goals connect to `root`, children to their parent goal (no fake edges).
  - `data-testid="constellation-empty-hint"` text `Поставить цель` for a sphere with no goals (root star only, 0 goal-stars/branches).
  - Zoom is computed from the bounding box of root + all goal stars/labels (every star fits inside `galaxy-map` on
    1440×900 and 390×844); adding a child goal changes the zoom transform and decreases scale so all stars stay visible.
  - Browser Back from a zoomed constellation returns to the spiral (`#/galaxy`, panel/root/goal stars gone, constellations unpressed);
    Forward reopens it. Invalid sphere/goal ids fall back to spiral (or sphere with goal dropped) and are cleaned via replaceState.
- **Task cards / quick task**: quick task selectors unchanged (`wheel-task-add` → dialog/form `quick-task-form`, labels
  `Название задачи`/`Дата`/`Цель`, submit `Добавить задачу`, cancel `Отмена`, Escape, errors `role="alert"`, success
  `role="status"`/Задачи tab; Task with `sphereId` of selected sphere). Today task cards show sphere names.

## Спираль 6 сфер и узлы-цели v1.5/v1.6 (current; added in 01/08/17/18 and updated 03/05/06/11/12/16)

### v1.5 defaults + spiral arms

- **Fresh profile**: 6 spheres in order: Здоровье (#1FAF5B, pattern 0, «Энергия, самочувствие, оздоровление»),
  Карьера и финансы (#F51B23, pattern 2, «Навыки, место работы, карьерный рост, доходы, расходы, активы, пассивы»),
  Личностный рост (#8FD94F, pattern 3), Отдых (#CBC3A4, pattern 5), Отношения (#B0127A, pattern 6),
  Семья (#F2E735, pattern 7). No `Финансы` / `Духовность` spheres.
- **Spiral arms**: `data-testid="spiral-arm"` (SVG path) count == active spheres count, each with `data-sphere-id`,
  `data-x`, `data-y` equal to its constellation node center; last `L x y` of path `d` equals `constellation[data-x]`/`data-y`
  (2-decimal equality). Nodes are evenly spread on circle R≈215 around center (360,330), starting at top (-90°), step 360/N.
- **Constellations**: `data-testid="constellation"` with `data-sphere-id`, `data-x`, `data-y`, `data-pattern-index`,
  `aria-label="Сфера: <name>"`, `aria-pressed`, `aria-description="<sphere description>"`, `<title>` with name — description;
  inner `data-testid="constellation-pattern"` (`data-pattern-index`) contains `path.constellation-path` (original `d` for
  patterns 0–6 from `fixtures/original-constellations.ts`; pattern 7 unique compatible 8th design) and original star circles;
  label `data-testid="constellation-label"`. Unselected nodes show pattern inside node; selected node shows it inside backdrop.
- **View toggle**: `Галактика` (default, `aria-pressed`) / `Список` (full-page list + archive) unchanged; no `aside`/sidebar.
- **No description cards (v1.6)**: `data-testid="sphere-callout"` and `data-testid="wheel-callout"` must be absent (count 0)
  on spiral, zoom and list views; sphere description is available via node `aria-description`/`title` and in `sphere-panel`.

### v1.6 zoom backdrop + goal/subgoal creation

- **Backdrop**: when a sphere is selected (zoomed), exactly one `data-testid="constellation-backdrop"` (`aria-hidden="true"`,
  `opacity="0.28"` ≤ 0.35) renders the preserved selected pattern (`[data-testid="constellation-pattern"] path.constellation-path`)
  and precedes `constellation-root-star` and all `goal-star` elements in DOM paint order; root/goal stars/branches are on top.
- **Add buttons** inside `.spiral-node-actions` overlay (visible while a constellation is selected; real `<button>`, ≥44×44 CSS px,
  keyboard focus + Enter/Space, no pairwise overlap on 1440 and 390):
  - `data-testid="root-add-goal"` — `aria-label="Создать цель"` (label «Создать цель»), opens root goal dialog.
  - `data-testid="goal-add-subgoal"` with `data-goal-id="<goalId>"` and `aria-label="Создать подцель: <title>"` next to each goal
    star for up to four goals, including horizon `day`. For larger constellations use «+ Подцель» in the goal form.
  - While zoomed in, only the selected `constellation` and its `goal-star` / `goal-branch` elements remain. The main map's
    `constellation-star` and `constellation-branch` return on `sphere-back`.
- **Dialog**: `role="dialog"` + `data-testid="node-goal-form"`; labels `Название` (required, trimmed non-empty) and `Описание`
  (optional); context block `data-testid="node-goal-context"` shows `Сфера`, `Родитель` (title or `корневая цель созвездия`),
  `Горизонт` (`Квартал`/`Месяц`/`Неделя`/`День`); submit button `Создать`, cancel `Отмена`, Escape closes without creation;
  empty title → `role="alert"` inside form, no goal created, dialog stays open.
- **Created goals** (IndexedDB via store): `sphereId` = selected sphere, `parentId` = null (root) or parent goal id,
  `horizon` = `quarter` for root / next horizon after parent (`quarter→month→week→day`), `metricType='stages'`, `stages=[]`,
  `status='active'`, `description` from field, dates/baseline/target null. After success dialog closes; new `goal-star`
  (`data-goal-id`, `aria-label="Цель: <title>"`, `data-selected="true"`) appears immediately with `goal-branch`
  (`data-from-id="root"`/parent id, `data-to-id` new id), URL hash updates to `?goal=<newId>`, zoom refits (transform/scale
  adapts, all stars stay inside `galaxy-map` bounds), panel shows the new goal. Chain root→A(quarter)→B(month)→C(week)→D(day)
  is supported; D has no `goal-add-subgoal`. Reload preserves stars, branches, selection, backdrop.

### v1.7 map goal stars + goal popover (historical; popover removed in v1.8)

- **Main map without zoom** (`spiral-galaxy`): for each active sphere with non-archived goals, all goals are rendered as
  `data-testid="constellation-star"` elements (`data-goal-id`, `data-sphere-id`, `data-selected="true|false"`, `role="button"`,
  `role` keyboard Enter/Space, `aria-label="Цель: <title>"`, `aria-pressed`) plus `data-testid="constellation-branch"` lines
  (`data-sphere-id`, `data-from-id="root"|parentGoalId`, `data-to-id=childGoalId`; only real parent-child edges).
  - Stars/branches are **siblings** of the `constellation` button group (not nested inside `[data-testid="constellation"]`).
  - Sphere with no goals → 0 stars/branches; archived goals are not shown; map updates immediately after add/archive/delete.
  - All `constellation-star` elements fit inside `galaxy-map` bounds; hit target bounding box ≥ 44 CSS px (v1.7 CSS scales
    `.constellation-star-hit` to r=44 on ≤640px); `constellation` node center remains clickable (inner `.constellation-star-target` r=12).
  - Clicking a `constellation-star` selects the goal: URL becomes `#/galaxy?sphere=<sphereId>&goal=<goalId>`, constellation
    zooms (root/goal stars/branches/backdrop visible), and `goal-popover` opens. Clicking the sphere halo/`constellation` still
    zooms the sphere without selecting a goal.
- **`goal-popover`** (overlay inside `galaxy-map`, `role="dialog"`, `aria-label="Цель: <goal title>"`, `data-sphere-id`,
  `tabindex=-1`; receives focus on open; positioned inside map bounds, width ≤ map width, does not overlap `sphere-panel`):
  - `data-testid="goal-popover-title"` (goal title), `data-testid="goal-popover-description"` (plain text `goal.description`
    or `Описание не добавлено`), reason line if set, badges for horizon/status.
  - `data-testid="goal-popover-progress"` via `computeGoalProgress`: `50%`/`нет данных`; overachieved text `перевыполнена`;
    never `NaN`/`Infinity`.
  - Buttons: `data-testid="goal-popover-close"` (`aria-label="Закрыть"`, ≥44px), `data-testid="goal-popover-edit"`
    (opens existing `goal-form` GoalFormDialog; popover/star title update after save), `data-testid="goal-popover-add-subgoal"`
    («Добавить подцель»; only when horizon is not `day`; opens `node-goal-form` NodeGoalDialog with parent=goal; new subgoal
    becomes selected, popover switches to it, map star/branch/zoom update).
  - Closing: close button or Escape hides popover; selection/URL may stay; clicking the same star reopens it; clicking another
    visible star switches popover content. Opening via deep link with `goal` opens popover too.
  - Popover must not break v1.6 selectors (`goal-star`, `goal-branch`, `constellation-root-star`, `root-add-goal`,
    `goal-add-subgoal`, `node-goal-form`, `wheel-task-add`, `quick-task-form`, `sphere-panel`), backdrop, no callouts, 6 spheres,
    arms, deep links/Back/Forward, or list toggle.

## v1.8 — центр только галактика/созвездие; «О сфере» оверлей; форма цели поверх созвездия

- **No persistent panel/cards in Galaxy center**: `data-testid="sphere-panel"` is NOT rendered next to the map; no
  `goal-popover`; no `node-goal-form`; `.spiral-view.has-panel` is not used — spiral/constellation is full width.
  `goal-form` is not auto-opened by deep links (`#/galaxy?sphere=&goal=` selects sphere/goal and zooms; form stays closed).
- **Sphere toolbar** (visible whenever a sphere is selected, in galaxy zoom or list view):
  group `role="group"` with accessible name `Действия со сферой <name>` containing `sphere-back` («← Галактика`),
  `wheel-task-add` («Поставить задачу»), `sphere-panel-open` («О сфере»). `sphere-back` clears selection and returns to spiral.
- **Sphere overlay**: clicking `sphere-panel-open` opens `data-testid="sphere-overlay"` (`role="dialog"`, modal over map)
  containing `data-testid="sphere-panel"` with the existing tabs `Цели`/`Задачи`/`Итоги`/`Заметки`, CRUD, measurements and
  sphere actions (`Редактировать`, `Архивировать`/`Восстановить`, `Удалить`, `Скопировать ссылку`, `Поставить задачу`).
  Close button `data-testid="sphere-overlay-close"` (`aria-label="Закрыть"`), Escape (topmost modal closes first) or
  backdrop click closes it. Changing/clearing the selected sphere or deleting it closes the overlay.
  Descriptions of spheres remain in the overlay panel and in constellation `aria-description`/`title`; no `sphere-callout`/`wheel-callout`.
- **Goal click → edit form over constellation**: clicking `constellation-star` (map) or `goal-star` (zoom) selects the goal
  (`#/galaxy?sphere=<id>&goal=<id>`; zoomed if from map) and opens the full `data-testid="goal-form"` (`role="dialog"`,
  heading `Редактировать цель`) prefilled with all goal fields. Inside the form `data-testid="goal-form-progress"` shows
  `computeGoalProgress`: `50%`, `нет данных`, or `100% — перевыполнена`, never NaN/Infinity. Buttons `Сохранить` (validate +
  save; updates star/forest/map/IndexedDB and closes form) and `Отмена` (closes without change); Escape closes. Validation
  errors `role="alert"`. Clicking another star (after closing form) switches the form content.
- **Create goal/subgoal from stars**: `root-add-goal` (`aria-label="Создать цель"`) and `goal-add-subgoal` (`data-goal-id`,
  `aria-label="Создать подцель: <title>"`; available for horizon `day`) open the same `goal-form` in create mode
  (heading `Создать цель`): `Название` empty (required, trim non-empty), `Описание` empty, `Горизонт` prefilled
  (`quarter` for root; next horizon after parent for subgoal: quarter→month→week→day→day), `Родитель` prefilled (empty for root,
  parent goal id for subgoal), `goal-form-progress` = `нет данных`; submit button `Создать цель`; cancel `Отмена`; Escape
  closes; empty title → `role="alert"`, nothing created. Created goal stores `sphereId`, `parentId` (null or parent id),
  `horizon` (quarter/month/week/day), `metricType='stages'` (empty starter stage rows ignored → `stages=[]`), empty
  dates/baseline/target. On save form closes, new `goal-star`/`constellation-star` and branch appear immediately, hash
  `?goal=<newId>`, zoom refits; any horizon can be selected without clearing the parent. Subgoals of `day` goals default to `day`. Buttons are real `<button>`
  ≥44px, keyboard operable, do not overlap.
- **Preserved**: main-map `constellation-star`/`constellation-branch` (real edges only, live updates), hit area ≥44px,
  6 spheres/arms/patterns/backdrop, no callouts, quick task (`wheel-task-add` → `quick-task-form`, `Задача добавлена…`
  `role=status` or overlay Tasks tab), `Галактика`/`Список`, deep links/Back/Forward, list/archive/delete.

## v2.0 — AI-агенты: секция в Настройках и живой файл-мост (current)

- **Section** `data-testid="ai-agents-section"` on `#/settings` (`<section>` with heading `AI-агенты`, `<h2>`):
  - Text mentions `MCP`, `npm run mcp`, `data/life-galaxy.json`, `LIFE_GALAXY_DATA`, local-only integration (no cloud/network:
    «не отправляется в интернет», «не синхронизируется»), CLI hint `npm run agent -- --help`; must not contain `NaN`/`undefined`.
  - Fallback export/import remains the existing settings controls: `backup-export` and `backup-import-input`.
  - Sub-heading «Живой файл-мост»: Chrome/Edge desktop only, File System Access API.
- **Connect button** `data-testid="agent-file-connect"` («Подключить файл агента»):
  - supported = `typeof window.showOpenFilePicker === 'function'`. When unsupported: button is rendered `disabled` and
    `data-testid="agent-bridge-unsupported"` is visible with text mentioning `Chrome/Edge`, `Android`, and `экспорт/импорт`
    (export/import JSON fallback). When supported, the unsupported note is absent; button disabled while busy/connected/pending.
  - Calls `window.showOpenFilePicker({ multiple:false, types:[{ description:'Life Galaxy JSON', accept:{'application/json':['.json']} }] })`.
- **Mock contract for e2e** (`tests/e2e/20-ai-agents.spec.ts`, installed via `page.addInitScript`):
  `window.showOpenFilePicker` returns `[{ kind:'file', name, getFile(): Promise<{ name, text(): Promise<string> }>,
  createWritable(): Promise<{ write(data: string|Blob): Promise<void>, close(): Promise<void> }>,
  queryPermission(): Promise<'granted'>, requestPermission(): Promise<'granted'> }]`; file content is held in memory on
  `window.__agentMock` (`content`, `writes`, `pickerCalls`), so tests can read/write it to simulate an external agent.
  (The mock handle has functions and is not cloneable into IndexedDB; `saveAgentHandle` returns false silently.)
- **Empty/new file on connect**: writes the current app backup (pretty JSON, `format:'life-galaxy-backup'`, `schemaVersion:1`,
  `data` with 6 default spheres) via `createWritable().write/close`, marks bridge connected; status
  `data-testid="agent-bridge-status"` becomes `role="status"`, text `Файл подключён: <file> · синхронизировано <HH:MM:SS>`.
  Then `agent-file-disconnect` («Отключить») is visible and `agent-file-connect` is disabled.
- **Existing valid file on connect**: shows `data-testid="agent-file-confirm"` (`role="dialog"`, «Загрузить данные из файла?»,
  file name, warning that browser data will be replaced):
  - `data-testid="agent-file-confirm-no"` («Отмена»): pending cleared, browser data unchanged, not connected, file untouched;
    status `role="status"` contains `отменена`.
  - `data-testid="agent-file-confirm-yes"` («Загрузить из файла»): `importBackup` replaces app data with file data, saves handle,
    connected; status contains `Загружено из файла: <file>` and `Файл подключён: <file> · синхронизировано …`.
  - Invalid existing file: no confirmation; `agent-bridge-status` becomes `role="alert"` («Файл не является корректным бэкапом
    Life Galaxy: … Данные в браузере не изменены»).
- **Bidirectional sync** (connected):
  - Local data changes (note/task/etc., even on another route) → debounced write (`AGENT_SYNC_DEBOUNCE_MS=400`) of pretty
    backup JSON into the connected file; no write if data fingerprint unchanged.
  - External file change → read by poll (`AGENT_READ_POLL_MS=1500`, skipped when document hidden) and on `window` `focus` /
    `visibilitychange` (visible). Valid backup → `importBackup` (UI/IndexedDB update without leaving current route), status
    `role="status"` contains `Изменения из файла загружены: <file>` and `Файл подключён…`; no write loop.
  - Invalid external JSON/backup → `agent-bridge-status` becomes `role="alert"` with text `Файл агента содержит некорректные
    данные: … Данные в приложении не изменены, файл не перезаписан.`; app data unchanged, file not overwritten (also while a
    local mutation happens during the invalid state).
- **Disconnect** `data-testid="agent-file-disconnect"`: stops timers/subscriptions, clears stored handle, removes the button,
  re-enables `agent-file-connect`, status `role="status"`: `Файл агента отключён. Синхронизация остановлена, файл не изменён.`
  After disconnect: external file changes are not imported and local changes are not written to the file.
- **No external network requests** during any of these scenarios (`monitorNetwork` + `assertLocalNetworkOnly`); no horizontal
  overflow on desktop 1440×900 and mobile 390×844; screenshots `desktop-ai-agents-section.png`,
  `desktop-ai-agents-connected.png`, `mobile-ai-agents-section.png`, `mobile-ai-agents-connected.png`.
- **MCP/CLI (not Playwright browser UI)**: `tests/e2e/21-mcp-server.spec.ts` launches
  `node node_modules/tsx/dist/cli.mjs agent/mcp-server.ts` via `StdioClientTransport` with temp `LIFE_GALAXY_DATA` (desktop-only;
  skipped on mobile). 33 tools (see `reports/ai-agents.md`); `get_overview`, `get_state`, `quarter_review`, CRUD tools,
  invalid input → `isError:true` with unchanged file, restart persistence. MCP protocol is JSON-RPC over stdio (no stdout noise).

## Выбор и фокус (X1)

- Сфера и цель сохраняются в hash при переходе между картой и списком. Вид сохраняется в истории вкладки, общая ссылка содержит только идентификаторы. «Назад» и «Вперёд» восстанавливают представление и выбор.
- В списке выбранной сферы доступны её цели. Открытие цели со звезды или из списка использует общую форму. При закрытии фокус возвращается на исходный элемент или на соответствующую звезду/строку, если исходный элемент исчез после зума.
