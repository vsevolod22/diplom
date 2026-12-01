# 37 — TASK10/22/23: актуальный контракт и один focus-дефект

## Итог и границы — 2026-11-11
**Весь сайт finished/deployed-ready объявлять нельзя.** Эта lane проверяет только остаток original AC10/22/23; общая матрица принадлежит автору07. Production/tests/CSS/Flownix/Git не изменены. Единственная постоянная запись этой работы — данный файл; нет live8080/8081, Docker, private env/credentials, provider/paid или deployment операций.
Перечитаны полные TASK10/22/23/45 со всеми комментариями, полная текущая DOC2v16, policy, целиком `docs/ui-ux-product-pass.md`, `docs/product-experience-v2.md`, актуальные приложения28/29/35 и browser evidence10. DOC9v13 также был прочитан полностью в предшествующей части этой же проверки. Старые assertions/ограничения не применялись без проверки поздних решений.
**Найден ровно один новый подтверждённый code/DOM defect ниже. Второй не установлен.** Непроверенный SR/contrast/native/performance не называется автоматически дефектом. Принятые landing/UI, refactor57 и удаление обычных chat refresh/stop не пересматриваются.

## Sheet → native select: позднее решение найдено, возвращать Sheet не нужно
1. Original bodies TASK10 и22 прямо требуют mobile Sheet. DOC2v16 сохраняет «Sheet — только для мобильного фильтра»: это ограничение применения Sheet, не столь же однозначное требование обязательно создавать его; соответствующий mobile scenario также остался историческим.
2. TASK45 comment `882d0975-8022-4b05-bf9a-164535c3fe93` (02Nov21:35) фиксирует новый explicit GO на report-only increment и один видимый mobile category control.
3. **`6f4887a8-94ea-495a-802e-e308a9528ff2` (02Nov21:40) прямо описывает BEFORE отдельная mobile filter Sheet → AFTER один native category select desktop/mobile, без портала.** Expanded controls/SBOM draft и stale guards сохранены. Это конкретная поздняя согласованная реализация, а не вывод только из общего эстетического одобрения.
4. Последующие TASK22 usability/product-v2 комментарии и полные локальные документы сохраняют эту композицию; текущий `ScanDetailPage.tsx:658–684` действительно имеет один label/select «Показать находки». `product-experience-v2.md:83,101–114` не требует возвращения Sheet. User acceptance текущего UI сохраняется.
5. В прочитанных полных DOC2v16/DOC9v13 и TASK10/22 не найдено отдельного явного изменения их Sheet wording. Закрытие исходного TASK45 (`243cbbde…`, `14ef6263…`) специально ограничено его original AC и не принимает весь поздний IA/spec debt.
**Disposition:** замену считать авторизованным superseding product decision, а не недостающей UI-фичей. Прежний29 literal FAIL уточняется до **contract wording reconciliation**. Родителю остаётся явно связать narrow native-select replacement с AC10/22 и спецификацией, сохранив историю. Здесь никаких spec/tracker writes; не восстанавливать Sheet ради старой строки.

## P2/F1 — pending-disabled фильтр теряет настоящий browser focus
**Сценарий:** completed report, раскрыты SBOM и «Фильтры и сортировка · Пакеты»; введён ещё не применённый package draft. Фокус на «Сортировка · Пакеты». Смена `name:asc` → `name:desc` запускает первую страницу с `cursor=undefined`; ответ намеренно отложен. Native fieldset становится disabled, Chromium сбрасывает activeElement в `BODY`; после успешного ответа прежний select включён, но focus остаётся `BODY`.
**Actual source cause:** `ScanReportSections.tsx:131–153,425–439,485–503` правильно вычисляет token/identity-fenced pending и оставляет controls вне keyed pager; `ReportViewControls.tsx:54–86,194–202` применяет native `<fieldset disabled={disabled}>`. Сохранение Fiber/DOM само по себе не сохраняет focus при native disable. Аналогичная wiring есть у vuln/secrets, но runtime этих двух веток здесь не проверялся.

