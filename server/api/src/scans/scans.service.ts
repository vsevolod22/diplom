import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';

import { LedgerStore } from '../ledger/ledger-store.js';
import type { ScanLedger, ScanStatusSnapshot } from '../ledger/ledger.js';
import { FindingReviewError, validReviewIds } from '../ledger/finding-review.js';
import { OciResolver } from '../oci/oci-resolver.js';
import { IMAGE_CHECKS } from './scan-checks.js';
import { ScanAdmission } from './scan-service-admission.js';
import { CURRENT_DB_POLICY } from '../worker/cve-db-policy.mjs';
import { PRODUCTION_DB_TRUST_ANCHOR, type DbTrustAnchor } from '../worker/vuln-db-trust.js';
import { chainReady } from './scan-readiness.js';
import type { Identity } from '../security/identity.js';
import type { ImageReference } from './image-reference.js';
import type { ImageSuggestion } from './image-search.js';
import type { LocalExecutionBinding } from '../oci/nginx-local-policy.js';
import type { ReportKind } from './report-query.js';
import { ScanReportReader } from './scan-report-reader.js';
import type { ScanSessionGuard } from './browser-scan-session.js';
import type { ImageFailureDetail } from '../oci/image-failure.js';
import { projectScanStatus } from './scan-service-status.js';
import { eligibilityProfileName, receipt, type Receipt } from './scan-names.js';
import {
  assertScanId,
  parseEligibilityRequest,
  parseEventCursor,
  validateCancelRequest,
  validateListPagination,
} from './scan-parameters.js';
import {
  cancellationResponse,
  eligibilityResponse,
  findingReviewException,
  unavailable,
} from './scan-responses.js';
import { EligibilityProbes } from './scan-service-eligibility.js';
import {
  dbStillUsable,
  PendingDbChecks,
  verifyCurrentDb,
  type DbReadiness,
} from './scan-service-database.js';
import { streamScanEvents } from './scan-service-events.js';

