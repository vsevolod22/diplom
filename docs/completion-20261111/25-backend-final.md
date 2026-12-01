# 25 — Final offline backend regression — 2026-11-11

## Итог и границы

**Тесты: PASS, 168/168. Оба API typecheck: PASS, exit0, без диагностик.** Тот же набор исполнен дважды: исходный и затем трассируемый прогон; это **168 уникальных TAP cases, не336**. Product/test failures, skips, cancellations, todo и timeouts:0 в обоих прогонах. Общий evidence harness **не объявляется безусловно зелёным**: его exit1 и ограничение exit-audit изолированы ниже, исходные receipts сохранены.

Только существующие14 тестовых файлов: discovery extraction, ModuleAPI safe status/transport, cross-sink minimization, controlled history, account/session/reset. Никакого full npm/pnpm workspace suite/build, реального сканирования, provider dispatch, HTTP listener/live API, Docker, мигратора, secret/private-env чтения, Git/Flownix или deployment. Production и tests не редактировались. Единственный новый неигнорируемый файл — этот отчёт; harness/log/receipt/hash evidence добавлены исключительно в игнорируемый `test-results/completion20261111-backend-final/`.

## Основание выбора и среда

Прочитаны root/API manifests, оба API tsconfig и предыдущие reports02/04/05/08/16. Test argv основаны на discovery receipt16, security freeze receipt02, controlled-history04/08 и существующих auth store/A3 cases; backend typechecks точно соответствуют двум API manifest scripts, без workspace chain.

Фактический интерпретатор: `/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node`; version probe exit0: **v23.11.0, ABI131, darwin arm64**. Cwd всех Node-команд: `server/api`.

Python запускает subprocess с **полностью заменённым environment**, не наследуя пользовательские переменные: PATH фиксирует указанный Node23; HOME/TMPDIR/TMP/TEMP указывают в новый принадлежащий harness scratch внутри evidence; `TSX_DISABLE_CACHE=1`, `NODE_DISABLE_COMPILE_CACHE=1`, `NO_COLOR=1`. Полный literal env/argv/bounds сохранён в `plan.json`. Ни `.env`, ни private runtime configuration не загружались.

Preload запрещает реальные HTTP(S)/HTTP2/fetch/WebSocket, DNS, TCP/Unix connections, UDP и listeners. Моки существующих тестов заменяют только их собственные transport seams. Контролируемые history contenders — реальные локальные Node subprocesses с IPC fd и только свежими временными SQLite; provider/quota dispatch в reserve branch отсутствует. Это процессный guard/тестовая наблюдаемость, **не kernel-level network certification**.

## Результаты с точными exit/count/bounds

| Группа | Первый exit / PASS | Трассируемый exit / PASS | Последний TAP duration, ms | Child bound, s |
|---|---:|---:|---:|---:|
| Discovery,2 файла | 0 /103 | 0 /103 | 690.620417 | 35 |
| ModuleAPI status,1 файл | 0 /23 | 0 /23 | 345.134417 | 35 |
| Security/cross-sink,6 файлов | 0 /22 | 0 /22 | 4160.728334 | 40 |
| Controlled history,3 файла с name filter | 0 /12 | 0 /12 | 2378.577958 | 55 |
| Controlled account,2 файла с name filter | 0 /8 | 0 /8 | 1502.891042 | 40 |
| API server typecheck | 0 /0 diagnostics | 0 /0 diagnostics | 3051.298 wall | 45 |
| API browser-contract-tests typecheck | 0 /0 diagnostics | 0 /0 diagnostics | 1670.098 wall | 45 |

Для каждой тестовой группы `fail/cancelled/skipped/todo=0`. Фильтры намеренно **не исполняют** legacy migration/HTTP account cases и невыбранные durable-summary cases; они не включены в168 и не объявлены пройденными. `--test-timeout=30000` дополнительно ограничивает отдельные Node tests. Первый harness:14349.119ms при global bound220s/terminal240s; трассируемый:14137.275ms при180s/terminal200s. Timings не являются performance claim.

## Точные test/typecheck команды

Ниже literal Node argv; окружение и preload заданы supervisor, как описано выше. Исходный preload — `offline-guard.mjs`; повторный — `trace-loader-guard.mjs`, который импортирует тот же неизменный deny-all guard и добавляет только provenance logging.

