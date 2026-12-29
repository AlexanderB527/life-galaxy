# E2E summary — Life Galaxy (QA)

Дата финального прогона: **2026-12-29, 20:11–20:14 (Europe/Moscow, UTC+3)**  
Статус: **full e2e suite PASS** на production-сборке (desktop 1440×900 + mobile 390×844).  
Проверено на рабочем дереве после мержа `core`, `release`, `ui-galaxy`, `ui-daily`
(по сообщению Lead: HEAD main = `ui-galaxy 8f37ab3`, `ui-daily 0d2227f`; QA git-команды не выполнял).
APK/обновление на физических Android-устройствах **не проверялись** (см. `reports/android-manual-checklist.md`).

## Окружение и команды

| Компонент | Версия |
|---|---|
| ОС | Windows (win32), локальная машина владельца |
| Node.js / npm | v24.18.0 / 11.16.0 |
| Playwright | 1.66.1 (`@playwright/test`) |
| Браузер | установленный Google Chrome 159.0.8154.113 (`channel: 'chrome'`, браузеры Playwright не скачивались) |
| Vite | 7.3.8 |
| Preview URL | http://127.0.0.1:4173 (production `dist/`, запускается Playwright `webServer`) |
| App version | 0.1.0 (`package.json`) |

### Фактические результаты команд

| Команда | Результат |
|---|---|
| `npm run build` | **PASS** — `tsc --noEmit` + `vite build`, 84 модуля, PWA precache 15 entries, сгенерированы `dist/sw.js`, `dist/manifest.webmanifest`; ассеты `index-BVCmrzex.js`, `index-CLBjFilk.css`, `web-*.js`. |
| `npm test` | **PASS** — Vitest 4.1.12: 9 test files, 97 tests passed (3.18s). |
| `npm run typecheck` | **PASS** (входит в `npm run build`; `tsc --noEmit` покрывает `src`, `tests`, `playwright.config.ts`). |
| `npx playwright test --workers=1 --reporter=list` | **PASS** — 60 tests: **58 passed, 2 skipped, 0 failed** (2.0 min), последовательно, без конфликтов порта. Skipped — статические repo-privacy тесты в mobile-проекте (выполняются один раз в desktop-chrome по дизайну). |

Web-сервер для e2e: `npm run preview -- --port 4173 --strictPort --host 127.0.0.1`
(флаг `--host 127.0.0.1` нужен на Windows: `vite preview` по умолчанию слушает `localhost`/`::1`, и `http://127.0.0.1:4173` недоступен).

Команды воспроизведения:
```bash
npm ci
npm run build
npm test
npx playwright test --workers=1
```

## Покрытие и статус по ACCEPTANCE.md 1–11

