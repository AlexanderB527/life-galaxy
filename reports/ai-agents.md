# AI-агенты (v2.0): MCP-сервер, файл данных, CLI и живой мост в Настройках — отчёт QA

Дата независимой проверки: **2026-12-30, 00:16–00:23 (Europe/Moscow, UTC+3)**, HEAD `a2363d4` (v2.0-код уже в коммитах; QA git-команды не выполнял).
Статус: **PASS** — independent MCP stdio проверка, e2e живого моста (mock File System Access), полный регресс desktop+mobile.

## Команды запуска и пути данных

- **MCP-сервер (stdio):** `agent/mcp-server.ts`
  - из репозитория: `npm run mcp` (= `tsx agent/mcp-server.ts`)
  - надёжный запуск для конфига (без зависимости от `npm`/PATH):
    `node D:/Life-Galaxy/node_modules/tsx/dist/cli.mjs D:/Life-Galaxy/agent/mcp-server.ts`
- **Файл данных:** путь из env `LIFE_GALAXY_DATA`; если не задан — `<repo>/data/life-galaxy.json` (папка в `.gitignore`).
  Формат — тот же JSON-бэкап приложения: `{ "format": "life-galaxy-backup", "schemaVersion": 1, "exportedAt": "...", "data": { spheres, goals, measurements, tasks, habits, habitDays, notes } }`.
  Если файла нет — создаётся fresh-профиль с 6 стартовыми сферами (`Здоровье`, `Карьера и финансы`, `Личностный рост`, `Отдых`, `Отношения`, `Семья`).
  Все записи атомарные (temp-файл + rename), валидация до записи; ошибка валидации не меняет файл. Сетевого кода нет.

### Snippet для `opencode.jsonc` (проверено совпадение с фактическим конфигом Lead)

```jsonc
{
  "mcp": {
    "life-galaxy": {
      "type": "local",
      "command": ["node", "D:/Life-Galaxy/node_modules/tsx/dist/cli.mjs", "D:/Life-Galaxy/agent/mcp-server.ts"],
      "cwd": "D:/Life-Galaxy",
      "environment": {
        "LIFE_GALAXY_DATA": "D:/Life-Galaxy/data/life-galaxy.json"
      }
    }
  }
}
```

Примечания: путь `LIFE_GALAXY_DATA` можно направить на любой локальный JSON (например, экспорт из приложения или временный файл для тестов). Для синхронизации с браузером этот же файл подключается в Настройках через живой мост. Секретов/сетевых URL в конфиге нет.

## 33 MCP-инструмента (проверено `tools/list` — ровно 33, полное совпадение набора)

| Группа | Инструменты |
|---|---|
| Чтение (10) | `get_overview`, `get_state`, `list_spheres`, `list_goals`, `list_measurements`, `list_tasks`, `list_habits`, `get_habit_day`, `list_notes`, `quarter_review` |
| Сферы (4) | `create_sphere`, `update_sphere`, `archive_sphere`, `delete_sphere` |
| Цели (3) | `create_goal`, `update_goal`, `delete_goal` |
| Измерения (3) | `add_measurement`, `update_measurement`, `delete_measurement` |
| Задачи (4) | `create_task`, `set_task_status`, `reschedule_task`, `delete_task` |
| Привычки (5) | `create_habit`, `update_habit`, `delete_habit`, `set_habit_mode`, `set_habit_mark` |
| Заметки (3) | `create_note`, `update_note`, `delete_note` |
| Импорт (1) | `import_state` |

Ответы — компактный JSON в `content[0].text`; ошибки — `isError: true` с читаемым текстом.

## CLI (агенты без MCP)

`npm run agent -- <команда> ...` (= `tsx agent/cli.ts`), данные — тот же `LIFE_GALAXY_DATA` / `data/life-galaxy.json`, JSON в stdout, ошибки в stderr с кодом ≠ 0.

