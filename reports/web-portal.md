# Веб-портал Life Galaxy — отчёт QA (v1.2)

Дата проверки: **2026-12-29, 20:44–20:59 (Europe/Moscow, UTC+3)** (сборка/юнит-тесты 20:44–20:55, финальный полный Playwright-прогон 20:56–20:59)  
Статус: **PASS (локальная верификация)** — веб-портал (root + GitHub Pages subpath `/life-galaxy/`),
deep links, история браузера, синхронизация вкладок одного браузера, блок «Веб-портал в браузере»
и полный регресс desktop 1440×900 + mobile 390×844 прошли на production-сборке.
Онлайн-деплой из QA-сессии не выполнялся; **позже Lead задеплоил и проверил публичный URL** (см. раздел
«Проверка живого GitHub Pages» ниже): workflow run `52579903663` — success, `https://alexanderb527.github.io/life-galaxy/`
отдаёт приложение (HTTP 200, ассеты/манифест/SW под `/life-galaxy/`, живой скриншот `reports/screenshots/desktop-portal-live-pages.png`).
Android APK/физические устройства — вне этого прогона (см. `reports/android-manual-checklist.md`).

## Проверка живого GitHub Pages (Lead, 2026-12-29 ~21:05 MSK)

- Workflow `Deploy Web Portal (GitHub Pages)` на коммите `6948777`: **success** (jobs Build PWA for /life-galaxy/ + Deploy to GitHub Pages).
- `GET https://alexanderb527.github.io/life-galaxy/` → **200**, ссылки на `/life-galaxy/assets/index-gsLcp_de.js` (200), `/life-galaxy/assets/index-DojnRXqc.css` (200), `/life-galaxy/icon.svg` (200), `/life-galaxy/manifest.webmanifest` (200).
- Manifest: `start_url=/life-galaxy/`, `scope=/life-galaxy/`, `display=standalone`, 3 иконки с путями `/life-galaxy/pwa-*.png`.
- `sw.js` (200) содержит scope/precache под `/life-galaxy/`.
- Headless Chrome (Playwright CLI) открыл живой URL, отрендерил «Галактику» с 7 сферами; скриншот сохранён в `reports/screenshots/desktop-portal-live-pages.png`.

## Окружение

| Компонент | Версия |
|---|---|
| ОС | Windows (win32) |
| Node.js / npm | v24.18.0 / 11.16.0 |
| Playwright / Chrome | 1.66.1 / Google Chrome 159.0.8154.113 (`channel: 'chrome'`) |
| Vite | 7.3.8 |
| App version | 0.1.1 (`package.json`) |
| Root preview | http://127.0.0.1:4173 (`npm run preview -- --port 4173 --strictPort --host 127.0.0.1`, base `/`) |
| Subpath preview | динамический порт, `http://127.0.0.1:<port>/life-galaxy/` (тест 15, `APP_BASE=/life-galaxy/`) |

## Команды и фактические результаты

| Команда | Результат |
|---|---|
| `npm run build` | **PASS** — root base `/`: 88 модулей, PWA precache 15 entries; `dist/index-*.js`, `dist/index-*.css`, `dist/manifest.webmanifest`, `dist/sw.js`. |
| `npm test` | **PASS** — Vitest 4.1.12: 11 test files, **109 tests passed** (2.92s; включая новые unit-тесты `browserStorage.test.ts`, `tabSync.test.ts`). |
| `npx playwright test --workers=1 --reporter=list` | **PASS** — 72 tests: **70 passed, 2 skipped, 0 failed** (3.2 min). Пропущены только статические `repo-privacy` тесты в mobile-проекте (выполняются один раз на desktop). |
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

- Выбор сферы обновляет hash-query `#/galaxy?sphere=<id>` через `history.pushState`.
- `page.goBack()` возвращает к карте (панель сферы закрывается), `page.goForward()` снова открывает сферу.
- Прямой заход в новой вкладке того же профиля по `#/galaxy?sphere=<id>&goal=<id>` открывает панель сферы,
  выбранную цель (`goal-item[data-selected="true"]`, `goal-details` видимы).
- Невалидные `sphere`/`goal`: карта открывается без падения, панель не открывается, `pageerror` нет.
- Валидная сфера + невалидная цель: сфера открывается, цель не выбрана (`data-selected="false"`), без ошибок.
- URL очищается от невалидных id через `replaceState` (реализация ui-galaxy; поведение не ломает карту).
- Опциональная кнопка «Скопировать ссылку» (`sphere-copy-link`) присутствует в панели сферы; буфер обмена
  в e2e не проверялся (не входит в обязательные критерии).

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
- Регрессия: `app-version` = `0.1.1`, панель обновлений (`update-check`) на месте; блок бэкапа (экспорт/импорт)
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
- Root-совместимость: полный регресс (72 теста) идёт на root-сборке (`base '/'`, preview 4173) — все прежние
  сценарии (AC1–AC11) зелёные, включая PWA/offline по корню.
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

## Ограничения

- **Онлайн GitHub Pages** (`https://alexanderb527.github.io/life-galaxy/`) не проверялся средствами QA: деплой
  выполняется workflow после push Lead; локально проверена идентичная subpath-сборка и конфигурация workflow.
  В `reports/screenshots/` присутствует `desktop-portal-live-pages.png` — скриншот живого портала, добавленный
  внешним прогоном Lead (не является результатом автоматического e2e QA).
- **Постоянное хранилище**: успешный grant `navigator.storage.persist()` в Playwright-контексте не воспроизводится;
  проверены кнопка/статус и ветка отказа. Ручная проверка в обычном Chrome — по желанию.
- **BroadcastChannel**: синхронизация вкладок проверена в Chromium; fallback `storage`-событие — unit-тесты core.
- **Кросс-браузерность** (Firefox/Safari) не проверялась — по контракту используется установленный Chrome.
- **Android APK/физические устройства** — отдельный чек-лист владельца.

## Артефакты

- Тесты: `tests/e2e/12-web-portal-deeplinks.spec.ts`, `13-tab-sync.spec.ts`, `14-web-portal-settings.spec.ts`,
  `15-pages-subpath.spec.ts`; общие помощники дополнены в `tests/e2e/helpers.ts` (`hashParams`, `expectActivePeriod`).
- Скриншоты (свежая production-сборка, `reports/screenshots/`):
  - новые: `desktop-portal-galaxy-goal-deeplink.png`, `mobile-portal-galaxy-goal-deeplink.png`,
    `desktop-portal-today-week-deeplink.png`, `mobile-portal-today-week-deeplink.png`,
    `desktop-settings-web-portal.png`, `mobile-settings-web-portal.png`;
  - обновлены все прежние 24 скриншота (30 автоматических PNG всего);
  - `desktop-portal-live-pages.png` — внешний скриншот живого GitHub Pages (не из suite).
- Сводный отчёт: `reports/e2e-summary.md`.
