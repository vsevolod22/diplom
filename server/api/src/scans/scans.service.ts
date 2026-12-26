import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';

import { isAbsolute } from 'node:path';

import { LedgerStore } from '../ledger/ledger-store.js';
import {
  AdmissionLimited,
  IdempotencyConflict,
  type ScanLedger,
  type ScanStatusSnapshot,
} from '../ledger/ledger.js';
import { FindingReviewError, validReviewIds } from '../ledger/finding-review.js';
import { OciResolver } from '../oci/oci-resolver.js';
import { parseScanRequest } from './scan-request.js';
import {
  assertDbFreshness,
  preflightVulnDbBundle,
  type VerifiedDbIdentity,
} from '../worker/vuln-db-bundle.js';
import { CURRENT_DB_POLICY } from '../worker/cve-db-policy.mjs';
import {
  PRODUCTION_DB_TRUST_ANCHOR,
  readDbTrustPublicKey,
  type DbTrustAnchor,
} from '../worker/vuln-db-trust.js';
import { chainReady } from './scan-readiness.js';
import type { Identity } from '../security/identity.js';
import type { ImageReference } from './image-reference.js';
import type { ImageSuggestion } from './image-search.js';
import { localReceiptMatches, type LocalExecutionBinding } from '../oci/nginx-local-policy.js';
import type { ReportKind } from './report-query.js';
import { ScanReportReader, archivePolicyMetadata, policyMetadata } from './scan-report-reader.js';
import type { ScanSessionGuard } from './browser-scan-session.js';
import { imageFailureDetail, persistedFailureDetail, type ImageFailureDetail } from '../oci/image-failure.js';

const allowed = new Set(['registry-1.docker.io']);
// Leave time to send a structured response before the browser ingress's 15 s deadline.
const ELIGIBILITY_DEADLINE_MS = 13_000;
const unavailable = (failureDetail?: ImageFailureDetail) =>
  new ServiceUnavailableException({
    errorCode: 'SCANNER_UNAVAILABLE',
    ...(failureDetail ? { failureDetail } : {}),
  });
function dbStillUsable(identity: Readonly<VerifiedDbIdentity> | boolean | undefined): boolean {
  if (!identity || typeof identity !== 'object') {
    return false;
  }

  try {
    assertDbFreshness(identity, Date.now(), CURRENT_DB_POLICY);

    return true;
  } catch {
    return false;
  }
}

type Receipt = { scanId: string; statusUrl: string; eventsUrl: string };
const receipt = (scanId: string): Receipt => ({
  scanId,
  statusUrl: `/api/v1/scans/${scanId}`,
  eventsUrl: `/api/v1/scans/${scanId}/events`,
});

@Injectable()
export class ScansService {
  constructor(
    @Inject(LedgerStore) private readonly ledgerStore: LedgerStore,
    @Inject(OciResolver) private readonly resolver: OciResolver,
  ) {}

  protected readiness(): Promise<boolean> {
    return chainReady();
  }
  protected imageFailureDetailsEnabled(): boolean {
    return false;
  }
  // Legacy compositions retain admission behavior; public composition owns its small gate.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Public composition binds the permit to the authenticated subject.
  protected acquireCreatePermit(_subject: string): () => void {
    return () => undefined;
  }