```sh
/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node --import tsx --test --test-concurrency=1 --test-timeout=30000 --test-reporter=tap src/scans/image-search.test.ts src/scans/image-search-generic.test.ts

/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node --import tsx --test --test-concurrency=1 --test-timeout=30000 --test-reporter=tap src/llm/tests/moduleapi-infra.test.ts

/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node --import tsx --test --test-concurrency=1 --test-timeout=30000 --test-reporter=tap src/worker/secret-findings.test.ts src/worker/scanner-errors.test.ts src/worker/scan-worker.cancel.test.ts src/security/identity.test.ts src/oci/registry-resolver.test.ts src/oci/audit-minimization-regression.test.ts

/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node --import tsx --test --test-concurrency=1 --test-timeout=30000 --test-reporter=tap '--test-name-pattern=^completion |^owner five-row |^eight maximum |^same-scope replacement |^known foreign owner |^global 64-entry |^actual history owner pending|^summary methods roundtrip|^summary corruption,' src/llm/tests/completion-history-regression.test.ts src/llm/tests/moduleapi-summary-capacity.test.ts src/llm/tests/durable-summary.test.ts

/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node --import tsx --test --test-concurrency=1 --test-timeout=30000 --test-reporter=tap '--test-name-pattern=^trusted session guard |^rate limits by email |^A3 (change fences |revoke fences |reset fences |concurrent account mutations |durable reset identity/|reset adapters:)' src/auth/auth.store.test.ts src/auth/auth.a3.test.ts

/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node ../../node_modules/typescript/bin/tsc --project tsconfig.json --noEmit --incremental false

/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node ../../node_modules/typescript/bin/tsc --project tsconfig.browser-contract-tests.json --noEmit --incremental false
```

Typecheck — оба полных **API** TypeScript-проекта, не root/frontend workspace typecheck и не только один test root. Компилятор не исполняет импортируемые migration/live tests и не пишет emit/build-info.

## Что действительно покрыто

- **Image-search extraction:** текущий private metadata helper через реальные search/normalization functions;78 characterization subtests, URL/URLSearchParams semantics, null/empty tag distinction, tag case, duplicate-query predicate, malformed metadata/authority/query, debit/deadline/mapping order, terminal/cache/cursor/owner/generation and admission/finally behavior. Legacy/result-only contract и255/128 grammar сохранены.103 TAP cases включают enclosing characterization test.
- **ModuleAPI safe status:** фактический transport→provider→exception-filter через injected HTTP/TLS wires. Numeric-only finite diagnostics, non200 до чтения body/headers, getter/canary traps, credential/TLS/guard/cancellation/framing, one-dispatch/no-retry и accounting observations.23 TAP cases не являются23 реальными upstream calls; все upstreams synthetic.
- **Security:** пять actual-chain cross-sink cases плюс17 normalizer/error/cancellation/identity/resolver cases. Literal-memory SQL→service API/SSE→ReportReader.collect→legacy/ModuleAPI preparation; raw-token minimization, foreign-owner404, hostile syntax before resolver/spawn, fixed argv/env, timeout/overflow через fake child. Реального scanner/provider/listener нет. Ранее записанный отдельный JSX/web all-sink inline в этот прогон не включён; новую browser/native qualification не заявляем.
- **History:**12 выбранных cases: zero-writer missing reads/publication guards, closed-handle reopen, owner/report/policy fencing, corruption≠missing,3 двухпроцессных last-slot/same-scope races, текущие finite bounds/no eviction, сохранение foreign rows, expired scopes и dispatched UNKNOWN liabilities. Только fresh temp schema5; migration fixtures/functions не запускались.
- **Account:**8 cases через actual AuthStore/PasswordResetService на новых temp DB: session persistence/rotation/stale authority, hash-only storage/rate bounds, change/revoke/reset fencing across connections/reopen и in-flight proof, atomic race/rollback, reset hash/TTL/reissue/single-use, KDF concurrency и disabled/misconfigured/drift/hung-adapter behavior. Delivery adapter — synthetic; реальные письма, аккаунты, credentials и HTTP не используются.

## Изолированные harness failures — не скрыты и не исправлялись в продукте

