# Life Galaxy — Review Packet (v0.1.x, 2026-12-29)

Пакет для независимой приёмки (ChatGPT) по фактическому diff и запуску проверок. Статус агента не является приёмкой.

## 1. Что сдано

- Репозиторий: https://github.com/AlexanderB527/life-galaxy (публичный, ветка `main`).
- Веб-портал (браузер, GitHub Pages): https://alexanderb527.github.io/life-galaxy/ — данные локально в браузере, синхронизации между устройствами нет; v1.2/v1.3 отчёт `reports/web-portal.md`. Актуальная версия — колесо сфер v1.3.
- Релизы: https://github.com/AlexanderB527/life-galaxy/releases
  - `v0.1.0` — первый подписанный APK `life-galaxy-0.1.0.apk`.
  - `v0.1.1` — второй подписанный APK (тот же код, поднята версия) для проверки обновления из приложения `0.1.0 → 0.1.1`.
  - `v0.2.0` — центральное колесо сфер по образцу владельца (8 сфер, быстрая постановка задачи из колеса, без бокового списка), v1.3; `life-galaxy-0.2.0.apk`.
  - `v0.4.0` — **latest**: спиральная галактика из 6 сфер (Здоровье, Карьера и финансы, Личностный рост, Отдых, Отношения, Семья), неизменённые дизайны созвездий, звёзды целей/ветки на карте, модальная форма цели/подцели поверх созвездия, «О сфере» в оверлее, раздел «AI-агенты» и локальный MCP-сервер (33 инструмента); `life-galaxy-0.4.0.apk` (sha256 `ac3e22f8…3ad16`).
- Веб-приложение (PWA) и Android-обёртка (Capacitor) в одном репозитории, сборка/подпись/публикация APK — GitHub Actions.

## 2. Реализовано по требованиям

| Область | Где | Что |
|---|---|---|
| Домен | `src/domain/**` | Сферы, цели (горизонты global→year→quarter→month→week→day, пропуск уровней, запрет циклов/недопустимых сроков), числовая и этапная метрики, прогресс 0–100% + перевыполнение, без NaN/Infinity, задачи (статусы, переносы, история, отменённые вне знаменателя), привычки (режимы, отметки по датам, смена режима сохраняет отметки), заметки, валидация бэкапа. |
| Хранилище | `src/persistence/**` | IndexedDB (`idb`), версионируемая схема/миграции, одноразовый сид 7 сфер, CRUD, атомарный импорт (валидация до записи; ошибка/отмена не меняют данные), экспорт, каскадные удаления. |
| Галактика/цели | `src/features/galaxy/**`, `goals/**`, `measurements/**` | Интерактивная SVG-галактика (7 сфер, 7 рисунков созвездий, zoom/pan, reduced-motion), выбор тапом/клавиатурой, список как альтернатива, панель сферы с вкладками, CRUD сфер/целей/измерений, валидация, прогресс, история и SVG-график измерений, подтверждения удаления. |
| День/привычки | `src/features/today/**`, `habits/**` | Дата, периоды день/неделя/месяц/квартал на реальных датах, CRUD задач, статусы, перенос (нельзя для выполненной), история, статистика без отменённых, привычки: редактируемый список (стартовый пустой), режимы, отметки по датам. |
| Заметки/Итоги | `src/features/notes/**`, `review/**` | CRUD/поиск/привязки, HTML выводится как текст; квартальный обзор задач и прогресса целей, пустые состояния «нет данных», без фиктивного общего процента успешности жизни. |
| Настройки/бэкап | `src/features/settings/**` | Экспорт JSON (веб: скачивание; APK: Capacitor Filesystem+Share), импорт с валидацией и подтверждением замены, версия приложения, `<UpdatePanel />`. |
| PWA | `vite.config.ts`, `public/**`, `src/main.tsx` | Manifest, иконки, service worker (offline app shell), автообновление SW; установка на Android-браузер. |
| Android/APK | `android/**`, `capacitor.config.ts`, `.github/workflows/android-release.yml` | Capacitor 9 (`ru.lifegalaxy.app`), иконки Life Galaxy, release-подпись из GitHub Secrets, `versionName/versionCode` из `package.json`, проверка тега, `apksigner`, публикация GitHub Release. |
| Обновление | `src/features/updates/**`, `src/native/updater.ts`, `android/.../UpdaterPlugin.java` | Кнопка «Проверить обновления» в настройках (без автопроверки при запуске): GitHub Releases API → semver-сравнение → скачивание APK → системный установщик (подтверждение пользователя). В браузере сеть не используется. |
| Тесты | `src/**/*.test.ts`, `tests/e2e/**`, `playwright.config.ts` | Vitest (домен, persistence, updater, backupFiles); Playwright desktop 1440×900 + mobile 390×844 по ACCEPTANCE 1–11; скриншоты и отчёты. |

