# Life Galaxy — рабочие контракты (v1, Phase 0)

Единый источник истины для команды. Владелец файла-контракта — Lead; изменения только через Lead.
Типы сущностей — в `src/domain/types.ts` (уже в репозитории).

## Правила работы в команде

- **Изоляция worktree на этой машине недоступна (git 2.34 + OpenCode 1.18): все тиммейты работают в общей папке `D:\Life-Galaxy`.** Зависимости уже установлены (`node_modules` в корне); `npm ci` не нужен. Все команды — в `D:\Life-Galaxy`.
- **Тиммейты не запускают git-команды** (add/commit/push/checkout/stash) — коммиты и пуш делает только Lead. Это исключает конфликты индекса.
- **Не редактировать файлы вне своей зоны владения** (таблица ниже). Нужна зависимость или правка общего файла — сообщение Lead, не правка. Точки входа/экспорты не переименовывать.
- `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/app/**`, `src/styles/**`, `src/components/ui/**`, `src/domain/types.ts` — только Lead.
- Никаких сетевых вызовов в домене/persistence/UI, кроме GitHub Releases API и скачивания APK в `src/features/updates/**` (release).
- Только синтетические данные в тестах и демо. Никаких секретов, ключей, реальных личных данных в репозитории.
- Нельзя использовать `dangerouslySetInnerHTML`; пользовательский текст (включая HTML в заметках) выводится как текст.
- Русский UI-язык. Доступность: кликабельные зоны ≥ 44 CSS px, видимый `:focus-visible`, работает клавиатура, уважается `prefers-reduced-motion`, нет горизонтального overflow на 390×844 и 1440×900.
- Перед сдачей: `npm test` (для затронутых тестов), `npm run typecheck` и `npm run build` должны быть зелёными (для UI также — e2e-селекторы и `data-testid` в отчёте).
- Git-коммиты и пуш — только Lead (см. выше). Сообщения коммитов — conventional commits (`feat:`, `fix:`, `test:`, `chore:`).
- Отчёт о завершении — краткий: что сделано, изменённые файлы, команды и результаты, известные ограничения, что проверить. После отчёта оставайтесь доступны для фиксов по результатам QA.

## Зоны владения

