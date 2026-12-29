# Веб-портал Life Galaxy — отчёт QA (v1.2–v2.0)

Дата проверки: **2026-12-30, 00:16–00:23 (Europe/Moscow, UTC+3)** — финальный полный прогон v2.0 (AI-агенты: MCP/CLI/мост в Настройках), app 0.2.0, HEAD `a2363d4`, все портальные тесты зелёные (ранее: v1.2 20:44–20:59; v1.3 21:52–21:56; v1.4 22:12–22:16; v1.5/v1.6 22:47–22:51; v1.7 23:26–23:31; v1.8 23:53–23:58; 2026-12-29)  
Статус: **PASS (локальная верификация)** — веб-портал (root + GitHub Pages subpath `/life-galaxy/`),
deep links, история браузера, синхронизация вкладок одного браузера, блок «Веб-портал в браузере»
и полный регресс desktop 1440×900 + mobile 390×844 прошли на production-сборке v2.0 (96 tests: 93 passed, 3 skipped, 0 failed).
Онлайн-деплой из QA-сессии не выполнялся; **позже Lead задеплоил и проверил публичный URL** (см. раздел
«Проверка живого GitHub Pages» ниже): на момент проверки live работала версия v1.3 (workflow run `52589242990` — success,
`https://alexanderb527.github.io/life-galaxy/` отдаёт колесо сфер, HTTP 200, ассеты/манифест/SW под `/life-galaxy/`).
Live-скриншот `reports/screenshots/desktop-portal-live-pages.png` относится к v1.3 (до спирали v1.4–v1.6); актуальный live v1.6
появится после редеплоя Lead.
Android APK/физические устройства — вне этого прогона (см. `reports/android-manual-checklist.md`).

## Проверка живого GitHub Pages (Lead, 2026-12-29 ~21:48 MSK, v1.3; исторический раздел)

- Workflow `Deploy Web Portal (GitHub Pages)` на коммите `6ca2583` (v1.3 «Колесо сфер»): **success** (run `52589242990`; jobs Build PWA for /life-galaxy/ + Deploy to GitHub Pages). Ранее v1.2: run `52579903663` success. Для v1.4 (спираль) live-деплой на момент отчёта ещё не выполнялся.
- `GET https://alexanderb527.github.io/life-galaxy/` → **200**, ассеты и manifest/sw под `/life-galaxy/` (200).
- Manifest: `start_url=/life-galaxy/`, `scope=/life-galaxy/`, `display=standalone`, 3 иконки с путями `/life-galaxy/pwa-*.png`; `sw.js` содержит scope/precache под `/life-galaxy/`.
- Headless Chrome (Playwright CLI, свежий профиль) открыл живой URL: отрендерилось центральное колесо из 8 цветных секторов (Здоровье, Финансы, Карьера, Личностный рост, Духовность, Отдых, Отношения, Семья) с подписями-описаниями по бокам, без бокового списка; скриншот — `reports/screenshots/desktop-portal-live-pages.png`. Позже версия поднята до `0.2.0` (APK-релиз v0.2.0), код портала тот же.

## Окружение

| Компонент | Версия |
|---|---|
| ОС | Windows (win32) |
| Node.js / npm | v24.18.0 / 11.16.0 |
| Playwright / Chrome | 1.66.1 / Google Chrome 159.0.8154.113 (`channel: 'chrome'`) |
| Vite | 7.3.8 |
| App version | 0.2.0 (`package.json`, финальные прогоны v1.3–v1.8; первичный v1.2-прогон шёл на 0.1.1) |
| Root preview | http://127.0.0.1:4173 (`npm run preview -- --port 4173 --strictPort --host 127.0.0.1`, base `/`) |
| Subpath preview | динамический порт, `http://127.0.0.1:<port>/life-galaxy/` (тест 15, `APP_BASE=/life-galaxy/`) |

## Команды и фактические результаты

