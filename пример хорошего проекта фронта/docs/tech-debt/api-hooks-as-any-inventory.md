# API hooks `as any` inventory

- Measured at: **2026-03-28 14:00:00 UTC**
- Область: `src/features/**/model/api/**/*.ts`
- Goal: держать нулевой active inventory по endpoint-/adapter-cast паттернам `as any` внутри feature API слоя.

## Команды воспроизведения (test_step #1)

```bash
# endpoint-related casts (endpoint path cast + rq client cast)
rg -n --no-heading -g 'src/features/**/model/api/**/*.ts' \
  -e \"'/api/v1/[^']*' as any\" \
  -e \"\\(rqClient as any\\)\" \
  -e \"\\(publicRqClient as any\\)\" \
  src/features

# adapter/error casts in API hooks
rg -n --no-heading -g 'src/features/**/model/api/**/*.ts' \
  -e \"\\(error as any\\)\" \
  -e \"\\(mutation\\.error as any\\)\" \
  -e \"\\(query\\.error as any\\)\" \
  -e \"\\(query as any\\)\" \
  -e \"status as any\" \
  -e \"as unknown as any\\[\\]\" \
  src/features
```

## Strategy Legend

- `schema`: обновить OpenAPI schema, перегенерировать Kubb-артефакты и убрать endpoint/client casts.
- `adapter`: оставить endpoint-контракт, но убрать `as any` через typed adapter (`unknown` + guards/DTO/parser helper).

## Inventory

Активных совпадений по текущим search-паттернам нет.

- `rg` по endpoint/client-cast паттернам вернул `0` строк.
- `rg` по adapter/error/query-state cast паттернам вернул `0` строк.
- Остаточный active inventory для `src/features/**/model/api/**/*.ts` на текущем snapshot: **empty**.

## Domain Coverage Check (test_step #2)

- Активных inventory items не осталось, поэтому доменный coverage gate считается закрытым.
- Result: **PASS**.

## Resolution Note

- Последние residual auth/company casts были сняты в ходе мартовских cleanup-проходов вокруг generated query options, typed parser-helpers и company thin-wrapper refactor.
- Новый manual inventory должен появляться здесь только если один из reproducer-команд снова вернет ненулевой результат.

## Best Practices Notes (Context7)

- TypeScript (`/microsoft/typescript/v5.9.3`): для постепенного снятия `any` использовать `unknown` + явные type guards.
- TanStack Query (`/tanstack/query/v5.71.10`): `error` обрабатывать как неизвестный тип и сужать через guard вместо прямого `as any`.