| Владелец | Файлы/папки |
|---|---|
| **Lead** | `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `public/**`, `src/main.tsx`, `src/app/**`, `src/styles/**`, `src/components/ui/**`, `src/domain/types.ts`, `README.md`, `AGENTS.md`, `docs/**`, `references/**` |
| **core** | `src/domain/**` (кроме `types.ts`), `src/persistence/**`, co-located `src/domain/**/*.test.ts`, `src/persistence/**/*.test.ts` |
| **ui-galaxy** | `src/features/galaxy/**`, `src/features/goals/**`, `src/features/measurements/**` |
| **ui-daily** | `src/features/today/**`, `src/features/habits/**`, `src/features/notes/**`, `src/features/review/**`, `src/features/settings/**` (в `SettingsPage` сохранить рендер `<UpdatePanel />` из `../updates/UpdatePanel`) |
| **release** | `android/**`, `capacitor.config.ts`, `.github/workflows/**`, `src/native/**`, `src/features/updates/**` |
| **qa** | `tests/e2e/**`, `playwright.config.ts`, `reports/**` (скриншоты и отчёты; `reports/screenshots/**` можно коммитить) |

Точки входа, которые нельзя переименовывать (экспорт с тем же именем):
- `src/features/galaxy/GalaxyPage.tsx` → `GalaxyPage` (ui-galaxy)
- `src/features/today/TodayPage.tsx` → `TodayPage`; `src/features/review/ReviewPage.tsx` → `ReviewPage`; `src/features/notes/NotesPage.tsx` → `NotesPage`; `src/features/settings/SettingsPage.tsx` → `SettingsPage` (ui-daily)
- `src/features/updates/UpdatePanel.tsx` → `UpdatePanel` (release)
- `src/persistence/repository.ts` → `createRepository`, типы `Repository`, `RepositoryOptions` (core)

## Хранилище и store

`src/app/store.tsx` (Lead) — `useData(): StoreValue`. Провайдер загружает снимок при старте; после каждой мутации перечитывает снимок.
```ts
interface StoreValue {
  data: DataSnapshot | null;       // null только пока loading
  loading: boolean;
  fatalError: string | null;
  reload(): Promise<void>;
  saveItem<K extends CollectionName>(collection: K, item: CollectionItem<K>): Promise<void>;
  saveMany<K extends CollectionName>(collection: K, items: CollectionItem<K>[]): Promise<void>;
  removeItem(collection: CollectionName, id: ID): Promise<void>;
  deleteSphere(sphereId: ID): Promise<void>;
  deleteGoal(goalId: ID): Promise<void>;
  deleteHabit(habitId: ID): Promise<void>;
  importBackup(raw: unknown): Promise<void>; // бросает Error; при ошибке данные прежние
  exportBackup(): Promise<Backup>;
}
```
UI вызывает `await saveItem(...)` и затем полагается на обновлённый `data`. Ошибки показывать пользователю (alert/строка ошибки), не глотать.

## Persistence (`src/persistence/repository.ts`, реализует core)

```ts
export interface RepositoryOptions { dbName?: string; }
export interface Repository {
  loadAll(): Promise<DataSnapshot>;
  put<K extends CollectionName>(collection: K, item: CollectionItem<K>): Promise<void>;
  putMany<K extends CollectionName>(collection: K, items: CollectionItem<K>[]): Promise<void>;
  remove(collection: CollectionName, id: ID): Promise<void>;
  exportBackup(): Promise<Backup>;
  importBackup(raw: unknown): Promise<DataSnapshot>;
  deleteGoalCascade(goalId: ID): Promise<void>;
  deleteSphereCascade(sphereId: ID): Promise<void>;
  deleteHabitCascade(habitId: ID): Promise<void>;
}
export async function createRepository(options?: RepositoryOptions): Promise<Repository>;
```
Требования:
- IndexedDB через `idb`, БД по умолчанию `life-galaxy`, schema version 1, отдельный store на каждую коллекцию (`spheres`, `goals`, `measurements`, `tasks`, `habits`, `habitDays`, `notes`) + `meta`. Ключи: `id` у всех, кроме `habitDays` — ключ `date`. В `meta` хранить `schemaVersion` и флаг `seeded`. Миграции — через `upgrade(db, oldVersion, newVersion, tx)` с явными шагами (v1 — создание stores); предусмотреть ветку будущих версий.
- На **свежей** БД один раз создать 7 стартовых сфер из `DEFAULT_SPHERE_PRESETS` (`DEFAULT_SPHERE_PRESETS.map(p => ({...p, id: newId(), description:'', archived:false, createdAt: now, updatedAt: now}))`), выставить `seeded=true`. Если пользователь потом удалил все сферы — не пересевать.
- `put`/`putMany` — upsert; `putMany` в одной транзакции. `remove` для `habitDays` принимает `date` как `id`.
- `exportBackup()` → `createBackup(await loadAll())`.
- `importBackup(raw)`: `validateBackup(raw)`; при ошибке — `throw new Error(errors.join('; '))` без записи. При успехе — одна readwrite-транзакция по всем 7 stores: clear + put всех записей; ошибка транзакции → abort (данные прежние); после commit — вернуть новый `DataSnapshot`, `meta.seeded=true`.
- `deleteGoalCascade(goalId)`: `ids = goalSubtreeIds(goals, goalId)`. В одной транзакции: удалить goals с id ∈ ids, measurements с goalId ∈ ids, tasks с goalId ∈ ids; у notes с goalId ∈ ids выставить `goalId=null` (сами заметки сохранить). Неизвестный id — no-op.
- `deleteSphereCascade(sphereId)`: все goals сферы + их потомки (`goalSubtreeIds` для каждого корня сферы) → те же удаления, что выше, плюс удалить саму сферу; у notes с `sphereId===sphereId` выставить `sphereId=null`, у notes с `goalId ∈ deletedGoals` выставить `goalId=null`. Задачи/измерения/цели — удалить (это и есть «связанные данные» из подтверждения).
- `deleteHabitCascade(habitId)`: удалить привычку; в habitDays удалить этот id из `completedHabitIds` (сами дни сохранить).
- Тесты persistence — Vitest + `fake-indexeddb` (`import 'fake-indexeddb/auto'`), уникальное `dbName` на тест; проверять миграцию/сид, CRUD, export/import (в т.ч. невалидный импорт не меняет данные), каскады.

## Домен (`src/domain/index.ts`, реализует core)

Все функции чистые (кроме генерации id/даты по умолчанию), импортируются UI из `../domain` / `../../domain` (index реэкспортирует также типы из `./types`). Сигнатуры и поведение:

```ts
// id / даты
export function newId(): string;                              // crypto.randomUUID() с fallback
export function nowIso(): ISODateTime;                        // new Date().toISOString()
export function toDateKey(date?: Date): DateKey;              // локальная дата YYYY-MM-DD, по умолчанию сегодня
export function isValidDateKey(value: string): boolean;        // строгий YYYY-MM-DD + существующая календарная дата
export function parseDateKey(key: DateKey): Date;              // локальная полночь; бросает при невалидном ключе
export function addDays(key: DateKey, days: number): DateKey;
export interface DateRange { start: DateKey; end: DateKey; }  // включительно
export function getWeekRange(key: DateKey): DateRange;        // пн–вс
export function getMonthRange(key: DateKey): DateRange;
export function getQuarterRange(key: DateKey): DateRange;     // календарный квартал
export function getQuarterNumber(key: DateKey): 1 | 2 | 3 | 4;
export function isDateInRange(key: DateKey, range: DateRange): boolean;
export function eachDateInRange(range: DateRange): DateKey[];

// сферы / цели / измерения
export function validateSphere(sphere: Sphere): string[];      // пустой массив = ок (название не пустое после trim)
export function validateGoal(goal: Goal, allGoals: Goal[]): string[];
export interface GoalProgress { percent: number; rawPercent: number; overachieved: boolean; }
export function getLatestMeasurement(goalId: ID, measurements: Measurement[]): Measurement | null; // максимум по measuredOn, при равенстве — по createdAt
export function getMeasurementHistory(goalId: ID, measurements: Measurement[]): Measurement[];     // по measuredOn возр., затем createdAt
export function validateMeasurement(measurement: Measurement, goal: Goal): string[];
export function computeNumericProgress(goal: Goal, latest: Measurement | null): GoalProgress | null;
export function computeStagesProgress(goal: Goal): GoalProgress | null;
export function computeGoalProgress(goal: Goal, measurements: Measurement[]): GoalProgress | null;
export function nextSphereDefaults(spheres: Sphere[]): { color: string; patternIndex: number };
export function goalSubtreeIds(goals: Goal[], rootId: ID): ID[]; // включает root; [] если root не найден

// задачи
export function validateTask(task: Task, goals: Goal[]): string[];
export function createTask(input: { title: string; description?: string; date: DateKey; goalId?: ID | null }, now?: ISODateTime): Task;
export function changeTaskStatus(task: Task, status: TaskStatus, at?: ISODateTime): Task;
export function rescheduleTask(task: Task, newDate: DateKey, at?: ISODateTime): Task;
export interface TaskStats { planned: number; done: number; cancelled: number; active: number; percent: number | null; }
export function computeTaskStats(tasks: Task[]): TaskStats;
export function getTasksForDate(tasks: Task[], date: DateKey): Task[];
export function getTasksInRange(tasks: Task[], range: DateRange): Task[];

// привычки
export function validateHabit(habit: Habit): string[];
export function ensureHabitDay(habitDays: HabitDay[], date: DateKey, now?: ISODateTime): HabitDay; // существующий или новый (mode:'standard', completedHabitIds:[], updatedAt: now)
export function setHabitDayMode(day: HabitDay, mode: HabitMode, at?: ISODateTime): HabitDay;         // completedHabitIds сохраняются
export function toggleHabitMark(day: HabitDay, habitId: ID, at?: ISODateTime): HabitDay;
export function applicableHabits(habits: Habit[], mode: HabitMode): Habit[]; // !archived && modes.includes(mode), порядок исходный

// заметки
export function validateNote(note: Note, spheres: Sphere[], goals: Goal[]): string[]; // заголовок или текст непустые; связи существуют, если заданы
export function searchNotes(notes: Note[], query: string): Note[]; // регистронезависимый поиск по title/body; пустой запрос → все; сортировка updatedAt desc

// бэкап
export function createEmptyData(): DataSnapshot;
export function createBackup(data: DataSnapshot, exportedAt?: ISODateTime): Backup;
export type BackupValidation = { ok: true; backup: Backup } | { ok: false; errors: string[] };
export function validateBackup(raw: unknown): BackupValidation;
```
Правила валидации/расчётов:
- **validateGoal:** `title` непустой; `sphereId` непустой; `parentId` не равен `id`, существует в `allGoals`, нет цикла (идти вверх по parentId); горизонт ребёнка строго больше родителя (`HORIZON_ORDER[child] > HORIZON_ORDER[parent]`), пропуск уровней разрешён; даты — валидные `DateKey` или null; `startDate <= targetDate`; если у родителя задан `targetDate` и у ребёнка задан `targetDate`, то `child.targetDate <= parent.targetDate`; numeric: `baseline` и `target` — конечные числа, `direction==='increase'` → `target > baseline`, `'decrease'` → `target < baseline` (иначе ошибка, в т.ч. равенство); stages: у этапов непустые уникальные id и непустые title.
- **validateMeasurement:** `goalId` совпадает с целью; `value` конечное число; `measuredOn` валиден; для `metricType==='stages'` измерения не допускаются (ошибка).
- **computeNumericProgress:** если `latest`, `baseline`, `target` не числа или `target === baseline` → `null`; `rawPercent = ((latest.value - baseline) / (target - baseline)) * 100`; `percent = min(100, max(0, rawPercent))`; `overachieved = rawPercent > 100`. Примеры: 100→80 @90 = 50%; 0→100 @25 = 25%. Без измерения → `null` (UI показывает «нет данных»). Никаких NaN/Infinity.
- **computeStagesProgress:** этапов 0 → `null`; иначе `rawPercent = percent = completed/total*100`, `overachieved=false`.
- **computeGoalProgress:** numeric → `computeNumericProgress(goal, getLatestMeasurement(...))`; stages → `computeStagesProgress(goal)`.
- **nextSphereDefaults:** сначала свободный цвет из `SPHERE_COLORS` (и соответствующий `patternIndex`), иначе `existing.length % SPHERE_COLORS.length`.
- **createTask:** `id=newId()`, `description` по умолчанию `''`, `goalId` по умолчанию `null`, `status='planned'`, `history=[]`, `createdAt=updatedAt=now ?? nowIso()`; валидировать дату (бросать Error при невалидной).
- **changeTaskStatus:** тот же статус → вернуть тот же объект; иначе новый объект с `status`, `updatedAt=at`, `history` + `{id:newId(), type:'status', at, from, to}`.
- **rescheduleTask:** `status==='done'` → `throw new Error('Выполненную задачу нельзя переносить')`; невалидная дата → Error; та же дата → тот же объект; иначе новый объект с `date=newDate`, `updatedAt=at`, `history` + `{id:newId(), type:'reschedule', at, fromDate, toDate}`. Статус не меняется.
- **computeTaskStats:** `active = planned + done`; `cancelled` в знаменатель не входит; `percent = active === 0 ? null : (done/active)*100` (без округления в домене; UI округляет).
- **setHabitDayMode:** меняется только `mode` и `updatedAt`; `completedHabitIds` не трогать. **toggleHabitMark:** добавить/убрать habitId, `updatedAt=at`.
- **validateBackup:** проверить `format==='life-galaxy-backup'`, `schemaVersion===1`, `exportedAt` строка, `data` — объект с 7 массивами; проверить формы всех сущностей (строки/числа/булевы/null/enum по `types.ts`), уникальность id (и date для habitDays), валидность дат; ссылочную целостность: goal.sphereId ∈ spheres, goal.parentId ∈ goals или null, нет циклов, measurement.goalId ∈ goals, task.goalId ∈ goals или null, note.sphereId/goalId ∈ соответствующих коллекциям или null, habitDay.habitId ∈ habits (неизвестные id в completedHabitIds — ошибка), habitDay.date валиден; вернуть `{ok:false, errors}` со списком читаемых русских ошибок (можно ограничить 20). Лишние поля не запрещать.
- Все ошибки валидации — человекочитаемые строки на русском.

## UI-потоки

### ui-galaxy (`src/features/galaxy`, `goals`, `measurements`)
- **Галактика:** SVG/HTML-карта на весь экран (в пределах контента, без горизонтального скролла): 7 стартовых сфер (или сколько есть неудалённых), расположенных созвездиями по кругу вокруг центра «Стратегия» (визуальный референс `references/life-galaxy-*.html`), у каждой свой цвет и отличимый рисунок созвездия (`patternIndex`); звезды внутри созвездия — цели сферы (без фиктивных связей: линии только между родитель-ребёнок или внутри контура созвездия; не рисовать зависимости, которых нет). Центр — общая стратегия.
- Клик/тап непосредственно по созвездию/сфере, выбор с клавиатуры (кнопки/`aria-label`), список сфер как альтернативная навигация (например, переключатель «Карта / Список» или отдельный список).
- При выборе сферы — плавный zoom/pan к приближённому созвездию (CSS transform/opacity; при `prefers-reduced-motion` — без анимации), информационный слой поверх/рядом: название, описание, вкладки «Цели / Задачи / Итоги / Заметки»; возврат «← Галактика» сохраняет контекст (позицию/выбранную сферу). Сохранение контекста — в состоянии/URL hash query (`#/galaxy?sphere=...`) — допустимо.
- CRUD сфер: создать (7 стартовых; новые с уникальными цветом/pattern через `nextSphereDefaults`), переименовать/изменить описание, архивировать/восстановить, **удалить полностью с подтверждением** (диалог с явным предупреждением о связанных данных: цели, измерения, задачи; `deleteSphere`). Архивные сферы не на карте по умолчанию (показывать отдельно/фильтром). После reload всё сохраняется.
- Вкладка «Цели» внутри сферы: список целей сферы (иерархия по parentId; все горизонты; архивные/завершённые отдельно или фильтром), создание/редактирование/архивирование/удаление (с подтверждением; каскад через `deleteGoal`), выбор родителя (только допустимые по `validateGoal`), поля по `Goal`: название, описание, причина, startState, targetState, metricType (numeric/stages), unit, direction, baseline, target, stages (добавить/удалить/отметить выполненный этап), horizon, startDate, targetDate, status. Показывать ошибки `validateGoal` до сохранения. Дата/горизонт — `<input type="date">`/select.
- Прогресс цели: `computeGoalProgress`; numeric — процент 0–100%, перевыполнение отдельно (`overachieved` — пометка «цель перевыполнена»), «нет данных» без измерений; stages — доля выполненных этапов. Прогресс результата отделён от задач. Никогда не показывать общий «процент успешности жизни».
- Измерения: добавить (value, measuredOn, comment), история (таблица: дата, значение+единица, комментарий), исправление записи (редактирование), удаление ошибочной записи с подтверждением; график (простой SVG line chart по истории, или таблица+график; пустое состояние «нет данных»). Валидация `validateMeasurement`.
- Вкладки «Задачи»/«Итоги»/«Заметки» сферы: отфильтрованные по сфере представления — можно переиспользовать простые списки: задачи сферы (через её цели), итоги сферы (сводка прогресса/задач), заметки, привязанные к сфере/её целям; пустые состояния.
- Мобильная версия 390×844: без горизонтального скролла, крупные зоны ≥44px.
- Тесты: UI-проверки — через Playwright (QA). Обязательные `data-testid`/доступные роли: сферы на карте (`data-testid="sphere-<id>"` или aria-label с названием), список сфер, кнопки «Создать сферу», «Архивировать», «Удалить», форма цели, поля формы с label, прогресс (`data-testid="goal-progress"`), измерение, вкладки сферы. В отчёте перечислить селекторы.

### ui-daily (`src/features/today`, `habits`, `notes`, `review`, `settings`)
- **Сегодня:** выбор даты (`<input type="date">`, кнопки «Сегодня», «←/→ день»), переключатель периода «День / Неделя / Месяц / Квартал» (реальные даты через `getWeekRange`/`getMonthRange`/`getQuarterRange`; диапазоны в домене). Задачи: CRUD (title, description, date, goalId — select целей или «без цели»), быстрый ввод с мобильного; статусы planned/done/cancelled (кнопки/чекбокс «Выполнено», «Отменить», «Вернуть в план»), отменённые визуально отличаются и исключены из знаменателя (`computeTaskStats`: показывать выполнено/активно и процент, либо «нет данных» при 0 активных); перенос на выбранную дату или «на следующий день» (`rescheduleTask`; для выполненной задачи перенос недоступен/ошибка; история старой даты сохраняется в `history`, показывать историю статусов/переносов в карточке/деталях); удаление с подтверждением. Дневной список — `getTasksForDate`.
- **Привычки / ежедневный минимум:** список привычек редактируемый (создать, переименовать, описание, флаги режимов minimal/standard/intense, архивировать/восстановить, удалить через `deleteHabit` с подтверждением); стартовый список пустой — показывать empty-state с кнопкой «Добавить привычку». На выбранную дату: режим дня (`ensureHabitDay`, `setHabitDayMode`) и отметки (`toggleHabitMark`) только для `applicableHabits(habits, day.mode)`. Смена режима не удаляет отметки (показывать сохранённые отметки/историю по датам — можно список/календарь отметок или счётчик). Записи хранятся по датам.
- **Заметки:** CRUD, поиск (`searchNotes`, поле поиска), необязательные привязки sphereId/goalId, дата создания/обновления, быстрый ввод (textarea + сохранить), просмотр; HTML в тексте выводится как текст (React default, без dangerouslySetInnerHTML). Удаление с подтверждением.
- **Итоги:** квартальный обзор (выбор квартала/года или навигация по кварталам): задачи за квартал (`getTasksInRange`, `computeTaskStats`), прогресс целей (`computeGoalProgress` — по всем активным/завершённым целям или по сферам), пустые состояния «нет данных»; без фиктивного общего процента успешности жизни.
- **Настройки:** экран данных: экспорт бэкапа (скачать JSON: `exportBackup()` → Blob/ссылка; в Capacitor — через нативные плагины/Filesystem/Share, можно предусмотреть функцию сохранения файла с fallback; интеграция с release), импорт (input file/textarea JSON → `importBackup(raw)`; при ошибке показать сообщение, данные прежние; при успехе — подтверждение замены **до** импорта: диалог/чекбокс подтверждения; невалидный JSON не меняет данные), показ текущей версии приложения и `<UpdatePanel />`. Также можно показать размер/количество записей. Удаление всех данных не требуется; очистка — через импорт пустого валидного бэкапа? (не обязательно).
- `data-testid`/роли: дата-пикер, tabs периодов, форма задачи, кнопки статусов, перенос, привычки (добавление/режим/отметка), заметки (поиск/форма/карточка), итоги, экспорт/импорт (`data-testid="backup-export"`, `backup-import-input`, `backup-import-confirm`), настройки. Перечислить селекторы в отчёте.
- Мобильная версия 390×844 без горизонтального скролла; 44px; клавиатура.

### release (`android/**`, `capacitor.config.ts`, `.github/workflows/**`, `src/native/**`, `src/features/updates/**`)
- Capacitor Android-обёртка: `capacitor.config.ts` (appId `ru.lifegalaxy.app`, appName `Life Galaxy`, webDir `dist`), `android/` проект; сборка в GitHub Actions (ubuntu): Node, `npm ci`, `npm run build`, `npx cap sync android`, JDK 17/21, Android SDK (в runner), Gradle `assembleRelease` (или `assembleDebug` для первого прогона, если release-подпись не настроена — но цель release APK). Репозиторий `AlexanderB527/life-galaxy`, remote уже настроен; пуш — только Lead.
- Подпись: постоянный keystore (владелец даёт свой; если секретов нет — workflow должен давать понятную ошибку/не публиковать неподписанный релиз; до появления секретов можно собирать debug APK как artifact, но обновляемость требует одного и того же ключа). Ожидаемые secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. **Не коммитить keystore.**
- Workflow `.github/workflows/android-release.yml`: на push тега `v*` (и/или `workflow_dispatch`) собирает APK, создаёт GitHub Release с тегом и прикрепляет `life-galaxy-<version>.apk` (имя можно выбрать; updater должен находить asset по суффиксу `.apk`). Версия приложения — синхронизирована с тегом/`package.json`; показывать версию в приложении (например, из `import.meta.env`/константы). Проверить, что workflow не запускается на каждый push в main (экономия минут).
- **Обновление (`src/features/updates/UpdatePanel.tsx` + `src/native/updater.ts`):** кнопка «Проверить обновления» в настройках (без автопроверки при запуске). В PWA/браузере: либо сообщение «Обновления доступны в Android-приложении» + при желании ссылка на релизы; в Capacitor (Android): запрос `https://api.github.com/repos/AlexanderB527/life-galaxy/releases/latest` (без токена, public repo), взять `tag_name` и asset `*.apk`; сравнить semver с текущей версией; если новее — скачать APK (нативный плагин через DownloadManager/HTTP в кэш/Downloads) и открыть системный установщик (FileProvider + ACTION_VIEW, REQUEST_INSTALL_PACKAGES permission в манифесте; Android попросит разрешить установку из неизвестного источника/подтвердить). Состояния UI: проверка, «обновлений нет» (текущая версия), «доступно обновление X → Y» + кнопка «Скачать и установить», скачивание/прогресс, ошибка сети/нет релиза/нет APK (сообщение, данные не трогаются). Сеть только к GitHub API/asset; никаких пользовательских данных в запросах. Никаких токенов/секретов в приложении.
- Нативный код класть в `android/app/src/main/java/...` (или Kotlin) + `src/native/updater.ts` (registerPlugin). В веб-сборке плагин недоступен → `Capacitor.isNativePlatform()` проверка. Не ломать `npm run build`/`npm test` в веб-режиме; updater версии (сравнение semver, разбор ответа API) покрыть Vitest-тестами в `src/features/updates/*.test.ts` (добавление `src/**/*.test.ts` уже покрыто конфигом Vitest).
- Проверить сборку APK максимум возможно (локально Android SDK нет; сборка в CI). Если нужны правки `package.json` (scripts) или `vite.config.ts` (base/relative asset paths для Capacitor) — сообщение Lead с точным описанием; Lead внесёт. Для Capacitor asset paths: `base: './'` может понадобиться в `vite.config.ts`; обсудить с Lead.
- Экспорт/импорт на Android: ui-daily вызывает хелпер из `src/native/backupFiles.ts` (если release его сделает) или использует `<a download>` fallback; release координирует с Lead/ui-daily через сообщения. Не блокировать базовый веб-бэкап.

### qa (`tests/e2e/**`, `playwright.config.ts`, `reports/**`)
- `playwright.config.ts`: проекты `desktop-chrome` (viewport 1440×900) и `mobile-chrome` (390×844, hasTouch, isMobile можно), `channel: 'chrome'` (установленный Chrome; НЕ скачивать браузеры, C: мал), `webServer: { command: 'npm run preview -- --port 4173 --strictPort', url: 'http://127.0.0.1:4173', reuseExistingServer: !process.env.CI }`, `baseURL: 'http://127.0.0.1:4173'`; `use.trace: 'on-first-retry'`; `reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]]`; screenshots в `reports/screenshots/**` (явные вызовы `page.screenshot`). Перед e2e нужен `npm run build`.
- Сценарии (по `ACCEPTANCE.md` 1–9 + 11): 
  1. Пустой профиль: 7 сфер на галактике; создать сферу, выбрать тапом/клавиатурой, вернуться, архивировать/удалить с подтверждением; reload — сохранность.
  2. Цели: годовая числовая (100→80, increase? это снижение) → квартальная/месячная/недельная; валидация цикла/сроков/иерархии (нельзя выбрать родителя-потомка, targetDate ребёнка > родителя и т.п.).
  3. Прогресс: 100→80 @90 = 50%; 0→100 @25 = 25%; задача done не меняет прогресс; без измерений — «нет данных»/нет NaN; редактирование измерения и история; перевыполнение отдельно.
  4. Задачи/привычки: создать задачу на дату, выполнить, reload; отменить другую (не в знаменателе); перенести третью (история старой даты); неделя/месяц/квартал на реальных датах; привычка: добавить, выбрать режим, отметки по датам, смена режима не теряет отметки; reload.
  5. Заметки: создать/отредактировать/найти/привязать к цели; reload; HTML-ввод отображается как текст (нет XSS/исполнения).
  6. Бэкап: экспорт → импорт на чистом профиле (новый контекст/очищенный IndexedDB) восстанавливает все сущности; невалидный импорт и отмена подтверждения не меняют существующие данные; schemaVersion проверяется (можно unit-тестом core + UI-сообщение).
  7. PWA/offline: production build + preview; manifest, icon, service worker зарегистрирован; после первой онлайн-загрузки отключить сеть (`context.setOffline(true)`), перезагрузить, создать задачу/заметку, reload — данные на месте; проверить, что offline app shell работает. (Playwright SW+offline: использовать постоянный контекст или дождаться `navigator.serviceWorker.ready`.)
  8. Desktop+mobile: навигация (все 4 вкладки + настройки), ввод, zoom/back, отсутствие горизонтального overflow (`document.documentElement.scrollWidth <= window.innerWidth + 1`), видимость CTA, клавиатурная навигация (Tab/Enter/Escape), reduced-motion (`page.emulateMedia({ reducedMotion: 'reduce' })` — нет длинных анимаций/элементы доступны), 44px зоны на ключевых кнопках (можно выборочно DOM-проверкой).
  9. Сеть/приватность: слушать `page.on('request')` на всех сценариях (кроме updater-теста): нет запросов с пользовательскими данными; допустимы только same-origin/локальные и (для update) GitHub API/asset. Проверить, что в репозитории нет секретов/`.jks` (командой/скриптом, не коммитить секреты).
  10. Updater: unit-тесты release (сравнение версий/парсинг релиза) + e2e недоступен без APK; проверить web-состояние панели обновлений; APK/установка/обновление на реальных устройствах — сценарий для владельца (чек-лист в `reports/android-manual-checklist.md`).
- Артефакты: `reports/e2e-summary.md` (реальные результаты, версии, дата, команды, ошибки/ограничения), `reports/screenshots/desktop-*.png`, `mobile-*.png`, список тестов. Не выдумывать результаты; упавшие тесты честно фиксировать. Независимость: QA не правит фичи; при падениях сообщает Lead/владельцу зоны с шагами воспроизведения.
- Скриншоты — со свежей production-сборки (`npm run build && npm run preview`).

## Порядок волн
1. **Волна 1:** `core` (домен+persistence+тесты) || Lead (scaffold уже в HEAD, PWA/интеграция, проверка сборки) || `qa` (каркас Playwright, тест-план, может начать селекторы после появления UI) || `release` (Capacitor/CI/updater каркас, Android-сборка; может стартовать параллельно, не блокируя UI).
2. **Волна 2:** `ui-galaxy` и `ui-daily` после готовности `core` (используют `src/domain` и `useData`). `release` продолжает Android/updater; `qa` пишет e2e.
3. **Волна 3:** QA-прогон, фиксы, скриншоты, review packet, README/AGENTS, пуш в GitHub, релиз APK, физическая проверка владельцем.

## Веб-портал для браузера (v1.2, в работе)
Цель: first-class браузерный веб-портал Life Galaxy (GitHub Pages + PWA), данные по-прежнему только локально в браузере; **синхронизации между устройствами нет**. Android APK-поток и его сборка не должны сломаться. Общая папка, без git-команд тиммейтов; коммитит Lead.
- **release**: `vite.config.ts`, `src/main.tsx`, `public/**`, `.github/workflows/**`, `src/features/updates/**`, `src/native/**`, `capacitor.config.ts`, `android/**` — base-path для GitHub Pages (`/life-galaxy/`) с сохранением работы на корне (preview/APK), PWA manifest/scope/SW под subpath, workflow `.github/workflows/pages.yml` (build → deploy Pages на push main и workflow_dispatch), проверка, что Capacitor `cap sync`/сборка не затронуты. Pages уже включён владельцем (source: GitHub Actions), URL: https://alexanderb527.github.io/life-galaxy/.
- **ui-galaxy**: `src/features/galaxy/**`, `src/features/goals/**`, `src/features/measurements/**` — deep links и история браузера для галактики: выбранная сфера/цель в hash-query (`#/galaxy?sphere=<id>&goal=<id>`), кнопка «Назад» браузера возвращает к карте, прямой заход по ссылке открывает сферу/цель; некорректные id → карта без падения; сохранить все существующие селекторы/поведение. Опционально кнопка «Скопировать ссылку» в панели сферы.
- **ui-daily**: `src/features/today/**`, `src/features/habits/**`, `src/features/notes/**`, `src/features/review/**`, `src/features/settings/**` — deep links для «Сегодня» (`#/today?date=YYYY-MM-DD&period=day|week|month|quarter`, invalid → сегодня/день) с синхронизацией с date-picker/period-кнопками и историей; в настройках блок «Веб-портал в браузере» (`data-testid="web-portal-info"`): локальное хранение в этом браузере, нет синхронизации между устройствами/браузерами, перенос через экспорт/импорт, подсказка про установку PWA; использование `getBrowserStorageInfo`/`requestPersistentStorage` из `src/persistence/browserStorage.ts` (core): показать использование (`data-testid="storage-usage"`), кнопка «Защитить данные от очистки» (`data-testid="storage-persist"`) при поддержке, статус (`data-testid="storage-status"`, role=status/alert).
- **core**: `src/persistence/**`, `src/app/store.tsx` (только добавление tab-sync) — `src/persistence/browserStorage.ts`: `getBrowserStorageInfo(): Promise<{supported:boolean; usage:number|null; quota:number|null; persisted:boolean|null}>`, `requestPersistentStorage(): Promise<boolean>`; синхронизация вкладок одного браузера через `BroadcastChannel('life-galaxy-data')`: после put/putMany/remove/import/cascade отправлять событие, `DataProvider` слушает и перезагружает снимок (другие вкладки того же origin обновляются без перезагрузки; это НЕ синхронизация устройств); fallback при отсутствии BroadcastChannel; unit-тесты.
- **qa**: `tests/e2e/**`, `playwright.config.ts`, `reports/**` — e2e нового потока: deep links/back-forward галактики и «Сегодня», две вкладки одного контекста (изменение в одной → вторая обновляется), блок веб-портала/хранилища, сборка и работа под subpath `/life-galaxy/` (manifest/SW/offline/активы) + полный регресс desktop 1440×900 и mobile 390×844; обновить `reports/e2e-summary.md`, добавить `reports/web-portal.md`, свежие скриншоты. Не ослаблять существующие проверки; при багах сообщать владельцу зоны и Lead.

## Узлы-цели видны на карте галактики как созвездия; поповер описания/прогресса поверх созвездия (v1.7, правка владельца по скриншоту)
Владелец: «при нажатии на узел описание, прогресс и т.п. открывается поверх созвездия» + «сами узлы должны быть видны с карты галактики и составлять созвездия».
- **ui-galaxy (`src/features/galaxy/**`, `goals/**`, `measurements/**`):**
  1. **Цели-звёзды видны на основной карте галактики (без зума):** для каждой активной сферы в её созвездии на спирали, помимо узла-сферы (`data-testid="constellation"` с `role=button`, `aria-label="Сфера: <name>"`, `data-sphere-id`, `data-x/y`, дизайн-рисунок внутри), рендерятся все неархивные цели сферы как звёзды `data-testid="constellation-star"` (`data-goal-id`, `role=button`, `aria-label="Цель: <title>"`, `data-selected`, клик/Enter/Space) и ветки `data-testid="constellation-branch"` (`data-from-id`, `data-to-id`; только реальные связи root→top-level / parent→child). Звёзды и ветки — соседи кнопки `constellation` (НЕ вложены в неё), позиционируются вокруг/внутри узла-сферы по иерархии (компактный кластер, вписан в радиус узла/созвездия, без наложений на соседние рукава/подписи; при 0 целях — только дизайн-созвездие; при N целях — звёзды видны на карте, дизайн остаётся фоном/не меняется; при добавлении/удалении/архивации цели карта обновляется сразу). На 1440×900 и 390×844 звёзды/ветки видимы и не ломают overflow; кликабельная зона звёзд ≥44px (или hit-area), клавиатура.
     - Клик по `constellation` (сфере/хало) — как раньше: выбор сферы/зум на созвездие (deep link `?sphere=`).
     - Клик по `constellation-star` (на карте) выбирает цель (`?sphere=<sphereId>&goal=<goalId>`), приближает созвездие (как выбор сферы) и открывает поповер цели (п.2). Выбор по deep link с `goal` также открывает поповер.
  2. **Поповер цели поверх созвездия:** при выборе цели (клик по `constellation-star` на карте или по `goal-star` в зуме, либо deep link с `goal`) внутри области карты (`galaxy-map`) поверх SVG открывается компактный оверлей `data-testid="goal-popover"` (`role="dialog"`, `aria-label="Цель: <title>"`) — созвездие остаётся видимым позади/вокруг, панель сферы не заменяется и не перекрывается.
     - Содержимое: заголовок `data-testid="goal-popover-title"` (название), описание `data-testid="goal-popover-description"` (текст `goal.description` или «Описание не добавлено», plain text), причина при наличии (опционально), прогресс `data-testid="goal-popover-progress"` через `computeGoalProgress` (например `50%`, «нет данных», при перевыполнении пометка «перевыполнена»; без NaN), бейджи статуса/горизонта, кнопки: `data-testid="goal-popover-edit"` «Редактировать» (открывает существующий GoalFormDialog), `data-testid="goal-popover-add-subgoal"` «Добавить подцель» (только если горизонт не `day`; открывает NodeGoalDialog с parentId=goal.id), `data-testid="goal-popover-close"` (aria-label «Закрыть», 44px).
     - Позиционирование: absolute внутри `.spiral-galaxy-wrap`/карты, z-index выше SVG и кнопок добавления; не шире карты; на мобильном 390×844 ширина ≤ calc(100% - 16px), без горизонтального overflow; не закрывает выбранную звезду/созвездие целиком (компактный, например верхний правый угол карты или рядом со звездой с clamp).
     - Закрытие: кнопка «Закрыть», Escape; после закрытия выбранная цель/URL могут остаться (повторный клик по звезде открывает снова); клик по другой звезде переключает содержимое поповера; фокус при открытии на поповер/кнопку закрытия, возврат фокуса не обязателен, но клавиатура/фокус-видимый.
     - Поповер не ломает существующие `goal-star`/`goal-branch`/`constellation-root-star` в зуме, `root-add-goal`/`goal-add-subgoal`/`node-goal-form`, `wheel-task-add`/`quick-task-form`, панель сферы (вкладки/CRUD/измерения), deep links/Back/Forward, переключатель «Галактика»/«Список», 6 сфер и рукава к узлам; описания-карточки `sphere-callout`/`wheel-callout` остаются удалены; `constellation-backdrop` в зуме (opacity ≤0.35) сохраняется.
  3. Обновить `SpiralGalaxy`/`galaxy.css`/при необходимости новые компоненты (например `GoalPopover.tsx`) в своей зоне. Тесты QA обновят селекторы/сценарии; старые `constellation`-клики и `goal-star` должны продолжать работать (поповер — дополнительный слой).
- **core/ui-daily/release:** изменений кода не требуется.
- **qa (`tests/e2e/**`, `reports/**`):** обновить/добавить тесты (например `19-map-goal-stars-popover.spec.ts`): 1) на основной карте галактики без зума у сферы с целями видны `constellation-star` (data-goal-id) и `constellation-branch` (root→top-level, parent→child), у сферы без целей — 0 звёзд; звёзды/ветки внутри карты, нет overflow/наложений на 1440 и 390; 2) клик по `constellation-star` открывает `goal-popover` поверх карты: title/description/progress (создать числовую цель с измерением для проверки процента, например 100→80 @90 → 50%, и проверить «нет данных» без измерения), кнопка закрытия/Escape закрывают; клик по другой звезде переключает; 3) popover «Редактировать» открывает форму редактирования; «Добавить подцель» создаёт подцель (новая звезда/ветка на карте после возврата/зума, прогресс/структура обновляются); 4) существующие сценарии v1.6 (`18-goal-nodes`, backdrop, no callouts), 01/08/12/17 адаптировать под новые звёзды на карте (constellation по-прежнему кнопка; при клике по звезде открывается поповер — обновить ожидания, не ослаблять); 5) полный регресс desktop+mobile, свежие скриншоты (карта с целями-созвездиями, поповер поверх созвездия с прогрессом, зум, mobile), отчёты `e2e-summary.md`, `web-portal.md`, `SELECTORS.md`.

## Зум-созвездие на заднем плане, создание узлов-целей/подцелей из звёзд, без карточек-описаний (v1.6, правка владельца по скриншотам)
Владелец прислал два скриншота: красным перечёркнуты карточки-описания сфер под галактикой (`sphere-callout`/`wheel-callout`); в приближённом созвездии «созвездие уходит на задний план», и «можно создавать свои узлы "цели" и от узлов ещё узлы "подцели"».
- **ui-galaxy (`src/features/galaxy/**`, `goals/**`, `measurements/**`):**
  1. **Убрать карточки-описания сфер полностью**: удалить блок/сетку `sphere-callout`/`wheel-callout` под спиралью и в приближённом виде (desktop и mobile). Описания сфер остаются в панели сферы и доступны через `aria-description`/`title` узла; визуальных карточек-легенд нет.
  2. **Созвездие — на задний план при зуме:** при выбранной сфере (zoomed) базовый рисунок созвездия (неизменённый path/stars) рендерится приглушённым фоном: `data-testid="constellation-backdrop"` (aria-hidden, opacity ≤ 0.35, за звёздами/ветками в порядке отрисовки); интерактивные узлы — корень (`constellation-root-star`), звёзды целей (`goal-star`), ветки (`goal-branch`) — на переднем плане с высоким контрастом/читаемыми подписями. На спирали (без выбора) узлы-созвездия отображаются как раньше (рисунок внутри узла).
  3. **Создание узлов из приближённого созвездия:**
     - У корня `constellation-root-star` — кнопка `data-testid="root-add-goal"` (aria-label «Создать цель»), открывает диалог новой цели.
     - У каждой звезды цели `goal-star` — кнопка `data-testid="goal-add-subgoal"` с `data-goal-id` (aria-label «Создать подцель: <title>»), открывает диалог подцели; для цели с горизонтом `day` (дальше нельзя) кнопка не рендерится/недоступна.
     - Кнопки — настоящие `<button>` с зоной ≥44px и клавиатурным фокусом, не перекрывают друг друга; на мобильном 390×844 доступны.
     - Диалог `data-testid="node-goal-form"`: поля label «Название» (обязательное, trim непустой), «Описание» (опционально); контекст (родитель/горизонт) показан текстом; submit-кнопка «Создать», отмена «Отмена»/Escape; ошибка пустого названия — role=alert; после успеха диалог закрывается.
     - Создание через домен `validateGoal` + `saveItem('goals', goal)`: новые поля — `title`, `description`, `sphereId` выбранной сферы, `horizon`: для корневой цели `'quarter'`, для подцели — следующий горизонт после родителя (`global→year→quarter→month→week→day`); `parentId`: null для корневой / id родителя для подцели; прочие поля: `metricType:'stages'`, `stages:[]`, `unit:''`, `direction:'increase'`, `baseline:null`, `target:null`, `startState:''`, `targetState:''`, `reason:''`, `status:'active'`, `startDate:null`, `targetDate:null`, `createdAt/updatedAt=nowIso()`, `id=newId()`. Новая цель сразу появляется как `goal-star` и соединяется веткой `goal-branch` (root→новая для корневой; parent→новая для подцели); hash обновляется на `?goal=<newId>`; zум пересчитывается по bbox всех звёзд (новая звезда видна). Можно создавать цепочку: корневая цель → подцель от неё → подцель от подцели (горизонты quarter→month→week→day).
     - Существующие редактирование (`goal-edit`/`GoalFormDialog`), кнопка панели «Создать цель», удаление/архив, измерения/этапы, быстрая постановка задачи (`wheel-task-add`/`quick-task-form`), deep links, список «Список», 6 сфер и рукава с узлами на концах — сохраняются.
  4. Спираль и 6 сфер (v1.5) не менять; дизайны созвездий 0–6 оригинальные + 7-й совместимый.
- **qa (`tests/e2e/**`, `reports/**`):** в тестах v1.5/01/08/17 убрать ожидания карточек-описаний; проверять их отсутствие (0 `sphere-callout`/`wheel-callout` в DOM, описание сферы доступно в панели). Новый/обновлённый спек (например `18-goal-nodes.spec.ts`, desktop+mobile): зум на сферу → `constellation-backdrop` присутствует и приглушён (opacity ≤0.35), корень и цели поверх; кнопка `root-add-goal` → диалог → создать «Цель A» → появляется `goal-star` с веткой от корня, hash `goal=`, зум охватывает новую звезду; у `goal-star` кнопка `goal-add-subgoal` → создать «Подцель B» → звезда + ветка parent→child (data-from-id/goalA,data-to-id/goalB), горизонт month у B (через открытие/редактирование или IndexedDB), повторить ещё подцель C (week); reload — узлы/ветки на месте; пустое название → role=alert, ничего не создано; Escape/Отмена; проверить, что кнопка подцели недоступна для горизонта day (если создаётся цепочка до day); клавиатурная доступность кнопок добавления. Обновить 01/08/17 под отсутствие карточек и backdrop; полный регресс desktop+mobile, свежие скриншоты (спираль без карточек, зум с backdrop и созданными целью/подцелью, mobile), отчёты.
- **core/ui-daily/release:** изменений кода не требуется.

## Спиральная галактика: узлы-созвездия на концах рукавов, 6 сфер (v1.5, правка владельца по скриншоту)
Владелец прислал скриншот спирали с красной разметкой: «узлы на концах в виде созвездий», «убери сферу духовность», «вместо карьера напиши Карьера и финансы». Принятая трактовка: Финансы объединяются с Карьерой в одну сферу «Карьера и финансы»; Духовность удаляется; стартовый набор — **6 сфер**. Все 8 дизайнов созвездий из v1.4 сохраняются неизменными (0–6 оригинальные, 7-й добавленный), просто часть пресетов больше не используется по умолчанию.
- **core (`src/domain/types.ts`, `src/domain/**`, `src/persistence/**`, тесты):**
  - `DEFAULT_SPHERE_PRESETS` (6, порядок для лучей/палитры): 1) `Здоровье` — `#1FAF5B`, patternIndex 0 — «Энергия, самочувствие, оздоровление»; 2) `Карьера и финансы` — `#F51B23`, patternIndex 2 — «Навыки, место работы, карьерный рост, доходы, расходы, активы, пассивы»; 3) `Личностный рост` — `#8FD94F`, patternIndex 3 — «Личностное развитие, реализация потенциала»; 4) `Отдых` — `#CBC3A4`, patternIndex 5 — «Хобби, путешествия, чтение книг, развлечения, сон»; 5) `Отношения` — `#B0127A`, patternIndex 6 — «Отношения с партнёром»; 6) `Семья` — `#F2E735`, patternIndex 7 — «Дети, родители, родственники, близкие друзья».
  - `SPHERE_COLORS` = 6 цветов в этом порядке (для сортировки/новых сфер); `SPHERE_PATTERNS_COUNT` остаётся 8 (дизайны не удалять); `SpherePreset` без изменений.
  - IndexedDB version 3 (`meta.schemaVersion=3`): миграция v2→v3 заменяет **нетронутый** набор из 8 дефолтов v1.3 (точное совпадение имён/цветов/описаний/patternIndex, не архивные, без ссылок из goals/notes) на новые 6 пресетов; кастомизированные/используемые сферы не трогать. v1→v3 через последовательные шаги (v1 untouched 7 → v2 8 → v3 6; если на v2 появились ссылки/изменения — v3 ничего не меняет). Тесты обновить (fresh seed 6, миграции v1→v3, v2→v3, кастом не трогается, backup/Task без изменений).
- **ui-galaxy (`src/features/galaxy/**`):**
  - Геометрия спирали: **по одному спиральному рукаву на каждую активную сферу** (рукав начинается у ядра, закручивается наружу; для N активных сфер N рукавов, для 6 дефолтов — 6). Каждый рукав заканчивается **узлом-созвездием**: центр узла = конец рукава; узел — круглая звёздная область с гало цвета сферы, внутри — неизменённый рисунок созвездия (`CONSTELLATION_PATTERNS[patternIndex % 8]`, path/stars 0–6 как в v1.4/оригинале), подпись сферы рядом. Никаких пирогов/секторов. Декоративные дополнительные рукава/пыль можно оставить фоном, но основные рукава с узлами — по числу сфер.
  - Разметка для тестов: `data-testid="spiral-galaxy"` (svg, в `galaxy-map`), `data-testid="spiral-arm"` c `data-sphere-id` (path рукава; последняя точка пути совпадает с центром узла), `data-testid="constellation"` c `data-sphere-id`, `data-x`, `data-y` (центр узла), `role=button`, `aria-label="Сфера: <name>"`, `aria-pressed`; внутри — `constellation-pattern` с `data-pattern-index` и оригинальным `path.constellation-path`; подписи/`data-testid="constellation-label"`; описания-`sphere-callout`/легенда сохраняются.
  - Узлы распределены по кругу равномерно (углы начала рукавов), рукава не пересекают чужие узлы; на 1440×900 и 390×844 нет наложений подписей/горизонтального overflow, все узлы кликабельны (44px зона), клавиатура Enter/Space. Ядро «Моя жизнь / Стратегия» можно оставить в центре.
  - Сохранить: 8 дизайнов созвездий (не менять path/stars), зум на созвездие по bounding box корня+целей, `constellation-root-star`, `goal-star`, `goal-branch` (реальные parent-child), пустая сфера/подсказка, панель сферы/вкладки/CRUD/измерения, постановку задачи из галактики (`wheel-task-add`/`quick-task-form`), deep links `#/galaxy?sphere=&goal=` и Back/Forward, отсутствие сайдбара, переключатель «Галактика» (default) / «Список» (полноэкранный список с архивом). Старые Wheel-остатки не возвращать.
- **qa (`tests/e2e/**`, `reports/**`):** остановить/перевести v1.4-прогон на v1.5. Обновить все спеки под 6 дефолтов и новые имена (01/03/05/06/08/12/16/17 и др.): нет сфер «Духовность» и отдельной «Финансы»; есть «Карьера и финансы»; 6 узлов-созвездий; проверить `spiral-arm`: число рукавов = числу активных сфер (6), у каждого рукава есть `data-sphere-id`, конец пути рукава совпадает с центром (`data-x`,`data-y`) его узла-созвездия; узлы по кругу равномерно; оригинальные path 0–6 не изменены (фикстура), узлы содержат `constellation-pattern`; зум/цели/ветки/пустая сфера/quick-task/deep links/список/клавиатура/overflow/44px; полный регресс desktop+mobile, свежие скриншоты спирали (default с 6 узлами на концах рукавов, zoomed system, mobile), обновить `reports/e2e-summary.md`, `reports/web-portal.md`, `SELECTORS.md`. Сообщать реальные результаты/баги.
- **release:** без изменений кода до отдельного решения о релизе APK/Pages (Pages обновится после пуша Lead).

## Спиральная галактика и созвездия (v1.4, уточнение владельца)
Владелец уточнил: вернуть галактическую основу — **созвездия как основу для веток**, дизайн созвездий не изменять; каждое созвездие масштабируется по своим звёздам (узел-звезда, от него идут цели — другие звёзды системы); всё закрутить в виде **спиральной галактики**. Колесо-пирог v1.3 заменяется спиральной галактикой; 8 сфер, цвета, описания, задача из выбранной сферы, отсутствие бокового списка и список-альтернатива сохраняются.
- **ui-galaxy (`src/features/galaxy/**`, `goals/**`, `measurements/**`):**
  - Восстановить дизайн созвездий из истории git (`git show 0f321d6:src/features/galaxy/constellations.ts`): `CONSTELLATION_PATTERNS` 0–6 оставить **без изменений** (те же path/stars); для `patternIndex 7` (Семья) добавить 8-й рисунок в том же стиле (не меняя 0–6) либо использовать `patternIndex % 7` — дизайн первых семи не менять. `GalaxyMap`/`constellations` можно вернуть из истории как основу.
  - Главный вид (default, `data-testid="galaxy-map"`): SVG **спиральная галактика** `data-testid="spiral-galaxy"`: тёмный космос, звёздное поле, светящееся ядро (подпись «Моя жизнь / Стратегия» или просто ядро), 2–3 спиральных рукава (дуги/градиентные ленты), 8 сфер-созвездий размещены вдоль рукавов (радиус и угол по спирали; вращение/масштаб созвездия подстраиваются под касательную рукава, но форма рисунка созвездия не меняется). Для N активных сфер — N созвездий на рукавах.
  - Каждое созвездие — кликабельная кнопка (`role=button`, `aria-label="Сфера: <name>"`, `data-testid="constellation"`, `data-sphere-id`, `aria-pressed` при выборе, клавиатура Enter/Space); рядом название сферы; описания сфер остаются доступны (callout-подписи/легенда `data-testid="sphere-callout"` или в панели, без наложений на 390×844). Вид по умолчанию — «Галактика»; переключатель видов `Галактика` / `Список` (полноэкранный список с архивом — без изменений, `data-testid="sphere-list"` и т.д.).
  - **Зум по звёздам:** клик по созвездию → плавный zoom/pan (CSS transform или viewBox; reduced-motion — без анимации) к выбранной системе; в приближении показывается **узел-корень** созвездия (`data-testid="constellation-root-star"`, звезда-ядро сферы; дизайн созвездия сохраняется как его основа/подложка) и **звёзды целей** — `data-testid="goal-star"`, `data-goal-id`, `role=button`, `aria-label` с названием цели; цели верхнего уровня (parentId=null) соединены веткой с корнем, дочерние — с родительской звездой (`data-testid="goal-branch"`, линии только реальных parent-child связей, без фиктивных). Позиции звёзд — радиально/по слоям иерархии; масштаб/центрирование зума вычисляются по bounding box всех звёзд системы (root + goals) с отступами, поэтому при добавлении цели/ветки созвездие масштабируется, чтобы все звёзды были видны; пустая сфера — корень + пустое состояние/подсказка «Поставить цель». Клик по звезде цели открывает её детали/выделяет (deep link `#/galaxy?sphere=&goal=`), панель сферы с вкладками Цели/Задачи/Итоги/Заметки и CRUD сохраняется.
  - Deep links `#/galaxy?sphere=<id>&goal=<id>`: прямой вход открывает спираль → зум на созвездие/звезду цели; Back/Forward работают (Back из созвездия → спираль/карта).
  - **Постановка задачи из галактики:** сохранить кнопку `data-testid="wheel-task-add"` «Поставить задачу» у выбранной сферы/созвездия и диалог `data-testid="quick-task-form"` (Название задачи/Дата/Цель выбранной сферы или «Без цели», submit «Добавить задачу», Task с `sphereId`) — поведение v1.3 без изменений.
  - Цели/измерения/этапы/графики/CRUD сфер и целей/архив/удаление с подтверждением сохранить; `Wheel.tsx`/`wheelGeometry.ts` заменить/переиспользовать геометрию; сайдбара нет.
- **core:** изменений данных не требуется (сферы/цели/`Task.sphereId` уже достаточны); не трогать домен/persistence, кроме необходимости — согласовать с Lead.
- **ui-daily:** изменений не требуется (задачи с `sphereId` уже отображаются).
- **qa (`tests/e2e/**`, `reports/**`):** обновить 01-galaxy / 08 / 12 / 16 под спиральную галактику и созвездия: 8 созвездий по умолчанию на спирали, рисунки созвездий сохранены (проверить исходные path/наличие 7 оригинальных дизайнов/уникальность), нет сайдбара, выбор/зум, корневая звезда + goal-star/ветки для целей (создать цель и дочернюю цель; проверить, что звёзды и ветки присутствуют, все в пределах viewport/зума, зум учитывает новые звёзды), пустая сфера, deep links/Back/Forward, quick task 16 (селекторы `wheel-task-add`/`quick-task-form` сохраняются), список-альтернатива, клавиатура/overflow/44px, полный регресс desktop+mobile, свежие скриншоты спирали (default, zoomed с целями/ветками, mobile), обновить отчёты.
- **release:** код не менять; после приёмки Lead обновит Pages (push main) и при необходимости выпустит APK (v0.3.0) по отдельному решению.

## Колесо сфер жизни (v1.3, по референсу владельца)
Владелец прислал образец «Сферы жизни» (8 секторов с цветами и подписями). Требования: колесо заполнить по образцу; постановка задачи прямо из колеса; убрать боковой список; колесо — центральный элемент.
- **Стартовые сферы (fresh profile):** 8 сфер в порядке часовой стрелки от верха (первая граница — вертикально вверх):
  1. `Здоровье` — «Энергия, самочувствие, оздоровление» — `#1FAF5B`
  2. `Финансы` — «Доходы, расходы, активы, пассивы и т.д.» — `#6A2C91`
  3. `Карьера` — «Навыки, место работы, карьерный рост» — `#F51B23`
  4. `Личностный рост` — «Личностное развитие, реализация потенциала» — `#8FD94F`
  5. `Духовность` — «Душевное состояние, эмоции и пр.» — `#35B6F2`
  6. `Отдых` — «Хобби, путешествия, чтение книг, развлечения, сон» — `#CBC3A4`
  7. `Отношения` — «Отношения с партнёром» — `#B0127A`
  8. `Семья` — «Дети, родители, родственники, близкие друзья» — `#F2E735`
  Цвета — палитра `SPHERE_COLORS` (8 цветов); `patternIndex` 0..7 (можно оставить для совместимости). Текст на светлых секторах (жёлтый, бежевый, салатовый) — тёмный, на тёмных — белый.
- **core (владелец `src/domain/types.ts` в этой задаче, `src/domain/**`, `src/persistence/**`):** обновить `DEFAULT_SPHERE_PRESETS`, `SPHERE_COLORS`, `SPHERE_PATTERNS_COUNT`; `Task.sphereId?: ID | null` (optional, обратная совместимость), `createTask({..., sphereId?: ID | null})` сохраняет `sphereId`, `validateTask(task, goals, spheres?)` проверяет ссылку при наличии; `validateBackup` принимает отсутствие `sphereId` и проверяет ссылку, если поле задано; `SCHEMA_VERSION` остаётся 1. Миграция IndexedDB version 2: если существующие сферы точно равны старым 7 стартовым (имена/цвета/пустые описания, не архивные) и на них нет ссылок из goals/notes → заменить на новые 8; иначе существующие сферы не трогать (данные пользователя сохраняются); `meta.schemaVersion=2`. Тесты на сид 8 сфер, миграцию (старые дефолты → 8; кастомизированные → без изменений), optional sphereId в backup/tasks. Сообщить ui-galaxy/ui-daily/qa точные экспорты.
- **ui-galaxy (`src/features/galaxy/**`, `goals/**`, `measurements/**`):** заменить карту-галактику на **центральное колесо сфер** по образцу: 8 равных секторов (динамически N активных сфер, по умолчанию 8 пресетов), цвета сфер, названия внутри секторов, подписи-описания (callout-боксы вокруг колеса на широком экране; на 390px — компактно без горизонтального скролла/наложения), кнопка «Создать сферу»; клик/тап/клавиатура по сектору выбирает сферу (aria-label «Сфера: <name>», data-testid="wheel-segment", data-sphere-id, aria-pressed). **Убрать боковой список** (`.galaxy-side`/aside): колесо центрировано и занимает главную область; переключатель видов `Колесо` (по умолчанию) / `Список` — список остаётся отдельным полноэкранным альтернативным видом для доступности/архива (data-testid="sphere-list" и т.д.), не сайдбаром. Панель сферы (data-testid="sphere-panel": вкладки Цели/Задачи/Итоги/Заметки, действия Редактировать/Архивировать|Восстановить/Удалить, копирование ссылки) показывать под/рядом с колесом, не скрывая колесо как центр; deep links `#/galaxy?sphere=&goal=` сохранить. **Быстрая постановка задачи из колеса:** у выбранной сферы (панель/тулбар рядом с колесом) кнопка `data-testid="wheel-task-add"` «Поставить задачу» → диалог `data-testid="quick-task-form"`: поля label «Название задачи», «Дата» (default сегодня), «Цель» (select: «Без цели» + цели выбранной сферы); submit «Добавить задачу»; создаёт Task через домен с `sphereId` выбранной сферы, `goalId` (или null), `date`, `status='planned'`; сохраняет через useData().saveItem('tasks', ...) и остаётся на колесе; показывает статус (role=status) или обновляет вкладку «Задачи»; валидация названия/даты. Старые возможности целей/измерений/этапов/CRUD сохранить. Селекторы старых тестов 01-galaxy обновляются QA под колесо.
- **ui-daily (`src/features/today/**`, ...):** задачи, созданные из колеса (с `sphereId`, возможно без `goalId`), отображать в «Сегодня»/периодах/итогах как обычно; на карточке задачи показывать сферу (название по `sphereId`), если цели нет или дополнительно; при создании задачи из «Сегодня» с выбранной целью можно проставлять `sphereId` цели (если просто); существующие селекторы/тесты 04/11 сохранить.
- **qa (`tests/e2e/**`, `reports/**`):** обновить 01-galaxy (и 08/12 при необходимости) под новую UX: колесо по умолчанию с 8 сферами/подписями, нет бокового списка (aside отсутствует; список только по переключателю «Список»), выбор сектора, deep links, CRUD, архивирование через список; новый спек `16-wheel-quick-task.spec.ts`: выбрать сектор → «Поставить задачу» → форма (название/дата/цель) → сохранить → задача видна в «Сегодня» на выбранной дате и привязана к сфере/goal; проверить desktop 1440×900 + mobile 390×844, отсутствие overflow, клавиатуру, контраст/подписи; полный регресс, свежие скриншоты колеса, обновить `reports/e2e-summary.md`/`reports/web-portal.md`.
- **release:** изменений кода не требуется до отдельного решения о релизе APK; Pages передеплоится автоматически после пуша Lead.

## Подпись и релиз (v1.1)
- Release-keystore сгенерирован Lead и лежит **вне репозитория** (`D:\Life-Galaxy-secrets\`); в GitHub Actions secrets репозитория уже заданы `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS=life-galaxy`, `ANDROID_KEY_PASSWORD`. В репозиторий keystore/пароли не копировать.
- Ветка/тег: релиз собирается workflow на тег `v*`; версия приложения должна совпадать с тегом без `v` (например `0.1.0`).
- Проверка обновлений — только вручную кнопкой в настройках (без автопроверки при запуске).