1. **Исходный `run.py`: exit1**, хотя все7 test/typecheck children exit0. Его строгий агрегатор считает любой denial ошибкой: в exit-audit записаны38 блокированных `net.createConnection` calls. `final-receipt.json` остаётся с `overall: FAIL`.
2. Отдельная bounded isolation-команда: `/Users/vsevolod/.nvm/versions/node/v23.11.0/bin/node --import tsx --eval ''`,10s child/20s terminal bound, **Node exit0**,117.999ms с проверкой hashes. Без единого product import воспроизведены2 блокированных Unix-pipe probes внутри owned scratch. Стеки ведут в установленный local TSX4.23.15: `dist/client-XItNFmsq.cjs` и `dist/require-CBjy4Foe.mjs`, обе функции `connectToServer`. Первый диагностический wrapper сам exit1: его слишком узкий classifier признавал только CJS filename. Этот receipt не переписан.
3. **Трассируемый `trace-run.py`: exit1**, снова все7 children exit0/168PASS. Все40 connection traces принадлежат этим TSX CJS/ESM functions и owned Unix-pipe paths, **каждый вызов затем входит в исходную throwing deny function, без исключений/разрешений соединения**. Unexpected origins/other denial types:0. Exit-audit содержит38 вызовов: у одного PID нет exit-hook записи. History fixture может SIGKILL собственного contender; на SIGKILL `process.exit` hooks не исполняются. Это ограничение полноты exit-audit, не падение history assertion. Для всех PID с exit-audit counters точно совпадают с trace; не утверждаем, что отсутствующий exit-hook сам по себе доказывает конкретную причину termination.
4. Финальная **read-only receipt/source сверка exit0**, без дополнительного исполнения тестов: `reviewed-disposition.json` фиксирует отдельные `testVerdict: PASS`, `typecheckVerdict: PASS`, raw harness exit1/FAIL и partial exit-audit. Ни прежний FAIL не переименован, ни guard не ослаблен. **Zero attempted IPC / fully green evidence harness не заявляются.** Никакого product regression/production repair по этим failures не установлено.

## Hash anchors и неизменность

Перед первым исполнением сохранён `before-sha256.json`:528 публичных source/test/config paths из `server/api/src`, `src` и7 manifests/configs. После обоих прогонов и финальной сверки: **changed0/missing0/added0** в этом corpus. Это проверка конкретных рабочих bytes, не Git/HEAD/deployed-artifact attestation и не atomic whole-machine freeze.

Все нижеследующие SHA256 одинаковы до/после; полные19 runtime anchors с размерами находятся в `final-receipt.json`/`reviewed-disposition.json`:

| Runtime path, repository-relative | SHA256 |
|---|---|
| `server/api/src/scans/image-search.ts` | `6b7bd6780b514e0bb4bdda2e6c8ad1494e1ac1b4f70421a268394f9c4c3c224d` |
| `server/api/src/oci/gateway-transport.ts` | `dcad74dea2cd0ecde0d91551ea829709e7059a4d49d8c7993a6469a827bffa53` |
| `server/api/src/llm/moduleapi-transport.ts` | `18c6834e9b8099585b558550a58b8f8a8bbfd30a370fba8f2ce16c79b6cdcb85` |
| `server/api/src/llm/openai-http-diagnostic.ts` | `5a99414136291c757f03f152b3e0acc1b5a66d6fb9e9964edc329f796d4715f7` |
| `server/api/src/llm/moduleapi-prepared-request.ts` | `86ecd831312dee3bdbe73f7a31e8e85f409fe0f6599bcf1a77eb9241317aff7d` |
| `server/api/src/llm/report-context.ts` | `997049df275d2f53e119af4f213a2bc5193d6692e55df38d741c4af3237e5922` |
| `server/api/src/llm/history-store.ts` | `65039f46df067aa13ac2d35d181c120195e64f0e37c291a5b6ae7f660d00d65e` |
| `server/api/src/llm/history-capacity.ts` | `34d4077fd36681cce9412aa7ad59a44d3adc6ba8edf195aab0fb47771a36be4f` |
| `server/api/src/llm/summary-record.ts` | `22efae0fccb65217bc2cacf9532f908cea8e833ab17e125b018e93c04dfa98ff` |
| `server/api/src/auth/auth.store.ts` | `99dda9f09e04e2fb1ba7687f10c05bf937146f438502e7a316d23887126749ba` |
| `server/api/src/auth/auth.controller.ts` | `9b9652491f87cc26b07d1d7b928f895b9d987a247c419571d95e07d1164c5845` |
| `server/api/src/auth/password-reset.service.ts` | `0caec64c360e89f489679a3141811229faef71a3a1a92a02e89b0a7b98bd2b9d` |
| `server/api/src/ledger/ledger.ts` | `333d117036529c26675ecbcf9be2a96280a8b0196f65b3ceba073d33f4dfc91c` |
| `server/api/src/scans/scans.service.ts` | `1bc97d838637fcf58f9b7fd9a9bd243766b179acd04d1e08e4cc9c648b453a30` |
| `server/api/src/worker/scan-worker.ts` | `7c4ee653061cccd59cc763ec826e0bb1579ff167d4630f981c5f92cb54a5fea9` |
| `server/api/src/worker/secret-findings.ts` | `a70c6e07e661cce190d1f7d161802a6de5416f9d912c819a951bc9abb083fe67` |