## 3. Фактические проверки (2026-12-29)

| Команда/проверка | Результат |
|---|---|
| `npm run typecheck` | PASS (exit 0) |
| `npm test` (Vitest 4.1.12) | PASS — 9 файлов, **97 тестов** |
| `npm run build` (tsc + Vite 7.3.8) | PASS — production-сборка + PWA manifest/sw |
| `npx playwright test --workers=1` (desktop+mobile) | **58 passed, 2 skipped, 0 failed** (2 skipped — repo-privacy на mobile by design) |
| CI debug APK (`workflow_dispatch` main, run 52569601925) | PASS — Gradle `assembleDebug`, artifact загружен |
| CI release APK v0.1.0 (run 52573096697) | PASS — подписан, `apksigner` OK, GitHub Release + `life-galaxy-0.1.0.apk` |
| CI release APK v0.1.1 (run 52573720568) | PASS — подписан, GitHub Release + `life-galaxy-0.1.1.apk`; latest = v0.1.1 |
| APK на физическом телефоне/планшете | **НЕ ПРОВЕРЕНО агентами** — чек-лист `reports/android-manual-checklist.md`, требуется владелец |
| AI-агенты v2.0 (`npm test` 151, e2e 93 passed/3 skipped, `20-ai-agents`, `21-mcp-server`) | PASS (см. `reports/ai-agents.md`; живой MCP-вызов в OpenCode Lead проверен) |

Детали e2e: `reports/e2e-summary.md`; скриншоты: `reports/screenshots/` (24 PNG, desktop+mobile, свежая сборка).

## 4. Изменённые файлы (обзор)

- Документы: `PRODUCT_SPEC.md`, `REQUIREMENTS.md`, `DECISIONS.md`, `ACCEPTANCE.md` (v1.1), `README.md`, `AGENTS.md`, `docs/CONTRACTS.md`.
- Сборка: `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `public/**`, `.github/workflows/android-release.yml`.
- Код: `src/domain/**`, `src/persistence/**`, `src/app/**`, `src/styles/**`, `src/features/**`, `src/native/**`, `android/**`, `capacitor.config.ts`.
- Тесты: `src/**/*.test.ts`, `tests/e2e/**`, `playwright.config.ts`.
- Артефакты: `reports/**`, `references/**`.

## 5. Известные ограничения и непроверенное

- **Физическая установка APK и обновление из приложения** на телефоне/планшете не выполнялись (нет доступа к устройствам). Проверяется владельцем по чек-листу; до этого ACCEPTANCE №11 — PARTIAL.
- PWA offline проверен в Chromium через `context.setOffline(true)` на `vite preview`, не на реальном устройстве в авиарежиме.
- Импорт/экспорт JSON в APK: веб-скачивание и unit-тесты нативного хелпера пройдены; системный share-sheet и файловый пикер на реальном Android не проверены.
- Статическая проверка секретов покрывает рабочее дерево, не всю git-историю.
- Модальные окна: фокус на диалог, Escape и возврат фокуса есть; полноценного focus-trap нет.
- История задачи в `<details>` свёрнута по умолчанию (данные в DOM присутствуют).
- Обновление APK: Android требует подтверждения установки и разрешения «неизвестных источников»; полностью беззвучное обновление вне Play Store невозможно.
- Синхронизация между устройствами, облако, аккаунты, AI API — вне scope; PWA и APK имеют раздельные хранилища (перенос через экспорт/импорт).
- `D:\Living-Forest` не изменялся и не интегрирован.
- Release-keystore и пароли хранятся вне репозитория (`D:\Life-Galaxy-secrets\`), в GitHub — только Secrets; в репозиторий не коммитились.

## 6. Как воспроизвести проверки

```bash
npm ci
npm run typecheck
npm test
npm run build
npx playwright test --workers=1
```

Для APK: `git checkout v0.1.1` (или `v0.1.0`), GitHub Actions run / Release assets; ручной чек-лист — `reports/android-manual-checklist.md`.

## 7. Что должен подтвердить независимый приёмщик (ChatGPT)

1. Соответствие фактического diff требованиям `REQUIREMENTS.md`/`ACCEPTANCE.md` 1–10 (веб) и 11 (APK — после отчёта владельца об устройствах).
2. Отсутствие секретов/keystore/личных данных в репозитории и истории.
3. Воспроизводимость команд из раздела 6 в чистом окружении.
4. Честность отчётов: непроверенное помечено как непроверенное.