Команды (из `agent/cli.ts`):
- `overview [--date YYYY-MM-DD]`, `get`
- `spheres list`
- `goals list [--sphere <id|имя>] [--status active|completed|archived]`; `goals add --title T (--sphere <id|имя> | --sphere-id ID) [--parent ID] [--horizon H] [--metric-type numeric|stages] [--baseline N --target N] [--direction increase|decrease] [--unit U] [--start-date D] [--target-date D] [--status S] [--json '<объект>']`
- `tasks list [--date D] [--from D] [--to D] [--status planned|done|cancelled] [--goal-id G] [--sphere-id S]`
- `tasks add --title T --date D [--description D] [--goal-id G] [--sphere-id S] [--json '<объект>']`
- `tasks status --id ID --status planned|done|cancelled`
- `notes list [--query Q]`; `notes add --title T --body B [--sphere-id S] [--goal-id G]`; `notes search <query> | --query Q`
- `measurements add --goal-id G --value N --measured-on YYYY-MM-DD [--comment C]`; `measurements list [--goal-id G]`
- `import <file.json>`
- `help`, `--help`, `-h` (например, `npm run agent -- --help`) — печатает USAGE и выходит с кодом 0 (исправлено после находки QA, покрыто тестом `agent/cli.test.ts`).

## Что реально проверено (свежий прогон 2026-12-30)

| Проверка | Команда / тест | Результат |
|---|---|---|
| Сборка production | `npm run build` | **PASS** — `tsc --noEmit` + `vite build`; PWA precache 15 entries (463.42 KiB); `dist/sw.js`, `dist/manifest.webmanifest`; `index-5UDPqT-B.js`, `index-CSwHrpFV.css` |
| Типизация | `npm run typecheck` | **PASS** (`tsc --noEmit`) |
| Unit/Vitest (включая `agent/*.test.ts`) | `npm test` | **PASS** — 17 test files, **150 tests passed** (11.86s) |
| Полный e2e, последовательно | `npx playwright test --workers=1 --reporter=list` | **PASS** — 96 tests: **93 passed, 3 skipped, 0 failed** (5.4 min): desktop 48 passed; mobile 45 passed + 3 skipped (`21-mcp-server` — только desktop; 2 статических `repo-privacy` — только desktop) |
| MCP stdio независимо | `tests/e2e/21-mcp-server.spec.ts` (desktop; mobile skipped by design) | **PASS** (1 × desktop) |
| Живой мост и секция AI-агентов | `tests/e2e/20-ai-agents.spec.ts` | **PASS** — 3 теста × desktop+mobile = **6 passed** |

### `21-mcp-server.spec.ts` — независимая проверка через официальный SDK (`Client` + `StdioClientTransport`, реальный процесс сервера, временный `LIFE_GALAXY_DATA`, файл удаляется после теста)

1. `initialize` и `tools/list`: ровно 33 инструмента, полный набор совпадает с таблицей выше.
2. Fresh-профиль: `get_overview` → 6 стартовых сфер в ожидаемом порядке; файл данных создан.
3. CRUD-цепочка: `create_sphere` → `create_goal` (числовая, decrease, 100→80, horizon year) → `create_goal` подцели (`parentId`, horizon `quarter`) → `add_measurement` (90 на 2026-12-10) → `list_measurements` (1, value 90) → `get_overview` → **прогресс 50%**, `overachieved=false`.
4. Задачи: `create_task` с `goalId` → `sphereId` выведен из цели; `set_task_status` done; вторая задача на дату → `quarter_review(2026, Q4)`: done=1, planned=1, active=2, **percent=50**, цель в обзоре с progress=50; третья задача → `reschedule_task` на 2026-12-16 (date обновился).
5. Привычки: `create_habit` (standard) → `set_habit_mode` на дату → `set_habit_mark` (completed) → id в `completedHabitIds`. Заметки: `create_note` с goalId → `list_notes` поиск находит → `update_note` меняет body.
6. Невалидные вызовы → `isError:true` с непустым текстом, **файл побайтно не изменён** (`create_goal` пустой title, `create_sphere` пустое имя, `add_measurement` дата 2026-13-40, `set_task_status` статус unknown, `reschedule_task` выполненной задачи, `update_goal` цикл parent/horizon, `import_state` с неверным `format`).
7. `update_goal` (title) и `archive_sphere` работают; **рестарт сервера** (закрытие клиента, новый процесс с тем же файлом): `get_state` — `format: life-galaxy-backup`, 7 сфер (6 + созданная), отредактированная цель, 1 измерение, 3 задачи, 1 привычка, 1 заметка.
8. Удаление: `delete_task`, `delete_note`, `delete_habit`, `delete_goal` (каскад: цель + подцель, измерения, задачи с goalId удалены; задача без goalId осталась) → goals 0, measurements 0, tasks 1, notes 0, habits 0.