**Capacity preservation, не policy decision:** текущие owner8 summary slots/557056 bytes, global64 entries/2097152 bytes, entry69632 и DB8388608 проверены существующими tests. `history-capacity.ts` совпадает с прежним anchor `34d4077f…36be4f`. Лимиты, capacity version, admission, eviction и UNKNOWN-liability rules не менялись; историческое расхождение262144/557056 не разрешено и не замаскировано этим прогоном.

## Evidence / disposition

`test-results/completion20261111-backend-final/` содержит original `run.py`, неизменный deny guard, plan, before/after hashes, group logs/receipts, `final-receipt.json`; loader-only isolation log/trace/receipt; trace wrapper/runner, `traced-*.log`, per-group receipts, complete40-call provenance, `traced-final-receipt.json`; итоговую `reviewed-disposition.json`. Файлы создавались эксклюзивно, прежние evidence не заменялись.

**Scoped backend regression GO:** текущие выбранные runtime contracts и оба API typecheck проходят; demonstrated product blocker не найден. Это не full-suite/public/native/provider/deployment qualification и не решение о tracker/spec/лимитах. Source/test freeze сохранён; интеграция/deployment остаются у родителя.

## Финальный authorized harness-only follow-up — aggregate теперь exit0

2026-11-11, завершён `02:25:40.614567Z`. Это новый результат после отдельного разрешения пользователя, **не переписывание прежних aggregate1/FAIL receipts**. Старый deny-all guard, runner, traces и неуспешные classifiers оставлены неизменными. Новые файлы только в `test-results/completion20261111-backend-final/ipc-final/` и новый короткий owned scratch `test-results/ipc25-*`; production/tests/configs не редактировались. Этот appendix и отдельный read-only TASK36 report31 не меняют спецификации или tracker.

### Доказуемо узкое исключение TSX AF_UNIX

Новый `unix-ipc-guard.mjs` допускает **только одновременно**:

1. `net.createConnection` вызван напрямую из одного из двух заранее прочитанных local TSX4.23.15 helper-файлов; realpath и SHA256 обоих проверяются до application imports и после запуска. Одного похожего stack substring недостаточно: direct caller frame обязан совпасть с точным pinned helper path.
2. Единственный target — literal string `join(ownedTMPDIR, 'tsx-' + geteuid(), ppid + '.pipe')` данного процесса, без options/host/port, дополнительных args или иных путей. Parent PID и UID вычислены самим процессом, а не принимаются из запроса теста.
3. Scratch/TMPDIR — новые canonical directories текущего UID, mode0700, без symlinks; optional `tsx-<uid>` directory отсутствует либо имеет те же ограничения. **Существующий endpoint не разрешён.** Перед каждой попыткой `lstat` подтверждает отсутствие точного pipe; путь короче100 bytes для macOS AF_UNIX.
4. Исходный native `Socket.connect` доступен только внутри синхронного одноразового scope этого разрешённого вызова, с повторной проверкой exact normalized path. Direct socket calls, `net.connect`, listeners любого типа, остальные Unix paths, TCP/HTTP(S)/HTTP2/TLS/DNS/UDP/fetch/WebSocket остаются запрещены. Никакого универсального AF_UNIX/loopback grant или broker/Docker socket allowance нет.
5. Unexpected success connection или error не `ENOENT` записываются как failure. Никакой IPC listener/server не создаётся: в этом запуске все разрешённые attempts закончились **ENOENT**, без установленного соединения/отправки payload.