  // Production is closed to archive candidates. Only a separately composed proof
  // server overrides these hooks; there is deliberately no environment enable flag.
  protected acceptsReference(reference: ImageReference): boolean {
    return reference.registry === 'registry-1.docker.io' && reference.repository === 'library/alpine';
  }
  protected acceptsReferenceInput(_input: unknown, reference: ImageReference): boolean {
    return this.acceptsReference(reference);
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Keep the proof subclass hook signature; production accepts any parsed check set.
  protected acceptsChecks(_reference: ImageReference, _checks: readonly string[]): boolean {
    return true;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Proof subclasses bind the reference; production has no archive binding.
  protected executionBinding(_reference: ImageReference): LocalExecutionBinding | undefined {
    return undefined;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Preserve the reference-aware proof subclass hook signature.
  protected allowedCheckSets(_reference: ImageReference): readonly (readonly string[])[] {
    return Array.from({ length: 15 }, (_, mask) =>
      ['secret', 'sbom', 'vuln', 'config'].filter((_, bit) => (mask + 1) & (1 << bit)),
    );
  }
  protected resolveTarget(reference: ImageReference, signal?: AbortSignal) {
    return this.resolver.resolvePublicAlpine(reference, signal);
  }
  protected acceptsPinned(pinned: {
    registry: string;
    repository: string;
    platform: string;
    digest: string;
  }): boolean {
    return (
      pinned.registry === 'registry-1.docker.io' &&
      pinned.repository === 'library/alpine' &&
      pinned.platform === 'linux/amd64'
    );
  }
  imageSuggestion(suggestion: ImageSuggestion): ImageSuggestion {
    return suggestion;
  }
  protected eligibilityProfile(reference: ImageReference): ImageSuggestion['eligibility'] {
    return this.executionBinding(reference)
      ? 'qualified-exact-profile'
      : this.acceptsReference(reference)
        ? reference.repository === 'library/alpine'
          ? 'alpine-only'
          : 'isolated-exact-profile'
        : 'unsupported';
  }

  protected dbTrustAnchor(): DbTrustAnchor {
    return PRODUCTION_DB_TRUST_ANCHOR;
  }

  // Join only a currently running verification of the same operator release.
  // User permissions, image resolution, freshness at enqueue and worker checks
  // stay independent. No successful or failed result survives settlement.
  private readonly pendingDbChecks = new Map<string, Promise<Readonly<VerifiedDbIdentity> | boolean>>();

  private checkCurrentDb() {
    const release = JSON.stringify([
      process.env.SCAN_VULN_RELEASE_DIR,
      process.env.SCAN_VULN_MANIFEST_DIGEST,
      process.env.SCAN_VULN_ARTIFACT_SHA256,
      this.dbTrustAnchor(),
    ]);
    const pending = this.pendingDbChecks.get(release);

    if (pending) {
      return pending;
    }

    const check = this.vulnDbReady().finally(() => {
      this.pendingDbChecks.delete(release);
    });
    this.pendingDbChecks.set(release, check);

    return check;
  }

  // Historical subclasses may still return boolean; true is NOT authenticated v2 authority.
  protected async vulnDbReady(): Promise<Readonly<VerifiedDbIdentity> | boolean> {
    const directory = process.env.SCAN_VULN_RELEASE_DIR;
    const manifest = process.env.SCAN_VULN_MANIFEST_DIGEST;
    const artifact = process.env.SCAN_VULN_ARTIFACT_SHA256;

    if (
      !directory ||
      !isAbsolute(directory) ||
      !/^sha256:[a-f0-9]{64}$/.test(manifest ?? '') ||
      !/^[a-f0-9]{64}$/.test(artifact ?? '')
    ) {
      return false;
    }

    try {
      const key = readDbTrustPublicKey(this.dbTrustAnchor());
      const verified = await preflightVulnDbBundle({
        directory,
        trustedPublicKeyPem: key,
        expectedSigner: 'local-db-operator-v1',
        expectedSource: `ghcr.io/aquasecurity/trivy-db@${manifest}`,
        expectedSchemaVersion: 2,
        expectedManifestDigest: manifest!,
        expectedArtifactSha256: artifact!,
        policy: CURRENT_DB_POLICY,
      });

      return verified.identity;
    } catch {
      return false;
    }
  }

  async create(
    identity: Identity,
    body: unknown,
    guard: ScanSessionGuard = (action) => action(),
  ): Promise<Receipt> {
    if (!identity.scope.includes('scan:create')) {
      throw new ForbiddenException();
    }

    const ledger = this.ledgerStore.ledger;

    if (!ledger) {
      throw unavailable();
    }

    const reject = (reason: 'INVALID_REQUEST' | 'UNSUPPORTED' | 'CAPACITY' | 'EGRESS') => {
      try {
        ledger.audit(identity.subject, 'unknown', 'unknown', 'rejected', reason);
      } catch {
        throw unavailable();
      }
    };
    let request;
    try {
      request = parseScanRequest(body, allowed);
    } catch {
      reject('INVALID_REQUEST');
      throw new BadRequestException({ errorCode: 'INVALID_SCAN_REQUEST' });
    }

    // Check policy before replay too: a seeded closed candidate cannot gain public admission.
    if (
      !this.acceptsReferenceInput((body as Record<string, unknown>).imageReference, request.reference) ||
      !this.acceptsChecks(request.reference, request.checks)
    ) {
      reject('UNSUPPORTED');
      throw new BadRequestException({ errorCode: 'UNSUPPORTED_SCAN' });
    }

    let existing;
    try {
      existing = ledger.findByKey(identity.subject, request.idempotencyKey);
    } catch {
      throw unavailable();
    }

    if (existing) {
      if (existing.fingerprint !== request.fingerprint) {
        throw new ConflictException({ errorCode: 'IDEMPOTENCY_CONFLICT' });
      }

      return guard(() => receipt(existing.scanId));
    }

    // Disabling new CVE work must not hide a previously committed matching receipt.
    if (request.checks.includes('vuln') && process.env.SCAN_VULN_ENABLED !== 'true') {
      reject('UNSUPPORTED');
      throw unavailable();
    }

    let releasePermit: (() => void) | undefined;
    try {
      releasePermit = this.acquireCreatePermit(identity.subject);
      ledger.checkAdmission(identity.subject);
      ledger.reserveAttempt(identity.subject);
      // Charge admission before hashing the operator's DB release (up to 2 GiB).
      const db = request.checks.includes('vuln') ? await this.checkCurrentDb() : undefined;

      if (request.checks.includes('vuln') && (!db || typeof db !== 'object')) {
        reject('UNSUPPORTED');
        throw unavailable();
      }

      if (!(await this.readiness())) {
        reject('EGRESS');
        throw unavailable();
      }

      const pinned = await this.resolveTarget(request.reference);

      if (!this.acceptsPinned(pinned)) {
        reject('UNSUPPORTED');
        throw unavailable();
      }

      // A worker/gateway outage during resolution must not enqueue a new task.
      if (!(await this.readiness())) {
        reject('EGRESS');
        throw unavailable();
      }

      // Hashing/readiness/resolution may cross the deadline: use only this request's authenticated identity.
      if (request.checks.includes('vuln') && !dbStillUsable(db)) {
        reject('UNSUPPORTED');
        throw unavailable();
      }

      const imageTag = request.reference.canonical.includes('@') ? undefined : request.reference.selector;
      const { scanId } = guard(() =>
        ledger.enqueue({
          subject: identity.subject,
          idempotencyKey: request.idempotencyKey,
          registry: pinned.registry,
          repository: pinned.repository,
          digest: pinned.digest,
          platform: pinned.platform,
          fingerprint: request.fingerprint,
          checks: JSON.stringify(request.checks),
          scope: request.scope,
          executionProfile: this.executionBinding(request.reference),
          ...(imageTag === undefined ? {} : { imageTag }),
          ...(request.checks.includes('vuln') ? { cvePolicy: CURRENT_DB_POLICY } : {}),
        }),
      );

      return receipt(scanId);
    } catch (error) {
      if (error instanceof IdempotencyConflict || error instanceof AdmissionLimited) {
        // A concurrent enqueue may have won while the mutable tag changed. Compare
        // only the original request fingerprint, never the second resolution's digest.
        let replay;
        try {
          replay = ledger.findByKey(identity.subject, request.idempotencyKey);
        } catch {
          throw unavailable();
        }

        if (replay?.fingerprint === request.fingerprint) {
          return guard(() => receipt(replay.scanId));
        }

        if (error instanceof AdmissionLimited && !replay) {
          reject('CAPACITY');
          throw new HttpException(
            { errorCode: 'SCAN_CAPACITY', retryAfterSeconds: 60 },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }

        throw new ConflictException({ errorCode: 'IDEMPOTENCY_CONFLICT' });
      }

      if (error instanceof ServiceUnavailableException || error instanceof HttpException) {
        throw error;
      }

      reject('EGRESS');
      // No registry response, raw SQLite diagnostic or signed redirect URL in HTTP.
      throw unavailable(this.imageFailureDetailsEnabled() ? imageFailureDetail(error) : undefined);
    } finally {
      releasePermit?.();
    }
  }

  private readonly eligibilityRates = new Map<string, { until: number; count: number; active: number }>();
  private eligibilityActive = 0;
  protected eligibilityNow(): number {
    return Date.now();
  }

  // Unsupported requests count towards the rate limit, but only probes occupy a slot.
  private chargeEligibilityAttempt(identity: Identity) {
    const now = this.eligibilityNow();
    const limited = (limitReason: 'rate' | 'concurrency' | 'capacity', retryAfterSeconds: number) =>
      new HttpException(
        {
          errorCode: limitReason === 'capacity' ? 'IMAGE_SEARCH_CAPACITY' : 'IMAGE_SEARCH_RATE_LIMITED',
          limitReason,
          retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    for (const [subject, rate] of this.eligibilityRates) {
      if (!rate.active && rate.until <= now) {
        this.eligibilityRates.delete(subject);
      }
    }
    let rate = this.eligibilityRates.get(identity.subject);

    if (!rate) {
      if (this.eligibilityRates.size >= 1024) {
        throw limited('capacity', 60);
      }

      rate = { until: now + 60_000, count: 0, active: 0 };
      this.eligibilityRates.set(identity.subject, rate);
    }

    // Keep the same entry while old work finishes: replacing it would lose active
    // accounting. Rollover and admission are synchronous, before the first await.
    if (rate.until <= now) {
      rate.until = now + 60_000;
      rate.count = 0;
    }

    if (++rate.count > 30) {
      throw limited('rate', Math.max(1, Math.min(60, Math.ceil((rate.until - now) / 1000))));
    }

    if (rate.active >= 2 || this.eligibilityActive >= 8) {
      throw limited('concurrency', 1);
    }

    return rate;
  }

  async eligibility(identity: Identity, body: unknown) {
    if (!identity.scope.includes('scan:create')) {
      throw new ForbiddenException();
    }

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => !['imageReference', 'checks'].includes(key))
    ) {
      throw new BadRequestException({ errorCode: 'INVALID_SCAN_REQUEST' });
    }

    let request;
    try {
      request = parseScanRequest({ ...body, scope: 'image', idempotencyKey: 'eligibility-only' }, allowed);
    } catch {
      throw new BadRequestException({ errorCode: 'INVALID_SCAN_REQUEST' });
    }

    const rate = this.chargeEligibilityAttempt(identity);
    const allowedReference = this.acceptsReferenceInput(
      (body as Record<string, unknown>).imageReference,
      request.reference,
    );
    const sets = allowedReference ? this.allowedCheckSets(request.reference) : [];
    const binding = allowedReference ? this.executionBinding(request.reference) : undefined;
    const result = (eligible: boolean, reason: string, failureDetail?: ImageFailureDetail) => ({
      imageReference: request.reference.canonical,
      eligible,
      ...(failureDetail ? { failureDetail } : {}),
      eligibility: this.eligibilityProfile(request.reference),
      allowedCheckSets: sets,
      ...(binding ? { qualificationId: binding.qualificationId } : {}),
      reason,
    });

    if (!allowedReference || !this.acceptsChecks(request.reference, request.checks)) {
      return result(false, 'UNSUPPORTED_SCAN');
    }

    rate.active++;
    this.eligibilityActive++;
    const controller = new AbortController();
    const timedOut = () =>
      result(
        false,
        'SCANNER_UNAVAILABLE',
        this.imageFailureDetailsEnabled() ? { reason: 'DEADLINE_EXCEEDED', stage: 'inspection' } : undefined,
      );
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<ReturnType<typeof result>>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(timedOut());
      }, ELIGIBILITY_DEADLINE_MS);
    });
    const signal = controller.signal;
    const probe = (async () => {
      if (!this.ledgerStore.ledger || !(await this.readiness())) {
        return result(false, 'SCANNER_UNAVAILABLE');
      }

      signal.throwIfAborted();

      if (request.checks.includes('vuln') && process.env.SCAN_VULN_ENABLED !== 'true') {
        return result(false, 'DB_UNAVAILABLE');
      }

      const db = request.checks.includes('vuln') ? await this.checkCurrentDb() : undefined;
      signal.throwIfAborted();

      if (request.checks.includes('vuln') && (!db || typeof db !== 'object')) {
        return result(false, 'DB_UNAVAILABLE');
      }

      const pinned = await this.resolveTarget(request.reference, signal);
      signal.throwIfAborted();

      if (!this.acceptsPinned(pinned) || !(await this.readiness())) {
        return result(false, 'SCANNER_UNAVAILABLE');
      }

      signal.throwIfAborted();

      if (request.checks.includes('vuln') && !dbStillUsable(db)) {
        return result(false, 'DB_UNAVAILABLE');
      }

      return result(true, 'READY');
    })()
      .catch((error) =>
        signal.aborted
          ? timedOut()
          : result(
              false,
              'SCANNER_UNAVAILABLE',
              this.imageFailureDetailsEnabled() ? imageFailureDetail(error) : undefined,
            ),
      )
      .finally(() => {
        // A timed-out health check or DB verification still occupies its slot until it settles.
        clearTimeout(timer);
        rate.active--;
        this.eligibilityActive--;
      });

    return Promise.race([probe, deadline]);
  }

