# 31 — DIP-TASK-36: финальный read-only original-AC review

Дата: 2026-11-11. **Итог по полной исходной задаче: HOLD.** Это evidence gap отложенной nginx-матрицы, не установленный production defect. **3/3 nginx fixtures и89/89 root files /2088/2088 tests действительно PASS**; старые503/selector failures не оставлены текущими blocker. Но эти результаты не равны прямо требуемой полной nginx/native/recreation матрице.

Новых nginx/live/browser/native/scanner/provider/Docker запусков нет. Source/production tests/configs не редактировались. MCP только read-only; status/progress/comments/dependencies/specs не менялись, задачу или родителей не закрывали. Отдельно разрешённый backend168 harness-only follow-up описан в report25 и не выдан за TASK36 execution.

## 1. Exact authority — полный оригинал, не восстановленный checklist

Прочитаны через MCP `DIP-TASK-36` **целиком**, включая весь единственный returned comment; `DIP-PLAN-8`, полный `DIP-TASK-35` с comments, текущая project policy, dependencies/references36.

- Task36 node `27002591-aa5a-44c6-b2ed-1cbd9e4ca8cf`, **version1**, status **backlog**, original updated_at `2026-10-07 11:43:28.465908+00`.
- Components: `DIP-COMP-1`, `DIP-COMP-3`; их binding не изменялся.
- Единственный dependency — **DIP-TASK-35, done**. Это не execution blocker и не доказательство выполненной36. References response пустой.
- PLAN8, пункт4: **«Отдельная полная регрессионная матрица отложена пользователем, оставить самостоятельной backlog-задачей. Не выдавать её за PASS.»**
- Полный исходный body36, verbatim:

> Отложенная пользователем полноценная проверка после eligibility429fix. Запускать отдельным запросом, не в текущем коротком цикле. Матрица: длительное открытие create form, auth refresh/focus, две вкладки, 429 rate/concurrency/capacity и window rollover, stale session/consent, SSE reconnect/Last-Event-ID/disconnect+GET fallback, cancel/retry/replay, реальные nginx standalone/combined CVE+Secrets+SBOM, сохранность counts/IDs/report послеreload/recreation, boundedresource/DBexpiry. Сохранить auth/JWT/privatehostsigner/LOCALselector/volumes. Все unknown/failure не показывать как ноль; evidence датировать. Не закрывать TASK2/3 или объявлять их полную квалификацию на основании этой отдельной проверки.

Comment `7fc5e7ea-f165-45e8-af84-00f6e6912937`,15-Oct, прямо оставлял всю матрицу NOT VERIFIED. Его historical Docker failure **не объявляется сегодняшним состоянием Docker**: такой команды сейчас не было. Позднейшие green receipts учитываются ниже; comment не отменяет их.

## 2. Проверенные existing evidence — без повторного исполнения

### A. Исправленные nginx HTTP fixtures —3/3 PASS

Прочитаны report01, все215 строк `server/api/src/oci/nginx-local.http.test.ts` и retained TAP `test-results/completion20261111-scanner/focused-node23.tap`. SHA256 обоих **фактически пересчитаны и совпали**:

- Test: `1aaa07eea07be1171170735bc00ba9e536dc393e78302af3a9e3c3ea1a916ea3`.
- TAP: `a44d230d95414cf26b6086a3bea69cd1aa89ec7962e8bc1618a4490ea50e38f4`.
- Node23 recorded command, cwd `server/api`: `env -i PATH=/Users/vsevolod/.nvm/versions/node/v23.11.0/bin:/usr/local/bin:/usr/bin:/bin TSX_DISABLE_CACHE=1 node --import tsx --test --test-concurrency=1 --test-reporter=tap src/oci/nginx-local.http.test.ts`.
- **Exit0,3PASS/0fail/skip/cancel/todo,1135.438583ms**. Это существующий execution report01, не новый запуск данной проверки.

Фактическая граница: real temporary Nest/cookie/SQLite и ephemeral loopback HTTP; readiness/resolver/clock управляются seam. Enrollment фиксируется **до** AuthStore/Nest construction; guard не ослаблен. Case1,`:44–117`, проходит30/min,2/subject,8/process,1024-map, rollover без потери active counts, Retry-After/no-store, admission capacity и exact202 replay. Case2,`:119–177`, auth/Origin/media/allowlist403/foreign404, readonly eligibility, policy-before-replay, scanner/DB-unavailable/default-closed/logout. Case3,`:179–215`, enrollment drift503/no expensive calls/no idempotency/no enqueue. **Никакого реального nginx scanner или CVE bundle этот fixture не запускает.**