| Команда | Результат |
|---|---|
| `npm run build` | **PASS** (v1.8, 23:46) — root base `/`: PWA precache 15 entries (447.77 KiB); `index-26JNf_-G.js`, `index-CSwHrpFV.css`, `manifest.webmanifest`, `sw.js`. |
| `npm test` | **PASS** (23:46) — Vitest 4.1.12: 12 test files, **119 tests passed** (3.12s; включая `browserStorage.test.ts`, `tabSync.test.ts` и wheel/migration v1.5 тесты). |
| `npx playwright test --workers=1 --reporter=list` | **PASS** — 88 tests: **86 passed, 2 skipped, 0 failed** (4.9 min; включает 01/08/12/16/17/18/19 со спиралью/формой цели v1.8). Пропущены только статические `repo-privacy` тесты в mobile-проекте (выполняются один раз на desktop). |
| Подтест subpath-сборки | **PASS** — `vite build` с `APP_BASE=/life-galaxy/` (в `test-results/pages-build-*`) + `vite preview` под `/life-galaxy/`, desktop+mobile; артефакт-каталог удаляется после теста. |

Команды воспроизведения:
```bash
npm run build
npm test
npx playwright test --workers=1
```
(во время разработки возможен конфликт порта 4173, если параллельно запускают e2e другие тиммейты;
финальный прогон выполнялся последовательно, единственным процессом e2e.)

## Что проверено по потокам v1.2

### 1. Галактика: deep links и история (`tests/e2e/12-web-portal-deeplinks.spec.ts`, 1 тест × desktop+mobile)

- Выбор созвездия спиральной галактики v1.8 (`data-testid="constellation"`, `aria-label="Сфера: <name>"`, 6 дефолтных сфер) зумит
  выбранную систему на всю ширину (рисунок уходит в приглушённый `constellation-backdrop`, поверх — root/goal-звёзды и ветки;
  постоянной панели/popover в центре нет, доступны тулбар `sphere-back`/`wheel-task-add`/`sphere-panel-open`) и обновляет
  hash-query `#/galaxy?sphere=<id>` через `history.pushState`.
- `page.goBack()` возвращает к спирали (панель сферы и звёзды зума скрываются, `aside` отсутствует), `page.goForward()`
  снова открывает созвездие с зумом.
- Прямой заход в новой вкладке того же профиля по `#/galaxy?sphere=<id>&goal=<id>` открывает спираль → зум на
  созвездие и выделяет выбранную цель (`goal-star[data-goal-id][data-selected="true"]`, `constellation-star[data-selected="true"]`);
  форма цели при deep link автоматически не открывается (v1.8), постоянной панели/popover нет.
- Невалидные `sphere`/`goal`: спираль открывается без падения, панель не открывается, URL очищается до `#/galaxy`, `pageerror` нет.
- Валидная сфера + невалидная цель: созвездие зумится, цель не выбрана (`data-selected="false"`), `goal` убирается из URL, форма не открывается.
- URL очищается от невалидных id через `replaceState` (реализация ui-galaxy).
- Опциональная кнопка «Скопировать ссылку» (`sphere-copy-link`) присутствует в панели сферы; буфер обмена
  в e2e не проверялся (не входит в обязательные критерии). Звёзды целей (`goal-star`) и ветки (`goal-branch`)
  проверяются в `17-spiral-system.spec.ts` (см. `reports/e2e-summary.md`, v1.4).

### 2. «Сегодня»: deep links и история (`12-web-portal-deeplinks.spec.ts`, 1 тест × desktop+mobile)

- Прямые ссылки `#/today?date=YYYY-MM-DD&period=day|week|month|quarter`:
  - выставляют `today-date` и активный период (`aria-pressed="true"`);
  - показывают корректный список задач (day — только выбранная дата; week — пн–вс; quarter — календарный квартал).
- Взаимодействие с контролами синхронизирует URL: изменение даты → `date=...`, выбор периода → `period=...`.
- `Back`/`Forward` браузера восстанавливают предыдущие дату/период и содержимое списка.
- Невалидные значения: `date=2026-02-31&period=century` → сегодня/день; `date=not-a-date&period=week` →
  дата «сегодня», период `week` сохраняется; `pageerror` нет.

