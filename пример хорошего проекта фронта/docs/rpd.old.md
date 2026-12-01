# PRD.md — Refactoring Existing SPA (React 19 + TS strict) для проекта “autobrief”

## 1. Overview

### Background

Проект — SPA на **React 19 + TypeScript strict** (Vite), роутинг — `react-router-dom`, работа с сервером — `@tanstack/react-query` + клиент на базе `openapi-fetch` / `openapi-react-query`, локальные состояния — `zustand`.

Функциональные домены (по структуре и роутам):

* Auth: login/register/password recovery
* Dashboard
* Meetings: list/create/upload/view/share/export
* Projects, Company (users/roles)
* Notifications
* Integrations (credentials/providers)
* AI Chat (REST + WebSocket)
* Help Center

### Problem Statement

Система функционально работает, но накопился техдолг, который создает “проценты”: правки становятся медленнее и рискованнее, растет вероятность регрессий (особенно в auth/api/ws/meetings), а строгая типизация местами подрывается `any/as any/@ts-nocheck`. Модель “процентов” техдолга хорошо описывает, почему рефакторинг = “выплата”, уменьшающая будущие затраты на изменения. ([martinfowler.com][1])

Ключевая специфика этого рефакторинга: **поведение приложения и пользовательская ценность должны остаться прежними**, и отдельно — **верстка (layout/markup/визуал) заморожена**.

### Hard Constraints (не обсуждается в итерации 1–2)

1. **НЕ МЕНЯТЬ ВЕРСТКУ**: визуально/DOM-структурно UI должен остаться прежним (никаких “чуть поправил отступы/классы/структуру”).
2. **Поведенческая совместимость**: все критичные сценарии должны работать как раньше (если не согласовано иначе).
3. **Минимизировать дифф**: изменения только необходимые; не смешивать “переносы/переезды” и “логические правки” в одном MR.
4. **Новые зависимости запрещены** без отдельного явного разрешения.

### Goals

1. **Стабилизация и снижение багов** за счет устранения архитектурных “миноопасных” узлов (циклы зависимостей, размазанный 401/логика сессии, ws-конфиги).
2. **Восстановление доверия к TypeScript strict**: уменьшение `any/as any`, устранение `@ts-nocheck` в ручном коде, явные контракты.
3. **Оптимизация** (внутренняя): уменьшение лишних перерендеров/тяжелых вычислений/дублирующих запросов, упрощение больших модулей — **без изменения верстки**.
4. **Инкрементальный рефакторинг**: небольшие поставки, без “big rewrite”. Это соответствует подходу постепенной модернизации/замены частей системы (Strangler Fig). ([martinfowler.com][2])

### Non-Goals

* ❌ Любые изменения верстки/UI/UX (даже “незаметные”).
* ❌ Переписывание приложения “с нуля”.
* ❌ Массовый линт/формат/причесывание проекта ради стиля.
* ❌ Добавление новых зависимостей без согласования.
* ❌ Изменение контрактов публичных API (props/DTO/hooks return shape) без адаптеров/миграции.

### Success Metrics (важное “до/после”)

#### 1) Баги (приоритет №1)

* **Defect rate / regressions**: количество регрессионных багов на релиз/спринт (фиксировать в issue tracker).
* **Runtime errors**: число ошибок в проде (Sentry/логирование — если есть). Если инструмента нет — вводим минимальный “error counter” через имеющуюся систему логов.
* Цель итерации 1–2: **заметно меньше регрессий** именно вокруг auth/api/ws/meetings.

#### 2) Типизация (приоритет №2)

TypeScript строгий режим полезен тем, что ловит места, где компилятор вынужден “скатиться” в `any` (например через `noImplicitAny`). ([typescriptlang.org][3])
Целевые показатели на конец Фазы 2:

* `@ts-nocheck` в ручном коде: **0**
* `as any` ↓ **на 60–80%** (оставить только там, где реально нет контракта и это изолировано адаптером)
* `any` ↓ **минимум на 50%** (фокус: auth/api/ws/meetings/projects/company)