### B. Полный final root freeze —2088/2088 PASS

Прочитаны report09,`:425–489`, actual `final-root-freeze/receipt.json`, а также aggregate/per-file/case statuses из сохранённого `results.json`, без giant JSON dump. **Подтверждены**, а не просто приняты со слов:89 passed files,151 JSON suites,2088 passed assertions, success=true, exit0, no unhandled/timeout. Execution UTC `2026-11-11T02:14:06.004023Z` → `02:17:16.911814Z`,190.807s.

Relevant subsets внутри **этого же** root run, не отдельные reruns и не добавка к2088:

| File in `tests-vite/ui/scans/` | PASS |
|---|---:|
| `liveScans.test.tsx` |106 |
| `scanTransport.test.ts` |33 |
| `ScanPages.test.tsx` |38 |
| `sessionLaunchRecovery.test.tsx` |19 |
| `pendingCreateRemount.test.tsx` |6 |
| `reportPaging.test.tsx` |86 |
| `task39Report.test.tsx` |34 |

Root scope — `tests-vite`/`src`, не backend API suites или реальный nginx E2E. Существующий isolated Chromium composer test не делает этот run настоящей двухвкладочной nginx проверкой.

Root results SHA256 `fd9721f461cf73bd0baf77a6fd4e8fe7c329f3101522b9e04f9ec51e447332ec`; receipt `10c76f4237545103ce671dddc404b032c19b576be4386355678047b7531ee7f2`. Frozen1130-file digest `c9a46a8cdf1f1aeba3053d1fdc094119b4cf05ac5b859c3065ad420f35dd155a`. Новый offline backend168 baseline/after и заключительная metadata сверка совпали с этими1130 paths; drift/changed0. **Старый report18 TIMEOUT остаётся историческим, но не текущим root verdict.**

### C. Уже имеющиеся actual native slices — не отрицать и не расширять

- Полный TASK35 comment `e0861758…`,7-Oct: один real isolated Secrets POST202→SSE200/GET queued→running→**cancelled**, cancel200, bounded focus/queue и synthetic browser429; preserving release34 accounts/27 scans. Это положительный narrow predecessor proof. **Completed Secrets findings, CVE/SBOM full matrix там прямо не заявлены**;36 оставлена deferred.
- Прочитан `tests-e2e/sol-sse-flow-f1b44c19-e8ae-425d-9b63-10a96ebcc35a.md`: actual NON-AI8081 execution **1-Nov16:53:19.588Z–16:54:26.563Z, exit0,8/8 checkpoints**. Exclusive wire replay136→138, terminal snapshot agreement/empty terminal replay и offline→online GET recovery действительно записаны. Там прямо отличены три wire connections от одного UI stream и запрещено объявлять новый UI SSE reconnect по одному GET recovery. Это retained public-report evidence, не новое исполнение/проверка private runtime этой lane.
- Прочитан `tests-e2e/non-ai-batch-b5762101-d14a-44b6-bdba-390b14a98036.md`: один native normal scan completed с4 checks, reload/тот же decoded GET; второй cancel; нет manufactured lost-cancel/terminal-race или active SSE logout proof. Исходный финальный `observations.unhandled=true` остаётся неразобранным harness flag, а source deployment hash там независимо не аттестован. **Не превращать эти named positive checkpoints в fully clean TASK36 packet.**

## 3. Original contract1:1 — GO/HOLD по каждому фрагменту

Ниже авторские row IDs для **дословных фрагментов ненумерованного body**, не придуманные дополнительные AC. **GO** означает достаточный proof указанного ограниченного фрагмента/guard; это не full-task GO. **HOLD** означает конкретно недостающую qualification/evidence, не доказанный product bug и не разрешение её запускать сейчас.