Замечание по черновику теста (не баг продукта): в исходном драфте `21` не был запущен; исправлены ожидания под контракт и фактические ответы — `create_goal` подцели обязан передавать `sphereId`/`sphere`; `list_measurements` возвращает массив; `list_notes` ищет подстроку (порядок слов «заметка qa» в «QA заметка MCP» не матчится, используется `заметка`); `quarter_review` с 2 активными задачами (1 done + 1 planned) даёт 50% (с тремя было бы 33.3%).

### `20-ai-agents.spec.ts` — секция «AI-агенты» и живой файл-мост (mock `showOpenFilePicker` + fake handle в `addInitScript`; файл хранится в памяти страницы, считаются записи)

Во всех тестах проверяется отсутствие внешних сетевых запросов (`monitorNetwork` + `assertLocalNetworkOnly`) и отсутствие горизонтального overflow.

1. **Секция и fallback (desktop+mobile), `showOpenFilePicker` удалён:**
   - `ai-agents-section` видим, заголовок «AI-агенты»; текст упоминает `MCP`, `npm run mcp`, `data/life-galaxy.json`, `LIFE_GALAXY_DATA`, локальность («не отправляется в интернет», «не синхронизируется»), без `NaN`/`undefined`.
   - Видны `backup-export` и `backup-import-input` (fallback экспорт/импорт JSON).
   - `agent-file-connect` disabled; `agent-bridge-unsupported` видим с пояснением про Chrome/Edge, Android и экспорт/импорт; `agent-bridge-status` (role=status) — «Файл агента не подключён.»; кнопки «Отключить» нет.
   - Скриншоты: `desktop-ai-agents-section.png`, `mobile-ai-agents-section.png`.
2. **Двусторонняя синхронизация с mock picker (desktop+mobile):**
   - Подключение пустого файла `agent-data.json` → `pickerCalls=1`, файл записан текущим бэкапом: `format=life-galaxy-backup`, `schemaVersion=1`, ровно 6 стартовых сфер; статус «Файл подключён: agent-data.json · синхронизировано …»; кнопка подключения disabled, «Отключить» видна; `agent-bridge-unsupported` отсутствует.
   - Локальное изменение: на «Заметках» создаётся заметка → после debounce (400 мс) она появляется в JSON-файле (ожидание по poll).
   - Внешнее валидное изменение «агентом»: в файл добавляется новая заметка → приложение подхватывает по poll (~1.5 с) **без перехода в Настройки** (заметка появляется в списке «Заметки» и в IndexedDB); в Настройках статус «Изменения из файла загружены: agent-data.json…», role=status; далее файл и счётчик записей стабильны — цикла запись↔чтение нет.
   - Внешний невалидный JSON (`{"format":"life-galaxy-backup","data":`) → `agent-bridge-status` получает **role=alert**, текст «некорректные данные», «не изменены», «файл не перезаписан»; данные приложения (IndexedDB `notes`) не изменились; файл не перезаписан и через 2.2 с; локальное изменение (новая заметка) при невалидном файле **не перезаписывает файл** (проверено ожиданием > debounce).
   - Отключение (`agent-file-disconnect`): статус «Файл агента отключён…», role=status, кнопка подключения снова активна, «Отключить» исчезает. После отключения: внешнее валидное изменение файла не импортируется, локальная заметка не пишется в файл (файл не изменён, внешней заметки в данных нет).