### Исполненная ограниченная проверка
Два bounded terminal invocations, каждый ≤45s; не full browser matrix и не запуск старого suite. Использован существующий SBOM report/paging fixture-подход из `reportPaging.test.tsx` и actual `ScanReportSections → SbomReportControls → CursorReportPager`; synthetic transport возвращает согласованный report-v1 и позволяет вручную завершить второй read.
- Bundle собран **только в памяти** (`esbuild write:false`), entry/HTML/JS обслуживались только новым OS-ephemeral loopback server. Project/Vite config и env не загружались; CSS исключён: это focus/DOM, не геометрия/визуальная приёмка. Application fetch запрещён, внешние/API/nonGET запросы блокированы; browser/server закрыты в `finally`. Нет новых test/evidence файлов.
- Первая попытка keyboard `ArrowDown, Enter` не вызвала смену query в headless среде: assertion expected2 reads/received1, exit1. Это **harness/native-popup UNKNOWN**, не ещё один найденный product defect и не keyboard-popup PASS.
- Вторая попытка: Chromium **147.0.7727.15**, 375×900 и1280×900. К select дошли `Shift+Tab` от draft; до изменения он действительно focused. Значение изменено через **Playwright `selectOption`**, не выдаётся за native-popup keyboard/phone acceptance. Второй read удерживался до наблюдения pending, затем явно released. Команда exit0; ошибки страницы0, запрещённые запросы0.

| Наблюдение | 375 | 1280 |
|---|---|---|
| До смены: select focused | true | true |
| Pending: select тот же DOM / disabled | true / true | true / true |
| Pending: activeElement / focus event | BODY / SELECT focusout | BODY / SELECT focusout |
| После settled `aria-busy=false`: select enabled / focused | true / **false** | true / **false** |
| Draft `unapplied-package` сохранён | да | да |
| Synthetic read trace | ровно2 | ровно2 |

Обе трассы: `sbom(cursor=null, limit25, sort=name:asc, ecosystem=null, name=null)` → `sbom(cursor=null, limit25, sort=name:desc, ecosystem=null, name=null)`. Draft не применился автоматически; лишних reads/POST нет. Это воспроизводит focus loss **реального компонента при query transition**, но не доказывает весь authenticated route, слышимое SR или native select popup.
Sampled source/test SHA256 до/после второй проверки совпали:
- `src/pages/scans/ScanReportSections.tsx`: `ffa07dcaa2e45a90cbb5b7975a3da3a0dddb14d1551bf2550a36db9d0897f0e5`.
- `src/pages/scans/ReportViewControls.tsx`: `a09c2c183fa199a152989c131b1fcbc3917e434c7caff004da5ed872d89a1000`.
- `src/pages/scans/CursorReportPager.tsx`: `894f42ecd66aae4762f81ef99dfa03578ff5bd49821ada3d4249f9ebaf6456d5`.
- `tests-vite/ui/scans/reportPaging.test.tsx`: `7f5e05e8c6b43c4c26c465f4b8aa88ac053cf230b8eca4eef5864b3dd7748d6f`.
Existing JSDOM assertions `reportPaging.test.tsx:497–542` сохраняют exact control identity/draft и проверяют focus, но immediate mocked response/jsdom не моделирует этот Chromium native-disable blur. Их PASS не отменяет F1.

### Минимальное предложение ДО любых изменений
**Отдельный GO; production target — `src/pages/scans/ReportViewControls.tsx`, без CSS/новой панели/изменения API или session logic.** При сохранении принятого native-disabled контракта: локальный explicit-action focus handoff на уже существующий стабильный summary перед disable; guarded return к инициировавшему control после settlement только пока summary всё ещё владеет focus и тот же component/report lifetime актуален. `preventScroll`; ручные Tab/pointer/focus движения отменяют возврат. Invalid form input не должен начинать handoff. Не добавлять глобальный restore на любой background update.
Это proposal, не уже реализованная/проверенная схема. Если handoff неприемлем как UX, нужен отдельный выбор focus-preserving pending interaction; не менять контракт молча. **Не** возвращать `disabled={false}`: TASK45 `46b882a8…` → `2ace6f2a…` → `3b0f1970…` → `6a4c6f2a…` явно согласовали pending disablement после более раннего TASK10 «controls доступны».
Future focused acceptance: существующие `reportViewControls.test.tsx`/`reportPaging.test.tsx` — native pending block, exact DOM/draft, first cursor, no duplicate GET, old token не unlock нового; один такой же isolated Chromium deferred regression — осмысленный pending focus/guarded return, manual-movement cancellation и owner/report replacement без focus theft. Stale/access fieldset, cursor/identity/fingerprints и query owner fences не ослаблять. `ScanReportSections.tsx`/`CursorReportPager.tsx` для этого варианта менять не требуется.