### 3. Синхронизация вкладок одного браузера (`tests/e2e/13-tab-sync.spec.ts`, 2 теста × desktop+mobile)

- Две вкладки одного browser-context (общий IndexedDB + `BroadcastChannel('life-galaxy-data')`):
  - заметка, созданная в A, появляется в B без перезагрузки;
  - задача, созданная в A, видна в B; перевод в `done` в B обновляет карточку в A;
  - удаление задачи в A исчезает в B; создание сферы в A видно в B; каскадное удаление сферы в A
    исчезает в B; удаление заметки в B исчезает в A.
  - маркеры `window.__qaTabMarker` на обеих вкладках сохраняются — обновление происходит без reload.
- Импорт бэкапа в настройках вкладки A (с подтверждением) обновляет открытую вкладку B на «Заметках»:
  старая заметка заменяется импортированной без перезагрузки B; проверено также содержимое IndexedDB.
- Ограничение: fallback через `localStorage` (при отсутствии BroadcastChannel) покрыт unit-тестами core
  (`tabSync.test.ts`), в Chromium e2e работает основной путь BroadcastChannel.

### 4. Настройки: «Веб-портал в браузере» и хранилище (`tests/e2e/14-web-portal-settings.spec.ts`, 1 тест × desktop+mobile)

- Блок `data-testid="web-portal-info"` видим, содержит объяснения: данные локально в этом браузере
  (IndexedDB), синхронизации между устройствами/браузерами нет, перенос через экспорт/импорт резервной копии,
  установка как PWA («Установить приложение» / «Добавить на главный экран»); нет `NaN`/`undefined`.
- `data-testid="storage-usage"` показывает использование и квоту (в тестовом Chrome: «Использовано: 513,7 КБ из 10,0 ГБ»)
  либо корректный fallback.
- Кнопка `data-testid="storage-persist"` («Защитить данные от очистки») видима и активна в Chrome;
  после нажатия `data-testid="storage-status"` (role=`status`/`alert`) содержит результат запроса.
  В эфемерном Playwright-контексте браузер не выдаёт постоянное хранилище — UI корректно показывает:
  «Браузер не предоставил постоянное хранилище: данные могут быть удалены при очистке данных сайта. Делайте резервные копии.»
  Ветка успешного grant (`persisted=true`) в автоматическом контексте недостижима; проверена логика UI для отказа
  и наличие/активность кнопки. Ручная проверка в обычном Chrome — опционально.
- Регрессия: `app-version` = `0.2.0` (в финальном прогоне), панель обновлений (`update-check`) на месте; блок бэкапа (экспорт/импорт)
  продолжает работать (полный регресс `06-backup.spec.ts`).

### 5. GitHub Pages subpath `/life-galaxy/` (`tests/e2e/15-pages-subpath.spec.ts`, 1 тест × desktop+mobile)

- Сборка с `APP_BASE=/life-galaxy/` (тот же env, что в `.github/workflows/pages.yml`):
  - `index.html`: все локальные `src`/`href` под `/life-galaxy/` (`/life-galaxy/assets/...`,
    `/life-galaxy/icon.svg`, `/life-galaxy/manifest.webmanifest`), утечек корневых путей нет;
  - `manifest.webmanifest`: `start_url="/life-galaxy/"`, `scope="/life-galaxy/"`, все `icons[].src` под `/life-galaxy/`,
    sizes 192×192 и 512×512;
  - `sw.js`: `navigateFallback` = `/life-galaxy/index.html`.
- Статически проверен workflow `.github/workflows/pages.yml`: `APP_BASE: /life-galaxy/`, `branches: main`,
  `actions/deploy-pages`.