#### 3) Оптимизация (приоритет №3)

* **Bundle size** (из `vite build`): снижение общего размера критичных чанков или удержание при росте фич.
* **Render cost** (ручная диагностика через React DevTools/Performance): меньше лишних перерендеров на “горячих” экранах.
* **Дубли запросов** (react-query): уменьшить повторные/лишние вызовы при навигации/изменениях фильтров.

---

## 2. Current System Snapshot

### User flows (кратко)

* Auth: login → переход в app; при 401/невалидной сессии → logout → `/auth/login`
* Meetings: list → create → participants suggestions/autofill → upload (presigned) → view/share/export
* AI Chat: threads/messages REST + realtime WS

### Architecture (high-level)

Фактические слои:

* `app/` — провайдеры (router/theme/layout)
* `pages/` — страницы
* `features/` — доменные фичи
* `shared/` — utils/api/ui/config/hooks

**Ключевая проблема слоёв:** `shared/api` тянет `features/auth`, а `features/auth` тянет `shared/api` → высокий coupling и потенциальный цикл.

### Data & Integrations map

* HTTP API base: env (`VITE_API_BASE_URL`) + нормализации `/api`
* WS base: env (`VITE_WS_BASE_URL`) + локальные fallback’и (в отдельных местах)
* OpenAPI schema: `src/shared/api/schema/main.yaml` + generated types
* Upload: presigned flow
* Integrations: credentials endpoints

### Tech debt inventory (с примерами “как менять”)

| Проблема                                           | Impact          | Пример (как сейчас)                                                         | Как должно стать (вектор рефакторинга)                                                           |
| -------------------------------------------------- | --------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Нарушение DIP: shared/api зависит от features/auth | высокий         | `shared/api/instance.ts` импортирует `useAuthStore`, делает редирект на 401 | `shared/api` не знает про features: получает токен и события (401) через **инъекцию/порт**       |
| Auth store зависит от shared/api (queryClient)     | высокий         | `features/auth/store` чистит `queryClient` напрямую                         | очистка кеша — в **слое сессии/app shell**, store не должен знать про react-query                |
| 401/редиректы размазаны                            | высокий         | редиректы из API-клиента и loader/guards                                    | единый контракт: “unauthorized → session invalidated → app routing handles redirect”             |
| Много `as any` на endpoints                        | средний/высокий | auth reset password path кастится в `as any`, integrations и ai-chat тоже   | или обновление OpenAPI, или feature-level адаптеры: **`as any` только в одном месте**, UI чистый |
| `@ts-nocheck` в ручном файле                       | средний         | `company-member.service.ts`                                                 | убрать, заменить на корректные типы/guards                                                       |
| Дубли утилит                                       | низкий/средний  | `compose-refs.ts` vs `composeRefs/composeRefs.ts`                           | оставить **одну** реализацию в `shared/utils`, все импорты унифицировать                         |
| WS hardcoded fallback домены                       | высокий         | ws-сервисы/recorder содержат fallback на конкретный домен                   | единый builder WS URL, **только env**, без хардкода                                              |
| God-modules (700–1300 строк)                       | средний/высокий | `FileUpload.tsx`, `useWebRTCRecorder.ts`, `Editable.tsx`, `AskAiWidget.tsx` | декомпозиция на хуки/подкомпоненты **без изменения DOM/верстки**                                 |

---

## 3. Refactoring Strategy

### Подход: incremental refactor

Делаем рефакторинг по этапам, закрывая “самые дорогие проценты” первыми (auth/api/ws/типизация/циклы), а затем — крупные модули.

Это соответствует безопасному подходу: **постепенно “обволакивать” и заменять части системы**, не ломая внешние интерфейсы (Strangler Fig). ([martinfowler.com][2])

### Надёжность vs скорость