## Остальные проверенные границы: не переоткрывать уже исправленное
| Current anchor | Что подтверждено / граница |
|---|---|
| `ScanProgressPanel.tsx:45–60`; `ScanStatusAnnouncement.tsx:9–26`; Detail`:583–586` | B5 counts теперь обычный `<p>`; dedicated stable announcer локализует/dedup stage и terminal. Retained29 final88/88, не новый прогон и не audible PASS. |
| Detail`:631–638,901–908`; Widget`:17–23,23–69` | «Задать вопрос» открывает существующий portal с прежним focus handoff; scope/stale gate до open. Retained28 final15/15; больше не open bug. |
| Detail`:337–411,658–684`; ReportControls`:232–263,323–354` | Current click/effect source gates; именованные поля, unique help/error IDs; stale filters disabled. Terminal summary label корректный, coverage по умолчанию открыт. F1 относится к pending disable, не к keyed remount. |
| `SiteLayout.tsx:32–37,41–70` | Pathname-only focus/title, skip-link выбирает видимый heading; query/poll/session не инициируют route-focus effect. |
| `ScanChatPanel.tsx:12–27`; `chat/ChatView.tsx:173–195,205–236` | Старый keyed ChatScope; wrapperless extracted view; source current/pending gate, retry только draft/focus, UTF8/send labels и descriptions сохранены. Не возвращать normal refresh/stop. |
| `create/ScanCreateView.tsx:252–258,272–282` | Countdown виден отдельно от стабильной wait-region; ссылка на время нейтрально указывает «выше». Нет per-second live text. |

## Что ещё нужно для original AC, а не очередного редизайна
- **TASK10 in_progress/80 — HOLD:** F1; actual audible VoiceOver/macOS при controlled frequent updates; применимые contrast/focus states и native interaction proof. Sheet replacement — документационная reconciliation, не новая production работа.
- **TASK22 regression/70 — HOLD:** F1 по stable-focus AC; narrow Sheet disposition; source-bound mobile/render/bundle before/after и применимость требуемых трёх reviews. Формы/status/unknown≠0/coverage/source boundaries имеют scoped evidence, но не blanket whole-node PASS.
- **TASK23 backlog — HOLD:** его manual SR не заменяется DOM; Windows/NVDA отдельно при доступной среде. Полная применимая contrast/zoom/performance матрица и три раздельных security/correctness-a11y/OpenSpec reviews; зависимости10/22 остаются. Историческое «API отсутствует» не переносить на весь нынешний продукт; positive live receipts всё равно проверяются отдельно.
- Evidence10 сохраняет реальный tab zoom200 DOM и sampled keyboard/modal checks, но native select там `selectOption`; 103/111 nonblank raster pairs identical,8 different/strict wrapper exit1; blank zoom-modal PNG не visual PASS. Не запускался новый full browser audit; нет утверждения слышимого SR/реальной телефонной клавиатуры.
- **Deployment:** по прочитанному35 последний reported8081 `ready=false/locked=true`, `STOP_OPERATOR_REQUIRED`; новый API/web кандидат и postdeploy runner не запущены. Это атрибуция отчёта, не новый live probe. Исторические successful10Nov receipts и reported root2088PASS не означают текущую успешную публикацию. Операторские попытки не возобновлять этой lane.

**Родителю:** сначала отдельное решение по F1 и документальная привязка native select; затем только недостающие реально выполнимые acceptance gates. В этой работе ничего не закрыто/не выложено; код остаётся frozen.

