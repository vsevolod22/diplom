# Website B P2 follow-up — HTTP200 failureDetail and optional RESOURCE_LIMIT resource

2026-11-02. Test-only verification after d6/cc1 source changes appeared and were inspected. No production edits or backend test changes.

## Correction to prior evidence

Reviewer identified two concrete P2 defects outside the prior58-case scope: frontend incorrectly required resource for RESOURCE_LIMIT; strict HTTP200 status/report decoders rejected or lost persisted failureDetail. Previous focused PASS does not qualify these paths. This follow-up supersedes the old required-resource assertion, not historical results. Backend server/api/src/oci/image-failure.ts inspected read-only: resource is optional only for RESOURCE_LIMIT.

## Final results

- Focused Vitest **69PASS / 3SKIPPED**,3files,serial1worker,no-file-parallelism,3.12s.
  - websiteBFailureDetailReports.test.ts:43/43PASS.
  - websiteBCreateFailures.test.tsx:4/4PASS (unchanged regression cases).
  - websiteBFailureRoutes.test.tsx:22selectedPASS;3unrelatedroutecases skipped.
- ESLint both changed/new test files:PASS.
- TypeScript program rooted only at new websiteBFailureDetailReports.test.ts with project compiler options, noEmit/incremental=false: **0diagnostics**. This is not root typecheck.
- Initial scoped TS attempt found two own fixture indexing/type errors; fixed with Record<string,unknown>, noany/no contract widening. Final rerunPASS.
- No browser/native/fullsuite/build/deploy/provider/scanner/network operations.

Command:
`pnpm exec vitest run tests-vite/ui/scans/websiteBFailureDetailReports.test.ts tests-vite/ui/scans/websiteBFailureRoutes.test.tsx tests-vite/ui/scans/websiteBCreateFailures.test.tsx -t 'HTTP200|malformed HTTP200|B1/B4|B1/B4 strict eligibility' --maxWorkers=1 --no-file-parallelism`

## New coverage

- parseCurrentStatus AND parseScanStatus retain valid failed perCheck detail for secret/SBOM/vuln; repeated JSON-wire decode preserves exact detail.
- Partial status with failed SBOM preserves successful Secrets/CVE neighbors.
- Secrets failed coverage, failed SBOM/vuln root detail accepted and preserved through legacy AND report-v1 adapters; repeated decode unchanged.
- RESOURCE_LIMIT without resource (inspection), with known expanded_bytes resource (archive), and INTEGRITY_FAILED (download) exercised across acceptance matrix.
- checked+detail rejected across status/report paths; the identical fixture without detail accepted, so rejection is not due to an unrelated bad fixture.
- Null detail, READY reason, null resource, resource on non-resource reason and raw-message extra field fail closed in status and all six report paths.
- Actual createAuthorizedScanTransport with synthetic HTTP200 fetch: two fresh transport instances each GETstatus+legacy/report-v1 Secrets/SBOM/CVE; **14GET,0POST**, detail survives reload-like reconstruction. No backend imports/services.
- RESOURCE_LIMIT absent-resource parser now allowed and gets generic truthful Russian description/next step; present-resource uses specific copy. Other reason+resource/null/unknown/extra/prototype/accessor restrictions retained. Accessor getter not called.
- Existing create negative detail/READY+detail rejection/malformed denial/fresh-preflight denial stillPASS; HTTP429 cooldown and auth denials unchanged.

## Source fingerprint at final verification

Read-only SHA256:
- src/shared/api/scans/imageFailure.ts:4c391f83c7252d149aa308e3ee43115198e3a9602c2feee3320253751a4c66ca
- src/shared/api/scans/scanTransport.ts:65c7ebf62d8ea488787d8ae7d4ac5a70444c707ef1b1eac01921d0f3089d6e11

No remaining failures reproduced in this matrix. This proves parser/transport compatibility only, not deployed rendering or complete website readiness. No task closure.

## Writes

- New tests-vite/ui/scans/websiteBFailureDetailReports.test.ts.
- Updated tests-vite/ui/scans/websiteBFailureRoutes.test.tsx (resource absent allowed/generic; invalid null retained).
- This new evidence file.
- Before edit, prior test copied to tests-e2e/test-results/website-b-baseline-20261102-sol/websiteBFailureRoutes-before-p2.test.tsx. Earlier baseline/evidence/patches preserved.

All production files untouched by Sol; no commits. Test lane frozen after this follow-up.