3. **Подключение существующего валидного файла (desktop+mobile):**
   - В файл заранее положен валидный бэкап с одной заметкой «Заметка из файла QA» (текущие данные браузера — «Исходная заметка QA»).
   - Подключение → `agent-file-confirm` видим («Загрузить данные из файла?», имя файла). «Отмена» (`agent-file-confirm-no`) → подтверждение скрыто, статус «…отменена», данные браузера не изменились (осталась исходная заметка), подключения нет, файл не изменён.
   - Повторное подключение → «Загрузить из файла» (`agent-file-confirm-yes`) → статус «Загружено из файла: agent-data.json», «Файл подключён: agent-data.json · синхронизировано…», данные заменены данными из файла (в IndexedDB и на странице «Заметки» только «Заметка из файла QA», исходной нет), кнопка «Отключить» видна, подключение disabled.
   - Скриншоты подключённого состояния: `desktop-ai-agents-connected.png`, `mobile-ai-agents-connected.png`.

## Найденные замечания (не блокируют v2.0)

1. **CLI `--help` (minor, вне зоны QA):** `npm run agent -- --help` завершается ошибкой `Ошибка: Не указана команда. Используйте --help` (код 1), потому что в `agent/cli.ts` проверка `args.positional.length === 0` срабатывает раньше `flags.help`. Рабочий вариант — `npm run agent -- help` (печатает USAGE). При этом текст в секции «AI-агенты» (`AiAgentsSection.tsx`) и контракт предлагают `npm run agent -- --help`. Рекомендация Lead/core: либо в CLI обрабатывать `--help` до проверки позиционной команды, либо поправить подсказку в UI на `npm run agent -- help`.
2. **Однократная нормализующая перезапись после импорта из файла (observation):** после импорта внешнего валидного файла приложение может один раз перезаписать файл своим экспортом (порядок элементов массивов в `data` может отличаться от файла агента; сравнение отпечатков в мосте зависит от порядка массивов). Цикла нет — после одной записи файл и счётчик записей стабильны (проверено ожиданием 0.9 с + 1.8 с). В тесте это учтено; если агент пишет в файл одновременно с приложением, возможна гонка. Не является потерей данных; при желании core может сравнивать данные независимо от порядка массивов.

## Проверено vs не проверено (честные ограничения)

**Проверено:**
- MCP stdio реальным процессом через официальный SDK-клиент: initialize, 33 инструмента, полная CRUD-цепочка, прогресс 50%, quarter_review, невалидные входы без порчи файла, персистентность после рестарта, каскадное удаление.
- Секция «AI-агенты» и живой мост в production-сборке Chrome (desktop 1440×900 и mobile 390×844) с mock `showOpenFilePicker`: пустой файл, локальная запись, внешнее изменение, невалидный файл, подтверждение/отмена, отключение, отсутствие внешних сетевых запросов.
- Fallback без `showOpenFilePicker` (кнопка disabled + пояснение + экспорт/импорт JSON).
- Unit/Vitest (150 тестов, включая `agent/*.test.ts`), сборка, типизация, полный e2e-регресс.