- Runtime (preview под `http://127.0.0.1:<port>/life-galaxy/`, отдельный порт от root 4173):
  - приложение загружается, ресурсы в `performance` — только пути `/life-galaxy/...`;
  - manifest и PNG-иконки отдаются 200 под subpath;
  - service worker зарегистрирован по `/life-galaxy/sw.js` со scope `/life-galaxy/`, контролирует страницу, кэш заполнен;
  - **offline под subpath**: `context.setOffline(true)` → reload app shell → переход в «Заметки» → создание заметки →
    offline reload → заметка на месте; `pathname` остаётся `/life-galaxy/`;
  - все http(s)-запросы за сессию — только под `/life-galaxy/`; `pageerror` нет.
- Root-совместимость: полный регресс (88 тестов, включая спираль v1.5, узлы-цели v1.6, звёзды на карте v1.7 и форму цели/оверлеи v1.8) идёт на root-сборке (`base '/'`, preview 4173) — все сценарии
  (AC1–AC11 + v1.3–v1.8) зелёные, включая PWA/offline по корню.
- Android/Capacitor: сборка APK в этой сессии не запускалась (нет Android SDK); конфиг `base` по умолчанию `/`
  сохраняет поведение Capacitor; release подтвердил неизменность Android-потока.

## Найденные проблемы и правки тестов

- Продуктовых багов в финальном портальном коде не выявлено; проверки не ослаблялись.
- В `tests/e2e/12-web-portal-deeplinks.spec.ts` при первом прогоне была скорректирована одна over-strict проверка:
  карточка цели по умолчанию показывает детали (`detailsOpen=true`), поэтому для «валидная сфера + невалидная цель»
  проверяется `data-selected="false"` (а не отсутствие `goal-details`). Для валидной deep-link цели проверяется
  `data-selected="true"` + видимые `goal-details`.
- Транзиентный сбой мобильных тестов 12 при разработке был вызван параллельным запуском e2e другим тиммейтом
  на том же порту 4173 (его preview-сервер завершился посреди моего прогона); повторный и финальный
  последовательный прогон — 0 падений.
- v1.3: найден и исправлен дефект порядка секторов колеса (случайный порядок из IndexedDB `getAll()` по UUID);
  ui-galaxy добавил `sortSpheresForWheel`; `01-galaxy.spec.ts` проверяет порядок 8 сфер по образцу — PASS desktop+mobile.
  Портальные тесты 12/13/14/15 обновлены/перепроверены на колесе.
- v1.4: колесо заменено спиральной галактикой с созвездиями; портальные тесты 12 (deep links, Back/Forward, invalid id)
  и 15 (subpath build/offline) перепроверены на спирали — PASS desktop+mobile; портальных дефектов нет.
- v1.5/v1.6: 6 стартовых сфер и узлы-цели из звёзд (без карточек-описаний, backdrop в зуме); портальные тесты 12/13/14/15
  и subpath-сборка перепроверены в полном прогоне 84 теста (82 passed / 2 skipped / 0 failed); портальных дефектов нет.
- v1.7: звёзды-цели и ветки на основной карте + поповер цели (удалён в v1.8); портальные тесты перепроверены;
  найденные QA дефекты v1.7 (hit-area, перехват клика по созвездию, перекрытие звезды поповером на 390) исправлены ui-galaxy.
- v1.8: в центре только галактика/созвездие; панель сферы — оверлей `sphere-overlay` по «О сфере»; клик по звезде открывает
  `goal-form` поверх созвездия с `goal-form-progress`; deep link с `goal` форму не открывает и открывает зум/выделение.
  Портальные тесты 12/13/14/15 перепроверены в финальном прогоне 88 тестов (86 passed / 2 skipped / 0 failed, сборка 23:46);
  портальных дефектов нет.
- v2.0: в Настройках добавлена секция «AI-агенты» (`ai-agents-section`) с живым файл-мостом (mock File System Access в
  `20-ai-agents.spec.ts`) и fallback на экспорт/импорт JSON; портальные тесты 12/13/14/15 перепроверены в полном прогоне
  96 тестов (93 passed / 3 skipped / 0 failed, сборка 00:16); портальных дефектов нет. Найдены 2 неблокирующих замечания
  (CLI `--help`, однократная нормализующая перезапись файла после импорта) — детали в `reports/ai-agents.md`.

