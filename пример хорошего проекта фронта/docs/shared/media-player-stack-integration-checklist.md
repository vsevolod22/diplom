# Волна C/MediaPlayer Stack интеграционный чек-лист

- Дата: 2026-03-02
- Область: `src/shared/ui/MediaPlayer/**` + key integration entrypoints in `src/pages/dashboard/meeting/view/**`.
- Ограничения: без изменений UX/DOM/layout; только S3-стабилизация интеграции и документация контрактов после `TASK-171` + `TASK-172`.

## Интеграционные сценарии (MediaPlayer Stack)

### MPSTACK-I1 — Meeting view route keeps stable MediaPlayer integration chain
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть `MeetingPage` and verify `MeetingContentSection` remains the recording surface entrypoint.
  2. Открыть `MeetingContentSection` and verify recording rendering is delegated to `MeetingVideoPlayer`.
  3. Проверить meeting recording placeholder fallback still flows through the same chain.
- Ожидается:
  - meeting view keeps one stable route-level integration path for recording playback;
  - `MeetingVideoPlayer` remains the only page-level consumer for shared media-player stack;
  - no parallel feature-level media player implementation appears in page/view layer.

### MPSTACK-I2 — MeetingVideoPlayer keeps shared MediaPlayer compound API for audio/video branches
- Маршрут: `/meetings/:id`
- Шаги:
  1. Открыть `MeetingVideoPlayer` and verify import contract from `@/shared/ui/MediaPlayer/MediaPlayer`.
  2. Проверить audio branch remains inside `MediaPlayerAudio` + shared controls primitives.
  3. Проверить video branch remains inside `MediaPlayerVideo` + shared overlay/seek/settings/fullscreen primitives.
- Ожидается:
  - both audio and video playback stay inside one shared `MediaPlayer` API;
  - meeting-level component does not reimplement seek/volume/settings/fullscreen internals;
  - player metadata and fullscreen callback wiring remain delegated to shared player runtime.

### MPSTACK-I3 — MediaPlayer root keeps S2 decomposition modules wired in runtime path
- Маршрут: shared runtime (`src/shared/ui/MediaPlayer/**`)
- Шаги:
  1. Открыть `MediaPlayer.tsx` and verify keyboard shortcuts are delegated to `model/modules/media-player-keyboard`.
  2. Проверить media/document listeners are delegated to `model/modules/media-player-events`.
  3. Проверить `model/modules/index.ts` keeps explicit exports for keyboard and event helpers.
- Ожидается:
  - S2 decomposition remains active in root runtime (keyboard + event modules);
  - root component avoids reinlining shortcut switch and listener wiring logic;
  - module-level helpers stay reusable and explicit for future consumers.

### MPSTACK-I4 — Playback and settings modules keep S1 boundary facade as dependency gateway
- Маршрут: shared runtime (`src/shared/ui/MediaPlayer/modules/**`)
- Шаги:
  1. Проверить `playback-controls`, `settings`, `seek`, `overlays`, `portal-tooltip`, and `media-elements` import shared dependencies via `model/media-player-shared-boundary`.
  2. Проверить `MediaPlayer` root still imports `resolveMediaPlayerClassName` and `useMediaPlayerComposedRefs` from boundary.
  3. Проверить UI primitives (`Button`, `DropdownMenu`, `Tooltip`, `Badge`) are consumed through boundary aliases.
- Ожидается:
  - S1 boundary facade remains the canonical shared dependency entrypoint for media-player stack;
  - module/runtime files consume shared UI primitives through boundary aliases, not direct deep imports;
  - integration after S2 keeps the same layering constraints.

### MPSTACK-I5 — Deep shared imports stay isolated to local boundary contract
- Маршрут: shared runtime (`src/shared/ui/MediaPlayer/**`)
- Шаги:
  1. Проверить only `model/media-player-shared-boundary.ts` directly imports `@/shared/utils`, `Badge`, `Button`, `DropdownMenu`, `Tooltip` internals.
  2. Проверить non-boundary MediaPlayer files do not directly import these deep shared internals.
  3. Проверить runtime modules keep `model/media-player-shared-boundary.ts` as the canonical facade for shared primitives.
- Ожидается:
  - boundary remains the only deep-import point for shared internals;
  - boundary keeps explicit re-export contract for runtime modules;
  - no rollback of `TASK-171` layering rules after `TASK-172` decomposition.

### MPSTACK-I6 — Public MediaPlayer contract stays stable for meeting consumers
- Маршрут: `/meetings/:id` + shared runtime exports
- Шаги:
  1. Проверить `MediaPlayer.tsx` still exports `MediaPlayer/Root`, `useMediaPlayer`, and `useMediaPlayerStore`.
  2. Проверить `MeetingVideoPlayer` still consumes named shared player primitives (`MediaPlayerSeek`, `MediaPlayerVolume`, `MediaPlayerSettings`, etc.).
  3. Проверить integration keeps `buildChaptersTrack` + captions/timings flow through shared player primitives.
- Ожидается:
  - consumer-facing MediaPlayer public API remains stable after S1+S2 refactors;
  - meeting view keeps the same shared controls composition model;
  - chapter/caption wiring remains inside shared player contracts without page-level forks.

## Локальные контракты и инварианты (`src/shared/ui/MediaPlayer/**`)

- `MPSTACK-C1`: meeting page recording path is fixed as `MeetingPage -> MeetingContentSection -> MeetingVideoPlayer`.
- `MPSTACK-C2`: `MeetingVideoPlayer` composes audio and video playback exclusively through shared MediaPlayer primitives.
- `MPSTACK-C3`: `MediaPlayer.tsx` keeps runtime delegation to `media-player-keyboard` and `media-player-events` modules.
- `MPSTACK-C4`: media-player module files consume shared UI primitives via `model/media-player-shared-boundary` aliases.
- `MPSTACK-C5`: deep shared imports (`@/shared/utils`, `Badge`, `Button`, `DropdownMenu`, `Tooltip`) remain isolated to `model/media-player-shared-boundary.ts`.
- `MPSTACK-C6`: consumer-facing MediaPlayer exports (`MediaPlayer`, `Root`, `useMediaPlayer`, `useMediaPlayerStore`) remain stable.

## Дельта сценариев (до/после S1+S2)

| Сценарий | До (`TASK-171/172` baseline) | После (`TASK-173`) |
|---|---|---|
| Integration visibility | Boundary (S1) and decomposition (S2) checks existed separately | S3 consolidates meeting-view integration flows and shared runtime contracts in one artifact |
| Regression control | MediaPlayer checks focused on local boundaries/modules | S3 links route-level consumer (`MeetingVideoPlayer`) with S1/S2 runtime invariants |
| Boundary sustainability | Boundary layering was introduced and decomposed | S3 revalidates that layering remains intact under real integration entrypoints |

## Доказательная база (автотесты)

- `tests/shared/ui/task-171-media-player-stack-boundary.test.ts`
- `tests/shared/ui/task-172-media-player-stack-internal-decomposition.test.ts`
- `tests/shared/ui/task-173-media-player-stack-integration-contract.test.ts`
- `tests/docs/shared/task-173-media-player-stack-integration-checklist.test.ts`

## Остаточные риски

- Manual browser E2E is still required for autoplay/fullscreen/PiP policy differences across browsers and devices.
- Keyboard/focus and accessibility behavior in complex pages can differ by OS/input method and should be smoke-tested in staging.
- Real media payload specifics (codec support, chapter/caption tracks, network buffering) can surface runtime edge cases not covered by static contract tests.