| # | Критерий | Статус | Чем подтверждено (реальные тесты) |
|---|---|---|---|
| 1 | Пустой профиль: сферы на галактике; создать, выбрать тапом/клавиатурой, вернуться; архив/удаление с подтверждением; reload | **PASS** | `01-galaxy.spec.ts` (2 теста × desktop+mobile): 7 стартовых сфер в карте/списке, выбор клавиатурой, вкладки сферы, возврат, создание, архивирование/восстановление, удаление с предупреждением о связанных данных, сохранность после reload. |
| 2 | Годовая числовая цель, квартальная/месячная/недельная дочерние, дневная задача; связи и валидация; циклы запрещены | **PASS** | `02-goals.spec.ts` (2 × 2): иерархия year→quarter→month→week + task.goalId проверены в IndexedDB; валидация: потомок не предлагается родителем, неподходящий горизонт, targetDate ребёнка > родителя, неверный числовой диапазон, успешное исправление. |
| 3 | 100→80 @90 = 50%; 0→100 @25 = 25%; задача done не меняет метрику; без данных/без NaN; правка/история/перевыполнение; этапы | **PASS** | `03-progress-measurements.spec.ts` (3 × 2): «нет данных» → 50%, задача done не меняет 50%, правка 90→80 = 100%, история, перевыполнение 70 при цели 80 → 100% + «перевыполнена», 0→100@25=25%, этапы 0%→50%→100%→50%, отсутствие NaN/Infinity, reload. |
| 4 | Задача на дату, выполнить, reload; отмена вне знаменателя; перенос с историей; неделя/месяц/квартал на реальных датах; привычки по датам и режимы | **PASS** | `04-tasks-habits.spec.ts` (3 × 2): статусы/перенос с `data-from-date`/`data-to-date`, cancelled вне знаменателя (50%, не 33%), перенос done недоступен, удаление; периоды день/неделя/месяц/квартал на датах 2026-12-15/16/05, 2026-11-20, 2026-09-10; привычки: режимы, отметки по двум датам, смена режима сохраняет отметки, reload + IndexedDB `habitDays`. Дополнительно `11-review.spec.ts` (2 × 2): квартальный обзор «Итоги» — пустые состояния «нет данных», задачи 50% и прогресс цели 25% за текущий квартал. |
| 5 | Заметки: создать, отредактировать, найти, связать с целью; reload; HTML как текст | **PASS** | `05-notes.spec.ts` (1 × 2): CRUD, привязка к цели, поиск регистронезависимый, reload, `goalId` в IndexedDB, HTML `<img onerror>`/`<script>` выводится текстом, нет исполнения (`window.__xss` undefined), удаление с подтверждением. |
| 6 | Экспорт/восстановление всех сущностей на чистом профиле; отказ/невалидный импорт не теряет данные; schema versioned; IndexedDB после reload | **PASS** | `06-backup.spec.ts` (2 × 2): экспорт JSON (`format`, `schemaVersion: 1`) со всеми 7 коллекциями; импорт в новом чистом browser-context (7 стартовых сфер → 8, цель 25%, задача, привычка/отметка, заметка) + reload/IndexedDB; невалидный JSON, `schemaVersion: 2`, неполные данные → ошибка, данные не изменены; отмена подтверждения не меняет данные; подтверждённый импорт применяется. |
| 7 | Production build + preview; PWA manifest/icon/SW; offline reload, создание задачи/заметки offline, offline reload | **PASS (web)** | `smoke.spec.ts` (manifest name/display/icons 192+512, `/icon.svg`, SW active/controller/precache) + `07-pwa-offline.spec.ts` (1 × 2): online → SW ready/controller → `context.setOffline(true)` → reload app shell → создать задачу и заметку offline → offline reload → данные на месте. **Установка APK на реальные телефон/планшет не проверялась** (владелец, чек-лист). |
| 8 | Playwright desktop 1440×900 и mobile 390×844: навигация, ввод, zoom/back, нет горизонтального overflow, CTA, клавиатура, reduced-motion, 44px, скриншоты | **PASS** | `08-responsive-a11y.spec.ts` (5 × 2): навигация по всем вкладкам + настройки + browser back, CTA видимы, overflow на всех маршрутах и в панели сферы, 44px для ключевых зон, Tab/Enter/Escape, skip-link (фокус в `main`, маршрут `#/today` не меняется), focus-visible outline, `prefers-reduced-motion` (max duration ≤ 10ms), скриншоты. Плюс `smoke.spec.ts` (5 × 2) и скриншоты ключевых экранов. |
| 9 | Нет сетевых запросов с личными данными; сеть только GitHub Releases API/APK (v1.1); синтетические данные; нет секретов/keystore; Living Forest не тронут | **PASS (web/static)** | `09-network-privacy.spec.ts` (1 × 2): во время сценариев (создание сферы/задачи/заметки с маркерами, экспорт, все маршруты) только same-origin GET-запросы, маркеры не уходят в URL/body, нет сторонних origins в `performance` entries, нет не-GET запросов. `repo-privacy.spec.ts` (2, desktop): нет `*.jks`/`*.keystore`/`*.p12`/`*.pfx`/`android/keystore.properties`/`google-services.json`/`.env`, нет токенов (GitHub/AWS/Slack/private key), нет `dangerouslySetInnerHTML` в `src`, PWA-иконки и артефакты сборки на месте, `.gitignore` содержит `playwright-report/`, `test-results/`, `*.jks`, `*.keystore`. Ограничение: проверка рабочего дерева без `.git`-истории; Living Forest QA не изменял. |
| 10 | Результат: исходный код + README + AGENTS.md + тесты + отчёт; независимая приёмка | **PASS (QA-часть)** | Код + README/AGENTS обновляются Lead; QA-артефакты: `tests/e2e/**`, `playwright.config.ts`, `reports/e2e-summary.md`, `reports/android-manual-checklist.md`, 24 свежих скриншота в `reports/screenshots/`. Финальная независимая приёмка — за владельцем/ChatGPT. |
| 11 | v1.1: APK из GitHub Actions в Release; установка на телефон+планшет; «Проверить обновления» находит релиз, скачивает APK, открывает установщик; версия меняется, данные сохраняются; offline в APK; экспорт/импорт на Android; физическая проверка владельцем | **PARTIAL — web-часть PASS, Android НЕ ПРОВЕРЕН** | `10-updates-web.spec.ts` (1 × 2): в Настройках отображается версия `0.1.0`, панель «Обновления», кнопка «Проверить обновления» в браузере сообщает про Android, внешних запросов (включая GitHub) нет. Логика версии/сравнения/парсинга релиза покрыта Vitest (`src/features/updates/release.test.ts`, в составе 97 passed). Сборка/подпись APK, установка на телефон и планшет, in-app обновление и сохранность данных на устройствах — **не проверялись**, чек-лист: `reports/android-manual-checklist.md`. |

