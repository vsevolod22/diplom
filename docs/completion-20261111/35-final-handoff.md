# Итог 11 ноября: принятый код, незавершённая публикация

## Критический текущий статус

**Rollout не завершён. Последний проверенный статус стенда8081: `ready=false`, `locked=true`.** Нельзя считать прошлую публикацию10Nov23:33 сейчас обслуживающей сайт. Новые API/web текущего кандидата не запускались; postdeploy runner не released и не выполнялся.

Инцидент: `af1327a8c93fbd10f62c742c7ed2cd5d`. Обычный app web+api rollout прошёл build/fencing/snapshot/copy qualification и возобновил worker, затем остановился на readiness: `READINESS_EXEC_FAILED`, `EXIT_NONZERO`, exit1, stdout0, stderr416 **байт**. Число416 не является HTTP-статусом или установленной причиной.

Одна отдельно квалифицированная fixed-incident forward-попытка также остановилась на worker readiness до fresh snapshot/helper/API/web. Child содержит только adoption, engine и failure. Исходный pending readonly dispatch980 и child dispatch19 не получили фиктивного settlement.

Последняя отдельно reviewed readonly observation неизменённого original readiness program (`1955 bytes`, SHA256 `3be677d4545105bec4eb695df7510868690a061db439fe50775d2099deccffd5`) вернула `UNKNOWN/NONE/OTHER`, exit1, stderr416 и `STOP_OPERATOR_REQUIRED`. Worker control/epoch и сохранённые evidence по guards не изменились. Это не устанавливает причину отказа и не доказывает fresh four-store preservation.

**Операционные попытки прекращены.** Нет дальнейших probes, resources fallback, retries, новых recovery routes, повышения лимитов, миграций, DB rollback или снятия lock. Не удалять failed child, journals, исходные receipts и snapshots. Нет provider generation, новых scans или rotation секретов в этом проходе.

## Реальный результат в коде

- Создание скана разделено на schema/controller/view: `src/pages/scans/ScanCreatePage.tsx` и `src/features/scans/create/`.
- Чат разделён на presentation/controller/view: `src/features/scans/ScanChatPanel.tsx` и `src/features/scans/chat/`; сохранены preload, keyed lifetime, owner/session/consent fences и отправка только по явному действию.
- Discovery получил механическое выделение проверки метаданных страницы; отдельное исправление long-label/repository границ не маскировалось под refactor.
- «Задать вопрос» теперь открывает существующий portal-чат с фокусом в редакторе, без нового mount, потери draft и дублирования запросов: `ScanDetailPage.tsx`, `ScanChatWidget.tsx`.
- Progress counts больше не являются отдельным live-region; видимые значения и stage/terminal announcer сохранены: `ScanProgressPanel.tsx`.
- Проверки интерфейса согласованы с принятыми preload/no-normal-refresh/no-normal-cancel, CVE7 и новой навигацией. Старые controls не возвращены ради тестов, meaningful ownership/late-generation/POST assertions сохранены.
- Стиль, принятый лендинг, provider policy и текущая capacity557056 не менялись ради рефакторинга. Отложенный Detail/Summary extraction не выдан за выполненный.

## Верификация и её границы

| Проверка | Итог |
|---|---|
| Полный root Vitest | 89 файлов,2088/2088 PASS,exit0,unhandled0 |
| Web typecheck | `pnpm typecheck` PASS |
| Production build | `pnpm build` PASS; large-chunk warnings остаются |
| Selected backend regression | 168/168 PASS,final harness exit0; оба API TypeScript projects PASS |
| Независимый UX/refactor review | scopes56/57/58 и оба concrete UX fixes GO |
| Exact AF1327 offline algorithm | 29/29 PASS; не live recovery proof |
| Последний readonly observer offline | 149/149 PASS; не доказательство причины actual416 |
| Actual deployment / postflight | **HOLD / не выполнен успешно** |

Финальная повторная hash-сверка1130 файлов исходного root-test manifest: отсутствующих0; изменён только `scripts/deploy-adapter.mjs` — отдельно reviewed минимальный exact-incident seam. App runtime/UI и прежние тесты сохранили проверенные байты. Новые operational route/CLI/tests/diagnostics имеют отдельные source-bound receipts; root UI PASS не выдаётся за проверку этих новых файлов.

Не заявляются audible SR, полный pixel/zoom PASS, весь backend suite, production performance improvement, provider quality или public release readiness.

## Flownix

В этом длинном проходе приняты14 задач: **2,4,43,44,45,47,48,49,51,53,54,56,57,58**. Также закрыты **PLAN1/FEAT1** после проверки всех детей и сохранения component/doc references.

**FEAT8 — blocked/100:** три code scopes приняты, но публикация не завершена. Это не каскадное закрытие проекта.

Остаются13 исходных задач: **5,6,10,22,23,27,32,36,42,46,50,52,55**. Их точные gaps описаны в финальном приложении07 и reports26/27/29/31: Linux broker qualification, ручной SR/contrast/performance/reviews, историческая provenance, domain/TLS/операционные release receipts, полная nginx qualification, translation quality, durability/preservation, key-revocation evidence и capacity/spec reconciliation. Новые требования не подменяют исходные AC.

## Минимальный следующий операторский шаг

Нужен **санитизированный фактический error signal** штатной worker readiness-команды, достаточный для определения причины416bytes. Callback raw stderr не сохранялся; восстановить текст из byte count невозможно. Не передавать env, credentials, ключи, JWT, DB/store contents или несокращённые private dumps. Доступ к этому сигналу и новый операционный план требуют отдельного явного разрешения; существующие one-shot grants использованы.

После установления причины: отдельное source/offline review конкретного исправления либо published-old restoration, новый exact authority/token и только затем bounded lifecycle. До этого нельзя повторять `deploy ... --apply`, `continue`, удалять locks или обходить readiness.

## Карта доказательств

- `07-acceptance-matrix.md` — текущие статусы и AC/gates.
- `09-regression-tests.md` и `test-results/completion20261111-testmaintenance/final-root-freeze/receipt.json` — полный root run.
- `17-refactor-review.md` — independent reviews и точные tracker mutations.
- `25-backend-final.md` —168 выбранных backend tests, typechecks и harness qualification.
- `28-frontend-debt.md`, `29-accessibility-gates.md` — два исправленных UX дефекта и оставшиеся границы.
- `30-postdeploy-plan.md` — runner NOT RELEASED.
- `32-recovery-review.md`, особенно§19 — final operational STOP и независимые решения.
- `33-forward-af1327-contract.md`, `34-forward-af1327-tests.md` — exact continuation source/offline scope, не successful live recovery.

Git branch/HEAD сохранены: `feat/dip-task-30-21st-components`, `86117da80578fb96e086f88bcdfcfd5cbbde0510`. Коммитов/пуша/reset/stash/checkout не было; чужие dirty changes не откатывались.