## Отдельный GO: TEMP draft patch, НЕ применён — 2026-11-11
**Current original app source остаётся byte-identical.** Новый writeset только `test-results/sbom-focus/` плюс это приложение37. Parent OLD-compensation/unlock/release ещё обязателен до actual apply; ни patch, ни runner не применяют изменения на диск в `src/`. Recovery tests агента9 и bridge helper другой lane не затронуты. F1 в оригинальной production-копии пока **OPEN**.
- Baseline сохранён **до candidate**: `ReportViewControls.baseline.tsx`, `baseline-manifest.json` (130 pinned src/old-test/config files); original SHA `a09c2c183fa199a152989c131b1fcbc3917e434c7caff004da5ed872d89a1000`.
- Готовый single-file diff: `test-results/sbom-focus/ReportViewControls.patch`; полный TEMP candidate `ReportViewControls.candidate.tsx`, SHA **`accc0e1aaf6e4358633666576b415faaf63c0de5c40e23da4a1a37eda7d032c9`**. Net+53 lines, без новых dependencies/CSS/DOM wrappers/labels/queries. Изменение предназначено только для `src/pages/scans/ReportViewControls.tsx`; actual file НЕ изменён.
- По новому GO предыдущий summary-handoff proposal **не используется**. Сохранён native `fieldset disabled`; локальный native focusout listener фиксирует только blur своего реально disabled input/select/button с `relatedTarget=null` и activeElement=BODY. React synthetic focus events во время disabled commit не доставляются: это отдельно наблюдалось в memory-only diagnostic, не предположение из jsdom.
- Только SBOM передаёт полный serialized query key. После disable commit lease привязывается к этой query; возврат только при её settlement (`disabled=false`), прежнем connected control в том же fieldset, активном BODY, focused document, доступном/видимом target. Owner/report смена размонтирует existing keyed boundary; другой query отменяет lease. Focusin/pointerdown/keydown/window blur и unmount отменяют его. `preventScroll`; никаких global focus() на обычный rerender, summary handoff, timer, extra GET или восстановления stale-disabled controls. Unchanged Sections по-прежнему владеет token-aware pending; старый finally не unlock нового read.

### Исполненная квалификация candidate без actual apply
Новый dedicated regression: **`test-results/sbom-focus/sbomPendingFocus.test.mjs`**, actual `ScanReportSections`/`SbomReportControls` с deferred synthetic transport и native Chromium; subset edge cases монтирует actual контрол отдельно с controlled props. Все bundles/entrypoints в памяти, candidate подставляется только esbuild/Vite/TS host-ом; оригинальные imports/источники на диске не переписывались. Нет project env, app API, live/provider, full site/full suite, Docker или Git. Browser watchdog50s/tool70s; sampled130 hashes unchanged во всех завершённых receipts.
| Этап | Результат и честная граница |
|---|---|
| Initial baseline |18 PASS/6 FAIL:4 ожидаемых restore RED +2 ошибки нового owner-теста (новый owner правильно remount-ит закрытые disclosures). `browser-baseline-initial.json` сохранён. |
| Corrected baseline, до candidate |**20 PASS/4 FAIL**,0skip: success/error restore при375/1280. Исправлен только TEMP locator: hidden fresh owner controls читаются без раскрытия/focus; проверки owner/no-restore/draft-reset сохранены. `browser-baseline.json`. |
| Initial TEMP candidate |20 PASS/4 FAIL: React `onBlurCapture` не видел commit-blur. История `candidate-initial` и отдельный `candidate-initial-diagnostic.json` сохранены; original app не менялся. |
| Final TEMP candidate |**24/24 PASS**,0skip/todo/cancel,5.60s; Chromium147.0.7727.15. `browser-candidate.json`. |
| Existing controlled tests, baseline |**122/122 PASS**,3 files,9.56s: reportViewControls/reportFilterValidation/reportPaging. Старые files read-only. |
| Те же tests, virtual candidate |**122/122 PASS**,3 files,9.24s; positive load-substitution assertion выполнен; unhandled/skip0. Это те же122 cases, не244 разных. `controlled-tests.json` — observed stdout/assertion summary, не per-case JSON reporter. |
| Scoped TS/lint |Virtual candidate по original path +3 old-test roots/import closure: **0 TS diagnostics**; production-policy candidate lint0; новый MJS test/runner lint0; `scoped-checks.json`. |
Final24 проверяют success/error settlement, точный select/input DOM и values/draft/scroll, ровно initial+sort read без draft auto-apply; ручной focus→BODY/pointer/keyboard отменяет возврат; owner replacement/ignored-abort/unmount/query replacement, stale ancestor, ancestor-only disable, already-blurred и закрытый details не получают focus. Каждая ветка на375/1280. `selectOption` меняет значение после keyboard reach: это не native-popup/SR/реальная phone-клавиатура PASS.
Первый общий qualify command завершился exit1 **после обоих122 PASS/TS0/candidate-lint0** на ошибке TEMP lint config: Node-only globals не знали browser callbacks window/document. Исправлен только namespace runner на Node+browser globals; отдельный `--checks-only` прошёл exit0, не запускал снова уже зелёные122. Production/test expectations не ослаблялись. Candidate/source после browser GREEN не менялся.
**Disposition: DRAFT-SOURCE/ISOLATED-TEST GO, НЕ applied/deployed/live GO.** Перед будущим actual apply parent обязан завершить OLD compensation/unlock и явно release source guards, затем повторно сверить exact original SHA и review single-file diff; при drift не накатывать вслепую. Никаких tracker/status/spec changes или автоматического apply. TEMP package заморожен; broader TASK10/22/23/SR/deployment gates этим не закрываются.

