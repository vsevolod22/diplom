import type { RuntimeReport } from '../../../../../shared/api/scans/runtimeTransport';

type Props = {
  detail: RuntimeReport;
  busy: boolean;
  imageId: string;
  onImageId: (value: string) => void;
  onCancel: () => void;
  onLink: () => void;
};

function ImageLinks({ links }: Pick<RuntimeReport, 'links'>) {
  if (!links.length) {
    return <p>Image linkage/CVE/SBOM: unsupported / отсутствует подтверждённая chain; counts unknown.</p>;
  }

  return links.map((link) => (
    <div key={link.imageScanId}>
      <p>
        Image-only {link.manifestDigest} / {link.platform}; {link.verificationVersion}
      </p>
      <p>
        SBOM {link.sbom.outcome}, CVE {link.vuln.outcome}.{' '}
        {link.sbom.outcome === 'checked' && link.vuln.outcome === 'checked'
          ? 'Image-only checks available.'
          : 'Partial / unavailable image-only coverage; не «0 проблем».'}{' '}
        Actual image evidence: {link.imageScanId}; DB provenance hash{' '}
        {link.vuln.dbEvidenceHash ?? 'unavailable'}. Это не writable filesystem контейнера.
      </p>
      <p>
        SBOM reason {link.sbom.reason}; scanner {link.sbom.scannerVersion ?? 'unavailable'}; checkedAt{' '}
        {link.sbom.checkedAt ?? 'unavailable'}.
      </p>
      <p>
        CVE reason {link.vuln.reason}; scanner {link.vuln.scannerVersion ?? 'unavailable'}; checkedAt{' '}
        {link.vuln.checkedAt ?? 'unavailable'}.
      </p>
    </div>
  ));
}

export function RuntimeCaptureDetail({ detail, busy, imageId, onImageId, onCancel, onLink }: Props) {
  return (
    <article aria-label="Runtime evidence detail" className="min-w-0 space-y-2">
      <h3>
        {detail.mode === 'imported-historical'
          ? 'Импортированные исторические данные'
          : 'Broker observation в момент capture'}
      </h3>
      <p>
        {detail.state} / {detail.reason} · {detail.checksVersion} / {detail.resourcePolicyVersion}
      </p>
      <p>
        {detail.target.containerId} · {detail.target.context} v{detail.target.contextVersion}; archived
        enrollment v{detail.target.version}
      </p>
      <p>
        Archived consent: <code>{detail.consentId}</code> · не текущее согласие формы.
      </p>
      {detail.evidence ? (
        <>
          <p>
            Capture interval: {detail.evidence.startedAt} — {detail.evidence.endedAt}. Received:{' '}
            {detail.receivedAt}
          </p>
          <p>
            Canonical capture hash: <code>{detail.evidence.hash}</code>; snapshot v1 hash:{' '}
            <code>{detail.evidence.snapshot.hash}</code>
          </p>
          <p>
            Running-at-observation: {String(detail.evidence.running)}
            {detail.mode === 'imported-historical' ? ' · заявление enrolled источника, не live proof' : ''};
            не текущая liveness.
          </p>
          <p>
            Provenance: {detail.provenance?.signerId ?? 'qualified broker'}; sourceVersion{' '}
            {detail.provenance?.sourceVersion ?? 'runtime-capture-v1 broker'}; configured facts не доказывают
            effective UID/isolation.
          </p>
          <pre className="max-w-full whitespace-pre-wrap break-words text-xs">
            {JSON.stringify(detail.evidence.snapshot.facts, null, 2)}
          </pre>
          <p>Image config identity: {detail.evidence.imageConfigDigest ?? 'unknown'} · не manifest digest.</p>
        </>
      ) : (
        <p>Нет committed evidence; это не «0 проблем».</p>
      )}
      {detail.state === 'running' ? (
        <button type="button" disabled={busy} onClick={onCancel}>
          Отменить текущую попытку
        </button>
      ) : null}
      {detail.evidence?.imageConfigDigest ? (
        <div>
          <label>
            Отдельно owner-admitted image scan ID{' '}
            <input
              value={imageId}
              onChange={(e) => onImageId(e.target.value)}
              className="block w-full rounded border p-2"
            />
          </label>
          <button type="button" disabled={busy || !imageId} onClick={onLink}>
            Проверить manifest → config → platform association
          </button>
        </div>
      ) : null}
      <ImageLinks links={detail.links} />
      <p>Исключения: {detail.exclusions.join(', ')}. Host: not_authorized.</p>
    </article>
  );
}
