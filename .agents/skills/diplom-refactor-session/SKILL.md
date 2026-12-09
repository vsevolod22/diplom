---
name: diplom-refactor-session
description: >-
  Рефактори вход, выход и доступ к приватным экранам OCI / VISION в diplom: общее чтение /me, LiveScanSession, AuthPageScope, subject/generation, reset, настройки и разделение main/demo/admin. Используй при переносе guard или владельца кеша без изменения прав; не для SSO OPORA, новой авторизации или генерации HTTP-клиента.
---

# Сохранить владельца данных при смене экрана и сессии

Прочитай нужную строку [карты сессии диплома](../../../docs/architecture/sol-frontend-session.md), затем проверь **текущий** обработчик и его потребителя. Не начинай с общего `isAuthenticated`. Сначала назови маршрут, действие, где определяется владелец, какое событие делает старый ответ непригодным и кто вправе навигировать после `await`.

| Что переносят | Откуда начать | Что не объединять |
|---|---|---|
| Чтение `/me` в основном входе | `src/features/scans/ui/LiveScanSession/LiveScanSession.tsx`, `src/pages/auth/DemoAuthPage.tsx`, `src/shared/api/auth/revalidateBrowserSession.ts` | Общий `['demo-auth', 'me']` и один механизм identity не означают одинаковый экран ожидания. При обычном фоне `/account` скрывает приватные панели, сканы не размонтируются только из-за refetch того же владельца. При явной ревалидации закрыть оба дерева до подтверждения. `401` от `/me` — гость; ошибка сети — не доказательство выхода. |
| Выход с формы или из оболочки сканов | `DemoAuthPage.tsx#authenticate` и `src/widgets/scan-shell/ui/ScanShell/ScanShell.tsx#logout` — читать **оба** | У формы после POST перепроверяется cookie через `/me`; переход с `replace` только для текущей операции и ожидаемого пользователя/гостя. У shell успешный POST → принудительная смена session → переход на `/login`, только если shell ещё смонтирован → `cancelQueries()` и `clear()`. Это не общий callback. Не переносить полную очистку кеша на каждый refetch. |
| Владелец приватного результата / неподтверждённое создание | `src/shared/api/auth/scanSession.ts`, `src/shared/api/scans/pendingCreateIntent.ts` | Сравнивай **subject и generation**, не только id. Потеря подтверждения не равна подтверждённому гостю. При восстановлении не отправляй прежнюю команду автоматически. Не создавай второй singleton для подписки/перехода. |
| Пароль или настройки при remount | `src/pages/auth/PasswordResetPage.tsx`, `src/features/auth/ui/ReportPreferencesPanel/ReportPreferencesPanel.tsx` | Сохрани раннее очищение URL без копирования токена в ключ/хранилище. Проверка baseline настроек не должна публиковать новый snapshot; поздняя проверка не должна перехватывать уже перенесённый фокус. Ответ о принятии запроса — не подтверждение доставки письма. |
| Вынесение провайдера или маршрута | `src/app/providers/AppProviders.tsx`, `src/app/routes/ScanRoutes.tsx`, `src/admin-app/app/AdminApp.tsx` | Demo использует фикстуру, не запасной источник после отказа в live. Отдельный admin HTML не получает main bootstrap и `/me`. `standalone` настроек — не admin и не fallback на ошибку. Не делать лендинг зависимым от входа. |

**Переноси в два шага.** Сначала зафиксируй обе последовательности на старом коде; отдели общий lookup или сравнение scope, не меняя параметров наблюдения, ключей remount и порядка действий. Только потом выноси одну команду. Оставь решение о показе данных и переходе у соответствующего экрана. Права подтверждает сервер, UI-guard лишь определяет, что можно показать. Новая cookie, Bearer, transport interceptor, смена правил выхода или новый admin login — отдельное продуктовое изменение.

**Проверяй гонки, а не только успешный вход.** На каждый случай создай отдельный `QueryClient`; используй синтетические A/B и управляемый Promise. Отпусти старое чтение после `A → B` и после `A → выход → A` вопреки abort. Проверь DOM, ключ кеша, поколение, число POST/GET, переход и его отсутствие после unmount. Смоделируй также 503 при `/me`, 403 именно на списке при успешном `/me` и POST с неопределённым исходом. Ни один из них не должен неявно входить в demo или повторять команду. Для регрессии `ScanShell` проверь буквально порядок и область очистки, а не только адрес `/login`.

Проверяй до и после из корня `diplom` только на локальных моках:

```sh
pnpm exec vitest run tests-vite/ui/AccountSessionPending.test.tsx tests-vite/ui/authRevalidationGate.test.tsx tests-vite/ui/DemoAuthPage.test.tsx tests-vite/ui/scans/sessionLaunchRecovery.test.tsx
pnpm exec playwright test -c tests-e2e/playwright.config.ts auth.demo.spec.ts
```

Для reset и настроек отдельно выбери `tests-vite/ui/PasswordResetPage.test.tsx` и `tests-vite/ui/ReportPreferencesRevalidation.test.tsx`. Перед Playwright проверь loopback и перехваты в fixture; если конфиг не стартует, сверь его `webServer.cwd` с [замечанием в §7 плана](../../../docs/architecture/sol-frontend-refactor.md), запиши блокер. Не используй реальные аккаунты/письма, внешний сервер или сохранённые browser-сессии. При read-only запросе ограничься статической трассой. При сдаче приведи `экран и действие; прежний/новый владелец; когда закрылись данные; что сделал поздний ответ; cwd, команда и результат`. При изменении порядка, доступа или числа записей останови перенос, не «лечи» его глобальным logout.