| ID / точный original fragment | Verdict | Конкретный proof / что точно осталось |
|---|---|---|
| R0 «Запускать отдельным запросом, не в текущем коротком цикле» | **GO — scope соблюдён** | Эта lane делает только original-AC adjudication; full deferred matrix не стартовала. Текущий запрос запрещает native/new scans/live, значит не является разрешением на запрещённую часть36. |
| R1 «длительное открытие create form» | **HOLD** | Root `liveScans:218–248` действительно проходит overlap/settled rerenders и clock+5001ms focus TTL. Это не отдельный датированный long-open journey с длительностью/жизненным циклом формы и request trace. Не требуется выдуманный многочасовой норматив; нужно явно квалифицированное long-open наблюдение, а не переименование5s TTL case. |
| R2 «auth refresh/focus» | **GO — controlled contract** | Root106: slow-focus TTL/не identity storm, session revalidation/transient verification failure/manual recovery; stable SSE across `/me` invalidation в`:882–910`. Предшественник35 дополнительно записывает actual browser8-focus burst. Не объявляется новая live auth/session qualification. |
| R3 «две вкладки» | **HOLD** | В прочитанных receipts нет exact двух одновременно открытых nginx create/detail contexts с общей cookie authority, переключением/инвалидацией сессии, согласиями, original intent/replay и ограниченными счётчиками. Два субъекта в HTTP fixture и два последовательных mount/reopen — не две реальные вкладки. |
| R4 «429 rate/concurrency/capacity и window rollover» | **GO — actual temporary HTTP + controlled UI** | Fixture case1`:78–112` реально достигает всех трёх limiter causes/window rollover и admission capacity/replay; root rate/admission-wait cases проверяют manual retry, selection/consent и отсутствие expiry polling/POST. Это не утверждение, что browser native rate exhaustion уже исполнялся:35 прямо маркировала его synthetic. |
| R5 «stale session/consent» | **GO — controlled guards** | Root `liveScans:343–409`: checks/consent/changed-back/subject/unmount сохраняют POST fence;106/19/6-case files проверяют transient `/me`, fresh manual eligibility/consent и exact original intent после remount. Fixture drift503 сохраняет authority guard. Ни старый consent, ни hint не стали admission. |
| R6 «SSE reconnect/Last-Event-ID/disconnect+GET fallback» | **HOLD — полная nginx строка; bounded slices GO** | Root `scanTransport:181–239`, `liveScans:802–910` проходят timer/error/open/dispose/hints/coalesced GET и auth-stop; `Last-Event-ID` в названии root case использует **mock EventSource**, не wire header. Есть actual1-Nov cursor replay/GET recovery из C; текущий `scans.events.test.ts:37–58,186–252` содержит durable exclusive replay/disconnect/quota cases, но он только прочитан, не исполнялся в root2088/новом168. Не найдено сопоставление всей исходной nginx reconnect/disconnect/Last-Event-ID строки с нужным nginx run/profile и применимыми bytes. Не утверждается, что реального SSE proof вообще нет или что нужен новый прогон при наличии подходящего retained receipt. |
| R7 «cancel/retry/replay» | **GO — bounded contract slices** | Actual cancellation уже есть у35; fixture3 проходит exact admission replay202 при закрытой readiness без повторной enqueue. Root `ScanPages:675–695` lost-cancel→authoritative GET cancelled/running сохраняет ровно1 cancel POST при focus/online; `liveScans:314…` exact ambiguous key и manual retry. Это не потерянный native response: такая инъекция в C явно NOT VERIFIED. |
| R8 «реальные nginx standalone/combined CVE+Secrets+SBOM» | **HOLD — решающий literal gate** | A не запускает scanner вообще; B — controlled UI/transport;35 real Secrets намеренно cancelled. C содержит actual completed normal4-check positive, но прочитанный отчёт не устанавливает весь **nginx** standalone/combined набор, pinned input/check results/source applicability. Нельзя приписать ему каждую standalone проверку или назвать JSON fixture реальным scanner stdout. При наличии точного retained nginx packet можно проверить его вместо нового scan. |
| R9 «сохранность counts/IDs/report послеreload/recreation» | **HOLD** | Root86/34 сохраняют cursor/page/owner/count/identity/fingerprint/foreign-data contracts; C подтверждает один actual completed reload с тем же snapshot. Нет полного сопоставления исходной nginx матрицы с counts/ID-set/report до/после **recreation**, сохраняющей требуемый namespace/volumes. UI remount или новый scan с другим ID не заменяет этот шаг. |
| R10 «boundedresource/DBexpiry» | **HOLD** | Исторический35 release наблюдал worker1GiB/swap0; A`:163–165` проверяет DB_UNAVAILABLE через injected `db=false`; backend25 покрывает fake timeout/overflow. Это полезно, но не qualified nginx resource/actual DB-expiry часть матрицы. Нужен подходящий retained receipt либо отдельно разрешённая изолированная проверка без изменения подписанного manifest/production guards; здесь такой запуск не разрешён и не делался. |
| R11 «Сохранить auth/JWT/privatehostsigner/LOCALselector/volumes» | **HOLD — preservation полного QA execution** | Исторический35 имеет собственный preservation receipt; текущие1130 public bytes неизменны и эта lane не трогает private state. Это не before/after preservation ещё не выполненной полной36 матрицы. Не требуем читать секреты: достаточно операторского sanitized fingerprint/logical-snapshot proof со scope данного execution. |
| R12 «Все unknown/failure не показывать как ноль» | **GO — current controlled contract** | Root `scanTransport:7–15,38–53,84–160` различает absent/cancelled/failed/unsupported/checked-zero, сохраняет независимые outcomes/provenance; root106/38 подтверждают неизвестный процент/результат, не нулевую безопасность. Parser/ID masks не ослаблены. |
| R13 «evidence датировать» | **GO — для существующих доказательств/этого review** | UTC root execution, report01 retained command/time и dated native slices C перечислены отдельно; новый backend execution02:25:40Z не подставлен как дата nginx execution. Будущий full packet должен иметь свою фактическую дату. |
| R14 «Не закрывать TASK2/3 или объявлять их полную квалификацию…» | **GO — no cascade/no overclaim** | Ни36, ни2/3, ниPLAN8/BUG1 не изменялись. Результаты отдельных task reviews и root suite не используются для автоматического каскада. |