## Артефакты

- Тесты: `tests/e2e/**` (13 spec-файлов + `helpers.ts`), контракт селекторов `tests/e2e/SELECTORS.md`.
- Конфиг: `playwright.config.ts`.
- Отчёты: `reports/e2e-summary.md`, `reports/android-manual-checklist.md`.
- Скриншоты свежей production-сборки (24 PNG, `reports/screenshots/`):
  - desktop: `desktop-galaxy-empty-profile.png`, `desktop-galaxy-sphere-panel.png`, `desktop-today-tasks-statuses.png`, `desktop-today-habits.png`, `desktop-notes-created.png`, `desktop-offline-notes.png`, `desktop-a11y-{galaxy,today,results,notes,settings}.png`, `desktop-smoke-galaxy.png`.
  - mobile: `mobile-galaxy-empty-profile.png`, `mobile-galaxy-sphere-panel.png`, `mobile-today-tasks-statuses.png`, `mobile-today-habits.png`, `mobile-notes-created.png`, `mobile-offline-notes.png`, `mobile-a11y-{galaxy,today,results,notes,settings}.png`, `mobile-smoke-galaxy.png`.
- HTML-отчёт Playwright и артефакты прогона: `playwright-report/`, `test-results/` (gitignored, не коммитятся).

## Изменения тестового каркаса в ходе финальной проверки (без правок app-кода)

1. `tests/e2e/08-responsive-a11y.spec.ts`: убран Playwright-псевдокласс `:visible` из селекторов внутри `page.evaluate` (в DOM это давало `SyntaxError`); видимость фильтруется в JS (`getClientRects().length`, computed style, размер rect).
2. `playwright.config.ts`: `use.screenshot` переключён с `'only-on-failure'` на `'off'` — на Windows артефактные скриншоты Playwright в `test-results/.playwright-artifacts-*` периодически падали с `EBUSY: resource busy or locked, unlink ...png` и маскировали реальный результат. Явные скриншоты через `page.screenshot` в `reports/screenshots/**` сохранены; `trace: 'on-first-retry'` сохранён.

## Известные ограничения

- **Android/APK (AC11)**: физическая установка, in-app обновление, системный установщик, сохранность IndexedDB после обновления и экспорт/импорт на Android не проверены — нет устройства в сессии; требуется ручной прогон владельцем по `reports/android-manual-checklist.md`. Native-плагин updater в браузере не исполняется; проверены только web-состояние панели и unit-тесты release.
- **PWA offline** проверен эмуляцией offline в Chromium (`context.setOffline(true)`) на production preview; реальный авиарежим на телефоне/планшете — в ручном чек-листе Android/владельца.
- **Статическая проверка приватности** сканирует рабочее дерево (без `.git`-истории, `node_modules`, `dist`, `reports`, `tests`, `references`); историю коммитов и релизные секреты проверяет Lead/CI.
- **Git-команды** QA не выполнял (по регламенту): коммиты/теги/HEAD подтверждаются Lead.
- Тестовые даты в сценариях фиксированные (2026-12-15 и т.п.); обзор «Итоги» использует текущую дату динамически.
- UI-баги в финальном прогоне не выявлены: все acceptance-тесты прошли без ослабления проверок; единственные правки — тестовый каркас (пункты выше) и ранее исправленный Lead skip-link.

## Ранее найденные и устранённые проблемы

- Skip-link на `#/today` переключал маршрут на «Галактика» (hash `#main` → `parseHash` → `galaxy`). Исправлено Lead в `src/app/App.tsx` (preventDefault + focus `#main`); проверено в `08-responsive-a11y.spec.ts` на desktop и mobile.
- Vite preview на Windows: в конфиге Playwright используется `--host 127.0.0.1` (см. выше).
