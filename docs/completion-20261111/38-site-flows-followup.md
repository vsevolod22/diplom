# 38 — Final Create/auth/report flow follow-up

## Вердикт и границы

**Нового подтверждённого нерешённого frontend flow-дефекта не воспроизведено.** Это ограниченный source/fixture audit, не заявление «сайт полностью готов» и не разрешение на deploy. Косметические замечания и гипотетические redesign-задачи не добавлены.

Проверен текущий код после question-link fix; принятые Create/Chat extraction, UI и source freeze сохранены. Только существующие изолированные fixtures: синтетические ответы через mocked fetch, без реальных аккаунтов, reset-email, provider или HTTP-соединений к стенду. Единственная намеренная запись этого прохода — данный документ. Source/tests, Git, Flownix, Docker и runtime не изменялись; env/credentials не читались. Labels/contrast/SR остаются вне этого аудита; матрица07 не дублируется.

## Два прицельных adversarial flow-сценария

### 1. Auth → ошибка/неопределённый результат → восстановление — PASS

Repro в существующих fixtures: открыть аккаунт; задержать либо завершить `/me` network/503/401; завершить security POST после ухода/смены owner; пройти login → recovery → login с безопасным и посторонним `returnTo`.

- Пока сессия не подтверждена, private UI скрыт; network/503 не превращаются в logout. Повторная проверка явная.
- Неверный текущий пароль сохраняет подтверждённый аккаунт и draft. Неопределённый POST требует свежего GET, не повторяет mutation автоматически; поздний ответ не перенаправляет устаревшую страницу.
- Unavailable/malformed reset readiness блокирует отправку; mock202 означает только принятие, не доставку. Fragment token очищается из URL; unsafe destination не передаётся дальше.

Source anchors: `src/pages/auth/DemoAuthPage.tsx:117–121,226–344,400–419`; `src/pages/auth/PasswordResetPage.tsx:41–77,79–135,153–185`; `src/shared/api/auth/authReturnTo.ts:1–8`.

Evidence: `tests-vite/ui/authRevalidationGate.test.tsx:85–137`; `tests-vite/ui/task54AuthSecurity.test.tsx:236–467`; `tests-vite/ui/DemoAuthPage.test.tsx` (late auth, invalid credentials, network/503 recovery).

### 2. Create → недоступность/потерянный ответ → report/keyboard navigation — PASS

Repro: задержать discovery до deadline; вернуть неверный/отрицательный eligibility; потерять create receipt и remount после `/me503`; затем открыть «Задать вопрос» указателем/Enter во время готового и отложенного preload.

- Discovery deadline заканчивает loading и игнорирует поздний результат; ручной restart не принимает чужой repository. Empty terminal state имеет отдельное сообщение (`ScanCreateView.tsx:135–143`, source inspection; отдельный новый empty fixture не добавлялся).
- Неподтверждённый/отрицательный допуск не разрешает create POST. Восстановление прежнего намерения не восстанавливает consent/authority: нужны ручная проверка и новое подтверждение; повтор сохраняет idempotency key, старый receipt не навигирует.
- Stale transient report явно помечен; access/identity failure скрывает данные. Question link открывает тот же portal/composer, сохраняет draft/focus, не добавляет GET/generate/POST; уже явный pending Send остаётся единственным synthetic POST.
- Tab/Shift+Tab/Enter ведут на реальные live/demo routes; это JSDOM semantics, не browser layout/SR proof.

Source anchors: `src/features/scans/create/useScanCreate.ts:149–195,201–329,390–490`; `src/features/scans/create/ScanCreateView.tsx:212–284`; `src/pages/scans/ScanDetailPage.tsx:170–222,340–358,595–612,634–638`.

**Remaining bug repros: 0. Минимальный patch plan: исходниковые изменения не обоснованы; не открывать freeze ради предположений.**

## Свежие проверки, не исторические receipts

Inline `node --input-type=module -e` через установленный `vitest/node.startVitest('test', [], options, overrides)`, CWD `/Users/vsevolod/Documents/oldstartup/diplom`. Две последовательные группы; `config:false`, `envDir:false`, `watch:false`, `cache:false`, `maxWorkers:1`, `fileParallelism:false`, jsdom, JSX automatic, alias `@ → src`, coverage/optimizers disabled, middleware-only server, watch/ws disabled. Никакого full suite/build.

| Точный existing test path | PASS |
|---|---:|
| `tests-vite/ui/DemoAuthPage.test.tsx` | 12 |
| `tests-vite/ui/authRevalidationGate.test.tsx` | 10 |
| `tests-vite/ui/task54AuthSecurity.test.tsx` | 30 |
| `tests-vite/ui/scans/task53RepositoryTags.test.tsx` | 19 |
| `tests-vite/ui/scans/pendingCreateRemount.test.tsx` | 6 |
| `tests-vite/ui/scans/websiteBCreateFailures.test.tsx` | 4 |
| `tests-vite/ui/scans/refactor/questionLinkOpensChat.test.tsx` | 7 |
| `tests-vite/ui/scans/scanDetailStaleSnapshot.test.tsx` | 10 |
| `tests-vite/ui/scans/scanShellNavigation.test.tsx` | 18 |

**Итого: auth52 + Create/report64 = 116/116 PASS, 9 файлов, skipped0, failed0, unhandled0; corrected harness exit0**, завершён `2026-11-11T06:25:59.584Z`. Первый inline command имел синтаксическую ошибку runner до исполнения тестов; исправлена только команда, не продукт. Логи — в tool output этого прохода; evidence-файлы не создавались/не перезаписывались. `createParity` с disk-writing receipts намеренно не запускался. Lint/types заново не запускались: source/test edits отсутствуют.

## Byte preservation / source binding

223 файла `src` + `tests-vite`: SHA256 от sorted relative path + NUL + bytes **до** (`06:24:30.899Z`, затем `06:25:30.466Z`), после каждой группы и **финально** (`06:26:36.181Z`) одинаков:

`9499b76349a2a8f66c532a725b5177ff97faf70940b30214dc3a247ed2253d61`

Question-link freeze совпадает с предыдущими receipts:
- `ScanDetailPage.tsx`: `7293d8ea79adb71c37e1d9354e7bc04bddf27f65c1bfb0dcbcaff011c5738032`
- `ScanChatWidget.tsx`: `424540df9553c41193ab033bb230ebd3fa987c81a1ef792a713a514bebca0a8a`
- Dedicated regression: `ab1e6c0ba2440472236f402a1f6f4dd623f878cf80f17f7c368a7781abcddcc7`

## Что нельзя объявлять завершённым

Actual deployment/postflight **UNVERIFIED этим аудитом**. По текущему `35-final-handoff.md:3–13,36,50–54`: rollout HOLD, последний reported `ready=false`, `locked=true`; новые API/web не стартовали, postdeploy runner не released. Это атрибутированный operational blocker, не новый UI bug и не свежая runtime observation. Никаких probes/retries здесь не было; продолжение исключительно у parent/operator по отдельному разрешению.

Реальные auth cookies/mail delivery, native browser validation/keyboard across every form, audible SR и pixel/zoom не доказываются mock/JSDOM PASS. Поэтому корректный итог: **этот frontend flow-срез прошёл, но полностью законченный и успешно опубликованный сайт не подтверждён**.