**Общий вердикт остаётся HOLD:** R1/R3/R6/R8/R9/R10/R11 не закрыты exact applicability/full-matrix evidence. Упрощение этого body до3 fixture tests + root2088 означало бы незаметное сокращение scope. Обратная крайность тоже неверна: уже пройденные R2/R4/R5/R7/R12 не предлагаются для очередного полного unit rerun и текущие source fixes не нужны.

## 4. Exact parent action — без исполнения/закрытия сейчас

1. **Parent review этого HOLD и existing evidence mapping.** Сначала принять/предъявить существующий **dated, source-/input-bound nginx matrix packet**, если он уже есть: какие long-open/two-tab journeys, какие standalone/combined check sets, какие SSE cursor/recovery события, counts/IDs/report/recreation и resource/expiry/preservation records он реально содержит. Тогда missing rows можно пересмотреть read-only, без нового scan.
2. Если такого proof нет, literal original36 требует **отдельного явного GO на отложенную полную nginx admission/realtime QA** плюс reviewed preservation strategy/точный isolated namespace/fixed selector/finite execution budget. Это отдельное решение владельца; **нынешнее “no native/new scans/Docker/live” не обходится**. Current production нельзя использовать как test fixture; auth/JWT/private signer/volumes/подписанный manifest/guards не меняются ради зелёного результата. Данный отчёт не содержит команды запуска и не даёт такого разрешения.
3. Если пользователь сознательно не хочет эту матрицу, возможен только **явный owner scope/waiver disposition**, а не tested PASS и не агентская no-spec-impact декларация, подменяющая невыполненный QA. Здесь такой waiver не получен и не записан.
4. **Tracker close пока не GO.** Dependency35 done снимает только blocker; статус36 остаётся backlog. Даже последующая приёмка36 не должна закрывать2/3/родителей каскадом. Strict-close paperwork рассматривает parent лишь после фактической original-AC disposition, не вместо неё.

## 5. Integrity / writeset

Новый report31 и appendix к собственному report25; остальное — только собственный ignored harness/evidence. `test-results/completion20261111-backend-final/ipc-final/task36-evidence.json` сохраняет read-only извлечение root2088 aggregate/per-file/case names, nginx/TAP/root hashes, текущий freeze comparison и pins final harness. Исходные evidence не переписаны. Root/nginx tests в этом review **не перезапускались**, новые product tests не добавлялись, production freeze/557056 capacity сохранены.