const allowed = new Set(['registry-1.docker.io']);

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
    return Array.from({ length: 2 ** IMAGE_CHECKS.length - 1 }, (_, mask) =>
      IMAGE_CHECKS.filter((_, bit) => (mask + 1) & (1 << bit)),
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
    const qualified = !!this.executionBinding(reference);
    const supported = qualified || this.acceptsReference(reference);

    return eligibilityProfileName(reference, { qualified, supported });
  }

  protected dbTrustAnchor(): DbTrustAnchor {
    return PRODUCTION_DB_TRUST_ANCHOR;
  }

  private readonly pendingDbChecks = new PendingDbChecks();

  private checkCurrentDb() {
    return this.pendingDbChecks.run(
      () => this.dbTrustAnchor(),
      () => this.vulnDbReady(),
    );
  }

  protected vulnDbReady(): Promise<DbReadiness> {
    return verifyCurrentDb(() => this.dbTrustAnchor());
  }

  async create(
    identity: Identity,
    body: unknown,
    guard: ScanSessionGuard = (action) => action(),
  ): Promise<Receipt> {
    if (!identity.scope.includes('scan:create')) {
      throw new ForbiddenException();
    }

    const ledger = this.requireLedger();
    const admission = new ScanAdmission(ledger, identity);
    const request = admission.parse(body, allowed);

    // Check policy before replay too: a seeded closed candidate cannot gain public admission.
    if (
      !this.acceptsReferenceInput((body as Record<string, unknown>).imageReference, request.reference) ||
      !this.acceptsChecks(request.reference, request.checks)
    ) {
      admission.reject('UNSUPPORTED');
      throw new BadRequestException({ errorCode: 'UNSUPPORTED_SCAN' });
    }

    const existing = admission.existing(request);

    if (existing) {
      return guard(() => receipt(existing.scanId));
    }

    // Disabling new CVE work must not hide a previously committed matching receipt.
    if (request.checks.includes('vuln') && process.env.SCAN_VULN_ENABLED !== 'true') {
      admission.reject('UNSUPPORTED');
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
        admission.reject('UNSUPPORTED');
        throw unavailable();
      }

      if (!(await this.readiness())) {
        admission.reject('EGRESS');
        throw unavailable();
      }

      const pinned = await this.resolveTarget(request.reference);

      if (!this.acceptsPinned(pinned)) {
        admission.reject('UNSUPPORTED');
        throw unavailable();
      }

      // A worker/gateway outage during resolution must not enqueue a new task.
      if (!(await this.readiness())) {
        admission.reject('EGRESS');
        throw unavailable();
      }

      // Hashing/readiness/resolution may cross the deadline: use only this request's authenticated identity.
      if (request.checks.includes('vuln') && !dbStillUsable(db)) {
        admission.reject('UNSUPPORTED');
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
      return admission.recover(error, request, guard, () => this.imageFailureDetailsEnabled());
    } finally {
      releasePermit?.();
    }
  }

  private readonly eligibilityProbes = new EligibilityProbes();

  protected eligibilityNow(): number {
    return Date.now();
  }

  async eligibility(identity: Identity, body: unknown) {
    if (!identity.scope.includes('scan:create')) {
      throw new ForbiddenException();
    }

    const { input, request } = parseEligibilityRequest(body, allowed);
    const rate = this.eligibilityProbes.charge(identity, this.eligibilityNow());
    const allowedReference = this.acceptsReferenceInput(input.imageReference, request.reference);
    const allowedCheckSets = allowedReference ? this.allowedCheckSets(request.reference) : [];
    const binding = allowedReference ? this.executionBinding(request.reference) : undefined;
    const result = (reason: string, failureDetail?: ImageFailureDetail) =>
      eligibilityResponse(
        {
          imageReference: request.reference.canonical,
          eligibility: this.eligibilityProfile(request.reference),
          allowedCheckSets,
          binding,
        },
        reason,
        failureDetail,
      );

    if (!allowedReference || !this.acceptsChecks(request.reference, request.checks)) {
      return result('UNSUPPORTED_SCAN');
    }

    const probe = async (signal: AbortSignal) => {
      if (!this.ledgerStore.ledger || !(await this.readiness())) {
        return result('SCANNER_UNAVAILABLE');
      }

      signal.throwIfAborted();

      if (request.checks.includes('vuln') && process.env.SCAN_VULN_ENABLED !== 'true') {
        return result('DB_UNAVAILABLE');
      }

      const db = request.checks.includes('vuln') ? await this.checkCurrentDb() : undefined;
      signal.throwIfAborted();

      if (request.checks.includes('vuln') && (!db || typeof db !== 'object')) {
        return result('DB_UNAVAILABLE');
      }

      const pinned = await this.resolveTarget(request.reference, signal);
      signal.throwIfAborted();

      if (!this.acceptsPinned(pinned) || !(await this.readiness())) {
        return result('SCANNER_UNAVAILABLE');
      }

      signal.throwIfAborted();

      if (request.checks.includes('vuln') && !dbStillUsable(db)) {
        return result('DB_UNAVAILABLE');
      }

      return result('READY');
    };

    return this.eligibilityProbes.run(rate, probe, result, () => this.imageFailureDetailsEnabled());
  }

  // Resolve on demand, including for proof fixtures that bypass the constructor.
  private requireLedger(): ScanLedger {
    const ledger = this.ledgerStore.ledger;

    if (!ledger) {
      throw unavailable();
    }

    return ledger;
  }

  cancel(identity: Identity, scanId: string, body: unknown, guard: ScanSessionGuard = (action) => action()) {
    if (!identity.scope.includes('scan:cancel')) {
      throw new ForbiddenException();
    }

    validateCancelRequest(scanId, body);
    const ledger = this.requireLedger();
    const outcome = guard(() => ledger.cancel(scanId, identity.subject));

    return cancellationResponse(scanId, outcome);
  }

  list(identity: Identity, cursor: string | undefined, limit: string | undefined) {
    if (!identity.scope.includes('scan:list')) {
      throw new ForbiddenException();
    }

    validateListPagination(cursor, limit);
    const ledger = this.requireLedger();

    return ledger.list(identity.subject, cursor, Number(limit ?? 50));
  }

  status(identity: Identity, scanId: string) {
    return this.withStatusSnapshot(identity, scanId, (status) => status);
  }

  protected withStatusSnapshot<T extends object>(
    identity: Identity,
    scanId: string,
    project: (
      status: ReturnType<typeof projectScanStatus>,
      archive: ScanStatusSnapshot['archive'],
      ledger: ScanLedger,
    ) => T,
  ): T {
    assertScanId(scanId);
    const ledger = this.requireLedger();
    const response = ledger.readStatusSnapshot(scanId, identity.subject, (source) => {
      const status = projectScanStatus(
        ledger,
        identity,
        scanId,
        source,
        () => !!this.ledgerStore.findingReviewLedger,
      );

      return project(status, source.archive, ledger);
    });

    if (response === undefined) {
      throw new NotFoundException();
    }

    return response;
  }

  private get reportReader() {
    return new ScanReportReader(
      () => this.requireLedger(),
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
        throw findingReviewException(error);
      }
    });
  }

  private activeStreams = 0;
  private readonly streamsBySubject = new Map<string, number>();

  private acquireStreamSlot(subject: string): () => void {
    const subjectStreams = this.streamsBySubject.get(subject) ?? 0;

    if (this.activeStreams >= 64 || subjectStreams >= 6) {
      throw new HttpException({ errorCode: 'SCAN_STREAM_CAPACITY' }, HttpStatus.TOO_MANY_REQUESTS);
    }

    this.activeStreams++;
    this.streamsBySubject.set(subject, subjectStreams + 1);

    return () => {
      this.activeStreams--;
      const remaining = this.streamsBySubject.get(subject)! - 1;

      if (remaining === 0) {
        this.streamsBySubject.delete(subject);
      } else {
        this.streamsBySubject.set(subject, remaining);
      }
    };
  }

  events(
    identity: Identity,
    scanId: string,
    lastId: string | string[] | undefined,
    response: ServerResponse,
    guard: ScanSessionGuard = (action) => action(),
  ): void {
    assertScanId(scanId);
    const cursor = parseEventCursor(lastId);
    const ledger = this.requireLedger();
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

    const releaseSlot = this.acquireStreamSlot(identity.subject);
    streamScanEvents({ ledger, identity, scanId, cursor }, response, guard, releaseSlot);
  }
}