## Новый bounded contrast/performance срез — originals HOLD, 2026-11-11
**Два выбранных измеримых подгейта:** G1 — текущий контраст отображённых текстов/placeholder на create/report и в их info-dialog; G2 — текущая keyboard focus-response и воспроизводимый render/module-footprint baseline. Не создаются performance score/новый норматив latency; original22/23 before/after performance целиком не закрывается отсутствующей базой. Production/CSS/old tests/F1 candidate не менялись; новые evidence только в `test-results/sbom-focus/measurements/`, здесь append-only37.
**Метод:** существующие built-in `/demo/scans/new` и `/demo/scans/partial-demo`; current original source через изолированный Vite (`configFile=false/envDir=false/envPrefix=[]/proxy={}`), OS-ephemeral listener, API/external/nonGET запреты, dev WebSockets отдельно блокированы. Нет auth/private data/new scans/provider/live8080/8081/Docker/build/Git/Flownix. Chromium147.0.7727.15, macOS arm64 Apple M4, reduced-motion; CPU/network unthrottled, одна машина/проход, не mobile hardware или полевая статистика. Source transforms прогреты untimed same-route preparation; browser HTTP cache disabled. Renderer readiness — наблюдаемая navigation→ready-selector/нет loader→fonts.ready+2rAF отметка, включает automation wait/IPC, **не чистая React commit duration**.

### G1: контраст текущих проверенных состояний — scoped PASS
Измерены **1064 rendered text/control-text samples** (с повторами viewport/zoom, не1064 уникальных элементов); **0 FAIL/0 unverified**, ещё12 inactive samples отдельно exempt. Учитываются actual computed color, прозрачность foreground/background, ближайшая opaque подложка и WCAG sRGB luminance: normal≥4.5:1, large≥3:1. Видимый gradient/filter/compositing без доказуемой flat подложки был бы UNVERIFIED; в выбранных samples таких неизвестных нет. Закрытые/native-popup options и sr-only не выдаются за визуальный текст; новые ошибки вводом не генерировались.
- Минимум normal — **7.5001:1**, placeholder `#image-reference` (`rgb168,163,186` на `rgb20,19,36`); large минимум **15.2153:1**. Page minimum create7.5001/report8.7485; оба info-dialog minimum11.6067.
- Состояния: demo create с раскрытым manual input, сохранённые partial findings/coverage отчёта, именованный category select, info-dialog. Это позволяет принять **именно text-contrast этого среза** original10/22/23, не всех маршрутов/hover/error/auth/paid/native состояний.
- Keyboard focus-visible наблюдался на manual input/category select. Create outline2px, outer contrast13.8727:1. Report native ring1px (1.5px при zoom2), inner17.8306/outer1.0256:1: это раздельные computed edge measurements, **не полный PASS non-text/focus contrast** и не доказанный code fault по одному внешнему edge. Все borders/UA-popup/focus-area этим не квалифицированы.

### G2: реальные focus/ready измерения; before/after и production bundle остаются открыты
Во всех12 cells skip-link достигнут Tab, Enter фокусирует актуальный видимый h1; затем измерены5 Enter samples/cell (для повторов trigger pre-focus программный). **60 browser-event samples:** keydown→focusin min0.10/median0.20/max2.00ms; keydown→2rAF min16.90/median29.40/max31.60ms. Это handler/paint-opportunity latency, не время достижения контрола клавиатурой, INP percentile или SR speech. Modal Escape возвращает focus на trigger12/12. Таким образом scoped keyboard target/restore подтверждён измерением; AC частых live updates этим повторно не заявлен.