  cancel(identity: Identity, scanId: string, body: unknown, guard: ScanSessionGuard = (action) => action()) {
    if (!identity.scope.includes('scan:cancel')) {
      throw new ForbiddenException();
    }

    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 0) {
      throw new BadRequestException({ errorCode: 'INVALID_CANCEL_REQUEST' });
    }

    if (!/^[a-f0-9-]{36}$/.test(scanId)) {
      throw new NotFoundException();
    }

    const ledger = this.ledgerStore.ledger;

    if (!ledger) {
      throw unavailable();
    }

    const outcome = guard(() => ledger.cancel(scanId, identity.subject));

    if (outcome === 'not_found') {
      throw new NotFoundException();
    }

    if (outcome === 'conflict') {
      throw new ConflictException({ errorCode: 'SCAN_TERMINAL' });
    }

    return { scanId, state: 'cancelled' };
  }

  list(identity: Identity, cursor: string | undefined, limit: string | undefined) {
    if (!identity.scope.includes('scan:list')) {
      throw new ForbiddenException();
    }

    if (
      (cursor !== undefined && !/^[1-9]\d{0,14}:[1-9]\d{0,14}$/.test(cursor)) ||
      (limit !== undefined && !/^(?:[1-9]|[1-9]\d|100)$/.test(limit))
    ) {
      throw new BadRequestException({ errorCode: 'INVALID_PAGINATION' });
    }

    if (cursor !== undefined) {
      const [bound, last] = cursor.split(':').map(Number);

      if (!Number.isSafeInteger(bound) || !Number.isSafeInteger(last) || last > bound + 1) {
        throw new BadRequestException({ errorCode: 'INVALID_PAGINATION' });
      }
    }

    const ledger = this.ledgerStore.ledger;

    if (!ledger) {
      throw unavailable();
    }

    return ledger.list(identity.subject, cursor, Number(limit ?? 50));
  }

  status(identity: Identity, scanId: string) {
    return this.withStatusSnapshot(identity, scanId, (status) => status);
  }

  protected withStatusSnapshot<T extends object>(
    identity: Identity,
    scanId: string,
    project: (
      status: ReturnType<ScansService['projectStatus']>,
      archive: ScanStatusSnapshot['archive'],
      ledger: ScanLedger,
    ) => T,
  ): T {
    if (!/^[a-f0-9-]{36}$/.test(scanId)) {
      throw new NotFoundException();
    }

    const ledger = this.ledgerStore.ledger;

    if (!ledger) {
      throw unavailable();
    }

    const response = ledger.readStatusSnapshot(scanId, identity.subject, (source) =>
      project(this.projectStatus(ledger, identity, scanId, source), source.archive, ledger),
    );

    if (response === undefined) {
      throw new NotFoundException();
    }

    return response;
  }

  private projectStatus(
    ledger: ScanLedger,
    identity: Identity,
    scanId: string,
    { scan, createdAt, checks, progress, config, archive }: ScanStatusSnapshot,
  ) {
    const reviewAvailability =
      scan.state === 'completed' && this.ledgerStore.findingReviewLedger
        ? { analystReviewAvailable: true as const }
        : {};
    const configCoverage = config
      ? {
          check: 'config',
          coverage: 'image',
          ...config.config,
          checksVersion: config.checksVersion,
          resourcePolicyVersion: config.resourcePolicyVersion,
          supportedRuleIds: config.supportedRuleIds,
          completedRuleIds: config.completedRuleIds,
          findingCount: config.findings.length,
        }
      : null;

    if (archive) {
      const perCheck = Object.fromEntries(
        checks.map((check) => {
          if (check === 'config') {
            return [check, configCoverage];
          }

          const result = archive[check as 'secret' | 'sbom' | 'vuln'];

          return [
            check,
            result
              ? {
                  check,
                  coverage: 'image',
                  outcome: result.outcome,
                  errorCode:
                    result.outcome === 'failed'
                      ? result.reason === 'SCAN_TIMEOUT'
                        ? 'SCAN_TIMEOUT'
                        : 'SCAN_FAILED'
                      : null,
                  ...(result.outcome !== 'checked' ? { reason: result.reason } : {}),
                  ...persistedFailureDetail(result),
                  ...(check === 'secret' && archive.secret?.outcome === 'checked'
                    ? { findingCount: archive.secret.findings.length }
                    : {}),
                  ...(check === 'sbom' && archive.sbom?.outcome === 'checked'
                    ? { componentCount: archive.sbom.sbom.components.length }
                    : {}),
                  ...(check === 'vuln' && archive.vuln?.outcome === 'checked'
                    ? { findingCount: archive.vuln.findings.length }
                    : {}),
                  ...(check === 'vuln' && archive.vuln && archive.vuln.outcome !== 'failed'
                    ? {
                        os: archive.vuln.os,
                        node: archive.vuln.node,
                        db: archive.vuln.db,
                        ...archivePolicyMetadata(archive),
                      }
                    : {}),
                  scannerVersion: archive.scannerVersion,
                  checksVersion: archive.receipt.checksVersion,
                  checkedAt: new Date(archive.checkedAt).toISOString(),
                }
              : null,
          ];
        }),
      );
      const executionProfile = ledger.executionProfile(scanId);
      const qualified = !!executionProfile && localReceiptMatches(archive.receipt, archive.scannerVersion);

      return {
        scanId,
        ...scan,
        ...(createdAt ? { createdAt } : {}),
        ...reviewAvailability,
        ...(progress ? { progress } : {}),
        imageReference: `${archive.receipt.registry}/${archive.receipt.repository}@${archive.receipt.digest}`,
        checks,
        perCheck,
        ...(config ? { config } : {}),
        result: checks.length === 1 ? perCheck[checks[0]] : null,
        imageProfile: {
          version: archive.receipt.profileVersion,
          configDigest: archive.receipt.configDigest,
          resourcePolicyVersion: archive.receipt.resourcePolicyVersion,
          qualified,
        },
        ...(qualified ? { executedQualification: executionProfile } : {}),
        coverage: 'image',
        checkedIsNotSafe: true,
      };
    }

    const sbom = ledger.sbom(scanId, identity.subject);
    const sbomCoverage =
      sbom?.outcome === 'checked'
        ? {
            check: 'sbom',
            coverage: sbom.coverage,
            outcome: sbom.outcome,
            componentCount: sbom.componentCount,
            scannerVersion: sbom.scannerVersion,
            checkedAt: sbom.checkedAt,
          }
        : sbom?.outcome === 'failed'
          ? { check: 'sbom', coverage: sbom.coverage, outcome: sbom.outcome, errorCode: sbom.errorCode }
          : null;
    const secret = ledger.result(scanId, identity.subject);
    const vuln = checks.includes('vuln') ? ledger.vuln(scanId, identity.subject, 0, 1) : undefined;
    const vulnCoverage =
      vuln?.outcome === 'checked'
        ? {
            check: 'vuln',
            coverage: vuln.coverage,
            outcome: vuln.outcome,
            findingCount: vuln.findingCount,
            scannerVersion: vuln.scannerVersion,
            checkedAt: vuln.checkedAt,
            ...(vuln.dbEvidence ? policyMetadata(vuln.dbEvidence) : {}),
          }
        : vuln?.outcome === 'failed'
          ? { check: 'vuln', coverage: vuln.coverage, outcome: vuln.outcome, errorCode: vuln.errorCode }
          : null;
    const perCheck = Object.fromEntries(
      checks.map((check) => [
        check,
        check === 'secret'
          ? (secret ?? null)
          : check === 'sbom'
            ? sbomCoverage
            : check === 'vuln'
              ? vulnCoverage
              : configCoverage,
      ]),
    );
    const check = checks.length === 1 ? checks[0] : undefined;

    return {
      scanId,
      ...scan,
      ...(createdAt ? { createdAt } : {}),
      ...reviewAvailability,
      ...(progress ? { progress } : {}),
      ...(config ? { config } : {}),
      ...(checks.length ? { checks, perCheck } : {}),
      ...(check ? { check } : {}),
      result: checks.length === 1 ? perCheck[checks[0]] : null,
    };
  }

  // Resolve the ledger on demand, including for proof fixtures that bypass the constructor.
  private get reportReader() {
    return new ScanReportReader(
      () => {
        const ledger = this.ledgerStore.ledger;

        if (!ledger) {
          throw unavailable();
        }

        return ledger;
      },
      () => !!this.ledgerStore.findingReviewLedger,
    );
  }

  report(identity: Identity, scanId: string, kind: ReportKind, rawQuery: unknown) {
    // Legacy dispatch must still honor overrides on this service.
    return this.reportReader.report(identity, scanId, kind, rawQuery, (cursor, limit) =>
      kind === 'vuln'
        ? this.vuln(identity, scanId, cursor, limit)
        : kind === 'sbom'
          ? this.sbom(identity, scanId, cursor, limit)
          : this.results(identity, scanId, cursor, limit),
    );
  }

  results(identity: Identity, scanId: string, cursor: string | undefined, limit: string | undefined) {
    return this.reportReader.results(identity, scanId, cursor, limit);
  }

  sbomDependencies(identity: Identity, scanId: string) {
    return this.reportReader.sbomDependencies(identity, scanId);
  }

  sbom(identity: Identity, scanId: string, cursor: string | undefined, limit: string | undefined) {
    return this.reportReader.sbom(identity, scanId, cursor, limit);
  }

  vuln(identity: Identity, scanId: string, cursor: string | undefined, limit: string | undefined) {
    return this.reportReader.vuln(identity, scanId, cursor, limit);
  }

  checkFindingReviewAccess(
    identity: Identity,
    scanId: string,
    findingId: string,
    guard: ScanSessionGuard,
  ): void {
    this.withFindingReviewLedger(scanId, findingId, guard, (ledger) =>
      ledger.checkFindingReviewAccess(scanId, findingId, identity.subject),
    );
  }

  findingReview(identity: Identity, scanId: string, findingId: string, guard: ScanSessionGuard) {
    return this.withFindingReviewLedger(scanId, findingId, guard, (ledger) =>
      ledger.findingReview(scanId, findingId, identity.subject),
    );
  }

  appendFindingReview(
    identity: Identity,
    scanId: string,
    findingId: string,
    body: unknown,
    guard: ScanSessionGuard,
  ) {
    return this.withFindingReviewLedger(scanId, findingId, guard, (ledger) =>
      ledger.appendFindingReview(scanId, findingId, identity.subject, body),
    );
  }

  private withFindingReviewLedger<T>(
    scanId: string,
    findingId: string,
    guard: ScanSessionGuard,
    action: (ledger: ScanLedger) => T,
  ): T {
    return guard(() => {
      if (!validReviewIds(scanId, findingId)) {
        throw new NotFoundException();
      }

      const ledger = this.ledgerStore.findingReviewLedger;
      try {
        if (!ledger) {
          throw new FindingReviewError('unavailable');
        }

        return action(ledger);
      } catch (error) {
        if (error instanceof FindingReviewError) {
          switch (error.kind) {
            case 'not_found':
              throw new NotFoundException();
            case 'invalid':
              throw new BadRequestException({ errorCode: 'INVALID_ANALYST_REVIEW' });
            case 'stale':
              throw new ConflictException({ errorCode: 'ANALYST_REVIEW_STALE' });
            case 'limit':
              throw new ConflictException({ errorCode: 'ANALYST_REVIEW_LIMIT' });
          }
        }

        throw new ServiceUnavailableException({ errorCode: 'ANALYST_REVIEW_UNAVAILABLE' });
      }
    });
  }

  private activeStreams = 0;
  private readonly streamsBySubject = new Map<string, number>();

  events(
    identity: Identity,
    scanId: string,
    lastId: string | string[] | undefined,
    response: ServerResponse,
    guard: ScanSessionGuard = (action) => action(),
  ): void {
    if (!/^[a-f0-9-]{36}$/.test(scanId)) {
      throw new NotFoundException();
    }

    if (
      lastId !== undefined &&
      (typeof lastId !== 'string' ||
        !/^(0|[1-9]\d{0,15})$/.test(lastId) ||
        !Number.isSafeInteger(Number(lastId)))
    ) {
      throw new BadRequestException({ errorCode: 'INVALID_EVENT_ID' });
    }

    const ledger = this.ledgerStore.ledger;

    if (!ledger) {
      throw unavailable();
    }

    let cursor = lastId === undefined ? 0 : Number(lastId);
    guard(() => undefined);
    // Validate ownership and the cursor before writing any SSE headers. Raw SQLite errors
    // must never escape as HTTP diagnostics, including from later polling callbacks.
    try {
      if (!ledger.events(scanId, identity.subject, cursor)) {
        throw new NotFoundException();
      }
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      throw unavailable();
    }
    const subject = identity.subject;
    const subjectStreams = this.streamsBySubject.get(subject) ?? 0;

    if (this.activeStreams >= 64 || subjectStreams >= 6) {
      throw new HttpException({ errorCode: 'SCAN_STREAM_CAPACITY' }, HttpStatus.TOO_MANY_REQUESTS);
    }

    this.activeStreams++;
    this.streamsBySubject.set(subject, subjectStreams + 1);
    let closed = false;
    let lastHeartbeat = Date.now();
    let timer: ReturnType<typeof setInterval> | undefined;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      if (closed) {
        return;
      }

      closed = true;

      if (timer) {
        clearInterval(timer);
      }

      if (deadline) {
        clearTimeout(deadline);
      }

      response.off('close', cleanup);
      this.activeStreams--;
      const remaining = this.streamsBySubject.get(subject)! - 1;

      if (remaining === 0) {
        this.streamsBySubject.delete(subject);
      } else {
        this.streamsBySubject.set(subject, remaining);
      }
    };
    const end = () => {
      cleanup();

      if (!response.destroyed) {
        response.end();
      }
    };
    const write = (chunk: string): boolean => {
      if (closed || response.destroyed) {
        cleanup();

        return false;
      }

      try {
        // Do not queue unbounded data for a slow reader. Reconnect will replay from ledger.
        if (!guard(() => response.write(chunk))) {
          end();

          return false;
        }

        return true;
      } catch {
        end();

        return false;
      }
    };
    const poll = () => {
      if (closed) {
        return;
      }

      try {
        // Idle streams must close after revocation too, without waiting for a new event.
        guard(() => undefined);
        const events = ledger.events(scanId, identity.subject, cursor);

        if (!events) {
          end();

          return;
        } // deleted/pruned or no longer visible

        for (const event of events) {
          if (
            !write(
              `id: ${event.id}\nevent: scan\ndata: ${JSON.stringify({ scanId, state: event.state, percent: null })}\n\n`,
            )
          ) {
            return;
          }

          cursor = event.id;

          if (['completed', 'partial', 'failed', 'cancelled'].includes(event.state)) {
            end();

            return;
          }
        }

        // A terminal transition may have committed after the last event read. It is
        // already in the ledger, or the cursor is past it (reconnect after terminal).
        // Drain full pages before checking the snapshot, so the last event is not lost.
        if (
          events.length < 100 &&
          ['completed', 'partial', 'failed', 'cancelled'].includes(
            ledger.state(scanId, identity.subject) ?? '',
          ) &&
          ledger.events(scanId, identity.subject, cursor)?.length === 0
        ) {
          end();

          return;
        }

        if (Date.now() - lastHeartbeat >= 15_000) {
          if (!write(': heartbeat\n\n')) {
            return;
          }

          lastHeartbeat = Date.now();
        }
      } catch {
        write('event: error\ndata: {"errorCode":"SCANNER_UNAVAILABLE"}\n\n');
        end();
      }
    };
    response.on('close', cleanup);
    try {
      guard(() =>
        response.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        }),
      );

      if (!write('retry: 2000\n\n')) {
        return;
      }

      timer = setInterval(poll, 1000);
      deadline = setTimeout(end, 120_000);
      // Read again after attaching the disconnect listener and starting polling: any
      // transition between validation and attachment is replayed by this read.
      poll();
    } catch {
      end();
    }
  }
}