Для контроля регрессий используем политику вида “не тратим весь error budget на скорость”: если растут ошибки/регрессии — приостанавливаем “фиче-скорость” ради стабилизации. Это общий управленческий принцип из SRE-подходов. ([sre.google][4])

### Options

* **A (минимальный патч)**: точечно убрать несколько `any`, не трогая структуру → быстрый, но долг продолжит нарастать.
* **B (рекомендуемый)**: структурный, но инкрементально: слои/DIP → типы API → WS → декомпозиция.
* **C (big rewrite)**: не рассматриваем.

**Выбор:** Option B.

---

## 4. Requirements (Эпики)

> Везде: **верстка не меняется**. Любая декомпозиция обязана сохранять тот же визуальный результат.

### Epic 1 — Восстановить границы слоёв и снять циклы (DIP/IoC)

**Motivation:** снижает риск регрессий и ускоряет изменения в auth/api.

**Scope:**

* `shared/api/*` не импортирует `features/*`
* `features/auth/*` не импортирует “инфраструктуру” напрямую (query-client и т.п.)
* Вводим контракт “Session / Auth events” на уровне app shell

**Acceptance Criteria:**

* 401 приводит к тем же эффектам (logout + redirect), но редирект инициируется из app-shell/router слоя, а не из HTTP клиента.
* Нет циклических зависимостей на уровне импорта (проверяется обзором зависимостей и сборкой).

**Risks & Mitigations:**

* Риск: поменяется момент редиректа на login.
  Митигация: явный контракт сценариев A1–A3 + ручной чек-лист.

---

### Epic 2 — Ужесточить типизацию API: убрать расползшийся `as any`

**Motivation:** меньше багов при изменениях, безопаснее рефакторинг.

**Scope:**

* Инвентаризация всех мест, где есть `as any` на endpoint’ах/хуках API.
* Стратегия:

  * либо актуализируем OpenAPI schema + regeneration,
  * либо создаём типизированные adapters per-feature (UI их не видит).

**Acceptance Criteria:**

* Для каждого “проблемного” endpoint’а:

  * есть строгие request/response типы,
  * UI/хуки не содержат `as any` на пути запроса,
  * если `as any` нужен — он живет **в одном адаптере**, не размазан по UI.

---

### Epic 3 — Убрать “дыры” TypeScript: `any`, `@ts-nocheck`, unsafe casts

**Scope:**

* Удалить `@ts-nocheck` из ручных файлов.
* В местах типа `Map<string, any>` заменить на явный контракт или `unknown` + narrowing (без изменения runtime поведения).

**Acceptance Criteria:**

* 0 ручных `@ts-nocheck`
* `any/as any` заметно снижаются (см. метрики)
* Публичные интерфейсы хуков/компонентов строго типизированы

---

### Epic 4 — Унификация `shared/utils` и устранение дублей/мёртвых артефактов

**Scope:**

* Убрать дубли `composeRefs` → оставить одну реализацию и единый импорт.
* Удалить/закрыть “пустые”/неиспользуемые артефакты (если реально не используются).

**Acceptance Criteria:**

* Только одна утилита на функцию
* Сборка не ломается, поведение не меняется

---

### Epic 5 — Стандартизировать WebSocket (AI chat + recorder) и убрать hardcoded fallback

**Motivation:** это прямой источник прод-инцидентов.

**Scope:**

* Единый builder WS URL + единая стратегия передачи токена
* Никаких хардкод доменов в runtime

**Acceptance Criteria:**

* 0 hardcoded доменов (только env/config)
* Сценарии connect/reconnect работают как раньше

---

### Epic 6 — Декомпозиция “god modules” без изменения верстки

**Scope (после ядра, но в Фазе 2/3 по необходимости):**

* `FileUpload`, `useWebRTCRecorder`, `Editable`, `AskAiWidget` — дробим на внутренние хуки/подкомпоненты

**Acceptance Criteria:**

* DOM/верстка на ключевых страницах визуально идентична
* Публичные props/returns не меняются

---

### Epic 7 — Quality Gates в CI (минимальные)