| Route | Physical width | Zoom | CSS width | Page X-overflow px | Observed ready ms | FCP ms |
|---|---:|---:|---:|---:|---:|---:|
|create|320|100%|320|0|496.4|156|
|report|320|100%|320|0|457.1|116|
|create|375|100%|375|0|446.6|88|
|report|375|100%|375|0|447.3|108|
|create|1280|100%|1280|0|440.7|116|
|report|1280|100%|1280|0|441.9|116|
|create|320|200%|160|160|493.7|136|
|report|320|200%|160|160|471.7|96|
|create|375|200%|187|133|472.3|100|
|report|375|200%|187|133|466.6|92|
|create|1280|200%|640|0|459.0|120|
|report|1280|200%|640|0|464.6|92|

100% readiness: create median446.6ms [440.7–496.4], report447.3ms [441.9–457.1], n3/route — разные widths, не repeated statistical benchmark. Zoom2 ready включает дополнительную browser zoom setup/settlement; его FCP получен до применения zoom после reload, **не FCP при200%**. Raw содержит отдельную route-ready-before-zoom отметку. Нет заявления об ускорении или production/user-device latency.
**Module footprint до любого редактора:** create73 script resources/4,608,421 decoded bytes, report105/6,360,861; encoded равен decoded на этом uncompressed Vite server. `ChatMarkdownComposer/BlockNote/ProseMirror` resource paths0 в выбранных demo routes; demo report не монтирует authenticated closed chat, поэтому это не проверка его preload/lazy boundary. Это **development module traffic**, не размер production bundle. `dist` существует, но source↔artifact binding не установлен; под guard не читались private build receipts, не запускался новый build. Comparable before-build/render база не найдена в прочитанном evidence: original22/23 before/after bundle/performance остаётся **UNVERIFIED**, текущие numbers — честный baseline для будущего сравнения.

### Real zoom/reflow и границы evidence
Browser extension `tabs.setZoom/getZoom=2` подтверждён независимыми CSS viewport160/187/640, DPR2, root CSS zoom1, pinch scale1. Первый bounded command (18.38s) собрал6 нормальных cells, но его6 zoom cells после reload сохранили DPR1: они **UNVERIFIED**, даже при API factor2; original result сохранён. Исправлен только TEMP runner: browser API1→2 после reload + проверка geometry. Второй bounded command (10.28s) повторил **только6 zoom cells**, не нормальные; corrected result содержит действительный200%.
- Нормальные320/375/1280 CSS px и640 CSS px при200%: page overflow0. При физических320/375 и200% фактическая ширина ниже320 CSS px; overflow160/133 соответствует `src/app/styles/index.css:19–20` (`body min-width:320px`). Это **не reflow PASS на этих двух сверхузких CSS viewports** и не дефект обычного320 CSS px режима. Оба dialog bounds остаются внутри viewport; при160 CSS px их внутренний horizontal overflow3px, при187/640 —0. Source не исправлялся.
- 12 measured cells, не12 независимых whole-site journeys. PageErrors/denied application/API escape0, app auth requests0;72 own Vite socket probes закрыты отдельно. Все130 protected hashes совпали. Нет audible SR/native phone/popup/400%/full-state/publication claim.
- Новых raster comparisons/screenshots не делалось: прежние8 nonidentical full-page pairs и blank zoom PNG **не переименованы в PASS**. Этот controlled DOM/color срез не закрывает полный pixel/zoom visual gate.
**Raw evidence:** `result-initial.json` SHA `1342dd94e99c899df22a72180ff5ac3ea2c97e36885570d12dd0593466ec44d5`; `result-zoom.json` SHA `3d10c06c8b07ac717783cf2dc4d52850c7a0aaecb147a0ab999d494ca50339a9`; `summary.json` с12 выбранными cells, цветовыми tuples,60 focus samples и точным ограничением before/after. G1 bounded PASS и G2 measured keyboard/current-baseline — не whole TASK10/22/23 done. F1 patch всё ещё TEMP-only до parent release; originals HOLD сохраняется.