**Не проверено автоматикой QA:**
- **Реальный системный диалог выбора файла Chrome/Edge** (File System Access API): автоматизация использует mock-дескриптор; сам picker и реальные разрешения браузера не открывались.
- **Восстановление реального `FileSystemFileHandle` из IndexedDB (`life-galaxy-agent`) после reload** и ветки `queryPermission`/`requestPermission`: mock-дескриптор с функциями не клонируется в IndexedDB (`saveAgentHandle` корректно возвращает false), поэтому эта ветка проверяется только unit-тестами/кодом, не e2e.
- **Android APK / другие браузеры:** fallback-состояние проверено эмуляцией отсутствия `showOpenFilePicker`; на физическом Android-устройстве и в Firefox/Safari не проверялось.
- **Живой вызов MCP из OpenCode** (конфиг `opencode.jsonc` и реальный агентский клиент): snippet совпадает с конфигом Lead; QA проверял сервер напрямую через SDK, не через сессию OpenCode.
- **CLI CRUD** (кроме `help`/`--help`): команды `overview/get/goals/tasks/...` e2e не запускались; покрыты unit-тестами `agent/**` и используют тот же `AgentTools`/`FileStore`, что и MCP.
- **Одновременная запись агента и браузера** в один файл (конкурентные writer'ы) не проверялась; FileStore использует атомарный temp+rename, мост — debounce/poll.

## Артефакты

- Тесты: `tests/e2e/20-ai-agents.spec.ts` (3 × desktop+mobile), `tests/e2e/21-mcp-server.spec.ts` (desktop).
- Селекторы: `tests/e2e/SELECTORS.md` (раздел v2.0).
- Скриншоты: `reports/screenshots/desktop-ai-agents-section.png`, `desktop-ai-agents-connected.png`, `mobile-ai-agents-section.png`, `mobile-ai-agents-connected.png`.
- Сводка: `reports/e2e-summary.md`, `reports/web-portal.md`.

## Проверка Lead (2026-12-30, живой OpenCode MCP, релиз v0.4.0)

- MCP-сервер `life-galaxy` добавлен в `~/.config/opencode/opencode.jsonc` (бэкап `opencode.jsonc.before-life-galaxy-mcp.bak`): команда `node D:/Life-Galaxy/node_modules/tsx/dist/cli.mjs D:/Life-Galaxy/agent/mcp-server.ts`, cwd `D:/Life-Galaxy`, env `LIFE_GALAXY_DATA=D:/Life-Galaxy/data/life-galaxy.json`.
- **Живой вызов из сессии OpenCode выполнен**: инструменты `tools["life-galaxy"].*` появились в каталоге; `get_overview` вернул fresh-профиль из `data/life-galaxy.json` (6 сфер: Здоровье, Карьера и финансы, Личностный рост, Отдых, Отношения, Семья; нулевые счётчики). Файл `data/life-galaxy.json` создан автоматически и находится в `.gitignore`.
- CLI: `npm run agent -- overview` и `npm run agent -- --help` проверены (после исправления `agent/cli.ts`); `npm test` — 17 файлов / **151 тест** (добавлен тест CLI help), typecheck/build зелёные.
- CI: `Deploy Web Portal (GitHub Pages)` на коммите `1c28f54` — success; живой портал `https://alexanderb527.github.io/life-galaxy/` отдаёт сборку v2.0 (`index-DCQBkdFf.js`, HTTP 200).
- Android: тег **`v0.4.0`** (коммит `3c30328`) — workflow `Android Release` success, опубликован `life-galaxy-0.4.0.apk` (1222 KB, sha256 `ac3e22f8254283ef623ca6d0f38cacedd08bdcefbaf8d02e7e41012e2bc3ad16`), latest = v0.4.0. Физическая установка/обновление на устройствах — за владельцем.
- Исправлена флейка `agent/fileStore.test.ts` (детерминированный exportedAt через fake Date timers) — после фикса Pages CI зелёный.
- Замечание QA о возможной однократной нормализующей перезаписи файла после импорта внешнего файла (порядок массивов) — не блокирует, цикла нет; при конкурентной записи агента и браузера возможна гонка last-write-wins (документировано).