Это harness exception для отсутствующего служебного TSX parent pipe, не production/security-policy изменение и не kernel-level confinement certificate. Root0700 и process guards описывают границу контролируемого offline запуска, не защиту от произвольного враждебного процесса того же OS user.

Pinned helper hashes:

- `client-XItNFmsq.cjs`: `cc72bed2d57324f12318efdc804772a2de18a3deb836ab1d63bdc493ad542113`.
- `require-CBjy4Foe.mjs`: `b1156f2ecff29ef55801df8f4e1d9b34a5eae32e04dfcf3b8c2557fe191264c2`.
- Новый guard: `b1d4d3a4943b445c7b9c40d507f262d9d3f4866db7a93a1ac7336743b0829ebe`.

### Исполнено ровно одно новое bounded168 + typechecks

Команда из repository root:

```sh
python3 test-results/completion20261111-backend-final/ipc-final/run-once.py
```

Exclusive sentinel запрещает повтор этого execution. Global bound180s/terminal200s, elapsed **14267.988ms**. Node23.11.0; те же literal test/typecheck argv и filters из предыдущего раздела, новый полностью заменённый clean env/owned HOME/TMPDIR. Полные argv/environment/bounds — `ipc-final/plan.json` и per-group receipts.

До backend execution выполнены два коротких safety preflight, оба exit0: **17 assertions** =11 pure policy +6 actual runtime-denial checks,80.838ms; затем `node --import tsx --eval ''` без product imports,125.201ms, ровно2 allowed missing-pipe probes/no unexpected events. Эти assertions/probes не прибавляются к168 product TAP cases.

| Новый конечный child | Exit | PASS / FAIL | TAP duration, ms |
|---|---:|---:|---:|
| Discovery | 0 | 103 /0 | 662.907958 |
| ModuleAPI status | 0 | 23 /0 | 328.559125 |
| Security/cross-sink | 0 | 22 /0 | 4154.941208 |
| Controlled history | 0 | 12 /0 | 2338.557334 |
| Controlled account | 0 | 8 /0 | 1452.632125 |
| API server typecheck | 0 | 0 diagnostics | 2986.124 wall |
| API browser-contract-tests typecheck | 0 | 0 diagnostics | 1605.206 wall |

**Новый aggregate PASS / supervisor exit0;168/168, fail/skip/cancel/todo/timeout0.** Allowed AF_UNIX probes40, `ENOENT` events40, unexpected/deny network events0 в product run. Все22 guard-start процесса имеют22 guard-exit записи в этом запуске. Агрегатор больше не требует исполнения exit hooks на SIGKILL: реальные start/probe/deny/error events пишутся сразу, результаты тестов берутся из supervisor child exits/TAP. Таким образом исправлена и ошибочная зависимость от необязательного exit hook, без маскировки forbidden I/O.

### Freeze и evidence

Новый baseline — все **1130** путей уже зелёного root freeze. Перед новым backend run они точно совпали с checkpoint root2088; после run и заключительной read-only сверки **changed0**. Root suite заново не запускался. History capacity557056 и SHA `34d4077fd36681cce9412aa7ad59a44d3adc6ba8edf195aab0fb47771a36be4f` неизменны; никаких capacity/spec policy решений этим этапом не принято.

Evidence: `ipc-final/{run-started.json,policy.json,plan.json,before-sha256.json,after-sha256.json,guard-selfcheck*,loader-only*,run-audit.jsonl,*.log,*.receipt.json,final-receipt.json,task36-evidence.json}`. Final receipt SHA256: `e8e58fe1b726faa5c874adf4be3523e8e51749e3d96dc8432c09a1f990844435`; runner SHA256: `d16b3dfdb3165c5c4b924da4a27652fb04098d039a3453478ceaef42f9438fab`.

**Итог follow-up:** прежний aggregate caveat устранён для этого реально выполненного bounded запуска; прежние failures остаются историческими. Нет source/test edits, full-root rerun, native scan/provider, HTTP/listener/live, Docker, миграций, secret/private-env чтения или Git/Flownix writes.
