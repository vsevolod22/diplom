# Public 8081 восстановлен — 27.10.2026

## Текущий итог

- http://127.0.0.1:8081/ отвечает HTTP200; API healthy, anonymous auth/context/readiness — HTTP401.
- Защищённый8080 отвечает HTTP200; его lifecycle не изменялся.
- Реальное восстановление CVE-инцидента завершено, затем выполнен новый 90s rollout READY.
- Scanner проверен настоящим браузерным запуском. Успешная LLM generation НЕ подтверждена: единственный новый summary получил provider429.
- TASK42 остаётся blocked из-за внешнего completion refusal и неполной AI qualification, не из-за остановленного сайта.

Эта запись supersedes текущие HOLD/NOT_DEPLOYED утверждения в предыдущих handoff-документах, не переписывая исторические результаты.

## Восстановление и сохранность

Исходный audit `refresh-ae36659bf3268f7e6cb93d8d070ac77d`, paired deploy с тем же suffix. Финальный reviewed execution selector:

```text
0ebc9e0081f70ba40adc8e49b80fbf910901864aa3249bbe73230fc360162154
449 files / 21 modules / 170 AST edges
```

Actual outcome `recovered-archived`, capturesVerified `[before-api, after-api]`: четыре хранилища сравнены с исходным fenced baseline, web запущен последним. Whole pair, original operation lock и terminal lock сохранены в `.local-public-images/cve-backups-archive/refresh-ae36659bf3268f7e6cb93d8d070ac77d`. После подтверждённой сохранности retired только соответствующие служебные helpers. Старые tokens consumed, не replay.

Исправлены реальные source defects: сравнение порядка mounts и ошибочное включение retained helper с service=api в census нового API. После фактического API recreation использован отдельный reviewed after-API resume, а не повтор API up. CURRENT bootstrap привязан к durable credential identity/private equality и original store baseline; историческое равенство утраченных process-local epochs не выдумывается.

Одна более поздняя capture-boundary failure осталась с UNKNOWN historical cause. Новая стратегия допускает максимум4 read-only full same-phase checks на capture только по authenticated raw-container-record mismatch. Полные control/JWT/model/epoch/network/storage/source проверки обязательны; shape/census/dispatch/deadline/budget/network/volume failures не дают fallback. P2 malformed-record diagnostic исправлен и независимо воспроизведён как отказ с0fallback.

Незавершённые служебные попытки сохранены отдельно в `exact-recovery-compensations/`: все host partial bytes и journals сохранены, исходные evidence/intent и успешный before-capture не подменялись. Volatile tmpfs после остановки/keeper expiry явно unavailable. Это не новые CVE releases и не новая база пользовательских данных.

## Тайм-ауты и развёртывание

Actual config migration30→90 успешна, original config backup сохранён. Затем normal reviewed `public-llm-stand.mjs up --ack-public-maintenance --build` завершился READY с accounts/reports/JWT/history/quota preserved.

Независимый read-only postflight22:10–22:13UTC подтвердил:

- 7services / 6networks / 3volumes, immutable image pins, API healthy;
- binding/settings/runtime v2 `public-8081-90s-v1`, API90000ms;
- gateway actual `--public-90s` →95s; nginx100s corroborated matching source/build receipt, не отдельным nginx-T;
- served UI содержит generation deadlines105s; whole operation120s в reviewed source;
- worker4GiB/CPU1/PIDs128; API sole read-only consumer key volume;
- deployment build-source manifest совпадает с current source; active operation/recovery guards отсутствуют;
- receipt fingerprints original→before→after и последующего deploy совпали; JWT file identity сохранена. Это не утверждение о quiescence после нового скана.

Применены ровно прежние timing proposals после fresh full-base/source/body/policy checks:

| Документ | Delta | Версия |
| --- | --- | --- |
| DOC8 | `0bf837d8-7f2b-4c4b-abb6-ad5832cc1f10` |6→7|
| DOC15 | `c75ee239-0a00-475b-9fd5-fd2e254bb8a6` |5→6|
| DOC16 | `8dbc48ae-0d0b-468d-9035-962e388b259f` |5→6|

Все три полных текущих документа validate_spec valid:true. Specs фиксируют deployment contract, не AI acceptance.

## Единственная реальная summary-проверка

[Native receipt](public-automation-2b952480-d04f-49e4-bf26-c57ff77c57b3.json), run `5594da2a-14d6-469a-a744-ed81bef7b8da`,22:07:12.197–22:08:06.837UTC.

- Новый account, preferences-original explicit save PASS.
- Один native Node scan `ef9d0d84-764f-4a15-82fb-b3476ae4e17f` completed, secret/SBOM/CVE/config checked.
- Report161CVE/4pages, approximate progress PASS.
- Passive summary404 correct; automatic summary POST admitted once, без кнопки.
- Summary FAIL: HTTP429, `LLM_PROVIDER_RATE_LIMITED`, providerFailure `{kind:rate_limited,status:429}`, diagnostic headers/http_error. Retry hint отсутствует, точный quota/busy root UNKNOWN.
- Consumption UNKNOWN, не zero/refund. ChatPosts0/translationPosts0, автоматических повторов и paid/model/provider fallback не было.
- Guard0/pageErrors0; browser closed, native scan не оставлен активным.
- Успешные summary reload, chat/history, ru translation и semantic fidelity НЕ приняты; summary-only runner не проверяет их. Нельзя выдавать scoped postflight preservation за PASS blocked browser preservation case.

Фиксированная пара OpenRouter `xingchen-agi/xing4.0-29b-a4b:free` →Phala не менялась. Следующая completion attempt или смена модели/провайдера требует отдельного решения владельца, не скрытого retry.

## Source validation и storage

Текущий topology suite500/500PASS; targeted coordinator/full-resume/fallback regressions и независимые reviews прошли. Бóльший старый coordinator selection имел timeout — whole historical suite PASS не заявляется. Fresh root typecheck, root lint и Git diff-check PASS. Первая попытка compiler check при искусственном heap384MiB завершилась Node heap OOM; повтор при ограничении2GiB прошёл, как и lint. Это ограничение проверочного процесса, не падение сайта. Полные старые API/UI suite numbers остаются историческими, заново не выполнялись после operational recovery.

По разрешению владельца удалены28.53GB неиспользуемых legacy/LOCAL/public CVE releases и downloads, включая запасную копию;5mountedreleases сохранены. Source ограничивает новые allocations тремя releases и forbids silent macOS full-copy fallback. Это bounded admission, НЕ автоматический GC. Не создавать дополнительные CVE copies ради диагностики; сохранять пользовательские SQLite/backups/keys и необходимые recovery evidence. Docker rebuild естественно добавил application layers/build cache; это не новые CVE datasets.

Новых commits, push, branches, paid calls, quota reset или принудительного прунинга не было. Runtime оставлен работающим.