## Ограничения

- **Онлайн GitHub Pages** (`https://alexanderb527.github.io/life-galaxy/`) не проверялся средствами автоматизации QA: деплой
  выполняет workflow после push Lead; локально проверена идентичная subpath-сборка (уже со спиральной галактикой v1.8) и
  конфигурация workflow. Lead задеплоил и проверил живой v1.3 (run `52589242990`, колесо с 8 секторами); скриншот
  `desktop-portal-live-pages.png` в `reports/screenshots/` относится к v1.3 (до спирали) и сохранён как исторический.
  Онлайн-деплой v1.4–v2.0 и новый live-скриншот — после редеплоя Lead (Pages обновится после пуша).
  Поток AI-агентов (v2.0: `agent/**`, `SettingsPage`/`AiAgentsSection`) проверен в финальном прогоне 2026-12-30
  (`reports/ai-agents.md`, `20-ai-agents.spec.ts`, `21-mcp-server.spec.ts`), но на онлайн GitHub Pages v2.0 QA не проверял.
- **Постоянное хранилище**: успешный grant `navigator.storage.persist()` в Playwright-контексте не воспроизводится;
  проверены кнопка/статус и ветка отказа. Ручная проверка в обычном Chrome — по желанию.
- **BroadcastChannel**: синхронизация вкладок проверена в Chromium; fallback `storage`-событие — unit-тесты core.
- **Кросс-браузерность** (Firefox/Safari) не проверялась — по контракту используется установленный Chrome.
- **Android APK/физические устройства** — отдельный чек-лист владельца.

## Артефакты

- Тесты: `tests/e2e/12-web-portal-deeplinks.spec.ts`, `13-tab-sync.spec.ts`, `14-web-portal-settings.spec.ts`,
  `15-pages-subpath.spec.ts`; общие помощники дополнены в `tests/e2e/helpers.ts` (`hashParams`, `expectActivePeriod`).
- Скриншоты (свежая production-сборка v2.0, `reports/screenshots/`, всего 65 PNG: 64 автоматических + 1 внешний live-скриншот v1.3 от Lead; новые v2.0: `desktop-ai-agents-section.png`, `desktop-ai-agents-connected.png`, `mobile-ai-agents-section.png`, `mobile-ai-agents-connected.png`; остальные — v1.8):
  - портальные: `desktop-portal-galaxy-goal-deeplink.png`, `mobile-portal-galaxy-goal-deeplink.png`
    (показывают спираль 6 сфер + зум выбранного созвездия/цели на всю ширину с backdrop, без постоянной панели/popover),
    `desktop-portal-today-week-deeplink.png`, `mobile-portal-today-week-deeplink.png`, `desktop-settings-web-portal.png`,
    `mobile-settings-web-portal.png`;
  - спираль/цели/форма/оверлей v1.8: `desktop/mobile-spiral-default.png` (центр — только спираль),
    `spiral-map-goal-stars.png`, `spiral-zoomed-empty.png`, `spiral-sphere-overlay.png` (оверлей «О сфере»),
    `spiral-goal-form-progress.png` (форма цели, прогресс 50%), `spiral-goal-form-nodata.png`,
    `spiral-goal-form-edit.png`, `spiral-goal-form-subgoal.png` (создание подцели), `spiral-zoomed-system.png`,
    `spiral-quick-task-{form,saved,today}.png`, `spiral-zoom-{backdrop-empty,created-goal,subgoal-chain,day-chain}.png`,
    `spiral-list-view.png`;
  - обновлены a11y-скриншоты всех маршрутов, задачи/привычки/заметки/offline/smoke;
  - `desktop-portal-live-pages.png` — живой GitHub Pages v1.3 (колесо, 8 сфер), внешний исторический скриншот Lead (до спирали v1.4–v1.8).
- Сводный отчёт: `reports/e2e-summary.md`.