**Scope:**

* В CI добавить обязательные проверки сборки (и typecheck если он у вас уже есть в проекте как script), без включения “массового линта”.

**Acceptance Criteria:**

* MR не проходит без успешной сборки
* Ошибки TS/сборки ловятся до мержа

---

### Epic 8 — Оптимизация без изменения UI (приоритетная “оптимизация”)

**Scope:**

* Убрать лишние перерендеры на hot-path (создание/просмотр встречи, AI chat).
* Снизить дубли запросов / неэффективные инвалидации react-query.
* Оптимизировать тяжелые вычисления (memoization там, где оправдано), не вводя “сложных абстракций ради абстракций”.

**Acceptance Criteria:**

* На выбранных экранах меньше “лишних” запросов/рендеров (замеряем вручную и фиксируем baseline)
* Нет изменения верстки

---

## 6. Milestones / Plan (с приоритетом на Фазу 1–2)

### Phase 1 — Stabilize (самая важная)

Deliverables:

* Epic 1 (DIP/циклы)
* Частично Epic 3 (убрать `@ts-nocheck`, самые опасные `any`)
* Epic 4 (shared/utils cleanup)
* Документ “Auth/401 Contract” (одна страница)

### Phase 2 — Refactor Core (самая важная)

Deliverables:

* Epic 2 (API типы/адаптеры)
* Epic 5 (WS контракт)
* Дальше Epic 8 (оптимизация hot-path без UI изменений)

### Phase 3 — Big modules

* Epic 6 (декомпозиция крупных файлов)

### Phase 4 — Cleanup

* хвосты и стандартизация документации

---

## 7. Testing & Quality Gate

Без обещаний “покрыть тестами всё”, но:

* Минимальные CI-гейты: build/typecheck (если доступно) + текущие тесты
* Обязательный **ручной regression checklist** (особенно auth/api/ws/meetings)
* Визуальная проверка ключевых страниц (“верстка freeze”): ручной прогон по чек-листу, желательно со сравнением скриншотов (без внедрения новых тулов)

---

## 8. Costs & Dependencies

* Зависимость от backend/OpenAPI (для эпика 2): или поддерживаем schema, или фиксируем адаптеры на фронте.
* Новых зависимостей не планируем.

---

## 9. Future Improvements (после итераций 1–2)

* Расширение тестов (отдельный эпик)
* Полноценный lint rollout (отдельный эпик)
* Security hardening токенов (если потребуется)

---

## Зафиксированные решения от тебя (встроено)

* **Верстку не трогаем** — внесено как Hard Constraint + Non-Goal №1
* Самые важные фазы — **Phase 1 и Phase 2** — вынесено в план
* Метрики — **баги / типизация / оптимизация** — сделаны приоритетными
* Миграций данных — нет

---

## Один следующий шаг (1 вопрос)

С какого “ядра” стартуем Phase 1 в практической работе с ИИ (Phase A/B/C по твоему процессу):
**A)** разрубить связку `shared/api ↔ authStore` и унифицировать 401/session,
или **B)** сначала WS (ai-chat + recorder),
или **C)** сначала типизация endpoints (убираем `as any`)?

Выбери **A/B/C** — и я сразу перейду в твою **Фазу A (диагностика + предложения + сценарии “до”)** для выбранного участка, не трогая верстку.

[1]: https://martinfowler.com/bliki/TechnicalDebt.html?utm_source=chatgpt.com "Technical Debt - Martin Fowler"
[2]: https://martinfowler.com/bliki/StranglerFigApplication.html?utm_source=chatgpt.com "Strangler Fig - Martin Fowler"
[3]: https://www.typescriptlang.org/tsconfig/noImplicitAny.html?utm_source=chatgpt.com "TypeScript: TSConfig Option: noImplicitAny"
[4]: https://sre.google/workbook/error-budget-policy/?utm_source=chatgpt.com "Google SRE - Error Budget Policy for Service Reliability"
