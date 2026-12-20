import { useId, useRef, useState, type FormEvent } from 'react';
import { useInRouterContext, useLocation } from 'react-router-dom';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { pinnedPublicImage } from '@/shared/api/scans/publicImageProfile';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { Button } from '@/shared/ui/actions/Button';
import { pinnedTarget } from '@/features/saved-report/target';
import './scan-image-verification.css';

const platformPattern = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)?$/;
const fields = {
  repository: 'репозиторий',
  digest: 'digest',
  platform: 'платформа',
} as const;
type Field = keyof typeof fields;
type Identifiers = Record<Field, string>;
type Input = 'reference' | 'platform';
type Feedback =
  | { kind: 'invalid'; reference: boolean; platform: boolean }
  | { kind: 'compared'; entered: Identifiers; differences: Field[] };

type Draft = Record<Input, string> & { feedback: Feedback | null };
// Keep paste contents out of URLs, history state and persistent storage.
const drafts = new Map<string, Draft>();
subscribeScanSession(() => drafts.clear());

function validPlatform(value: string) {
  return value.length <= 80 && platformPattern.test(value);
}

function platformError(value: string) {
  if (!value.includes('/')) {
    return 'Укажите ОС и архитектуру через «/».';
  }

  if (validPlatform(value.toLowerCase())) {
    return 'Используйте строчные буквы: linux/amd64.';
  }

  return 'Проверьте формат платформы: linux/amd64 или linux/arm/v7.';
}

function savedTarget(status: ScanStatus) {
  const target = pinnedTarget(status);

  if (!target || !pinnedPublicImage.safeParse(target.image).success || !validPlatform(target.platform)) {
    return null;
  }

  const config = status.config?.config;
  const identityRejected =
    (config?.outcome === 'failed' && config.reason === 'OCI_IDENTITY_REJECTED') ||
    Object.values(status.perCheck ?? {}).some((check) => {
      const detail = check?.failureDetail;

      return (
        check?.reason === 'OCI_IDENTITY_REJECTED' ||
        (detail?.stage === 'inspection' &&
          (detail.reason === 'INTEGRITY_FAILED' || detail.reason === 'PLATFORM_UNSUPPORTED'))
      );
    });

  return identityRejected ? null : target;
}

function RoutedVerificationForm({ target, identity }: { target: Identifiers; identity: string }) {
  const location = useLocation();

  return <VerificationForm target={target} draftKey={`${location.key}:${identity}`} />;
}

function VerificationForm({ target, draftKey }: { target: Identifiers; draftKey?: string }) {
  const id = useId();
  const referenceInput = useRef<HTMLInputElement>(null);
  const platformInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft>(
    () => (draftKey && drafts.get(draftKey)) || { reference: '', platform: '', feedback: null },
  );
  const { feedback } = draft;
  const invalid = feedback?.kind === 'invalid' ? feedback : null;
  const comparison = feedback?.kind === 'compared' ? feedback : null;

  function remember(next: Draft) {
    setDraft(next);

    if (!draftKey) {
      return;
    }

    drafts.delete(draftKey);

    if ((!next.reference && !next.platform) || next.reference.length > 512 || next.platform.length > 80) {
      return;
    }

    if (drafts.size >= 20) {
      drafts.delete(drafts.keys().next().value!);
    }

    drafts.set(draftKey, next);
  }

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reference = pinnedPublicImage.safeParse(draft.reference.trim());
    const platform = draft.platform.trim();
    const platformValid = validPlatform(platform);

    if (!reference.success || !platformValid) {
      remember({
        ...draft,
        feedback: { kind: 'invalid', reference: !reference.success, platform: !platformValid },
      });
      (!reference.success ? referenceInput : platformInput).current?.focus();

      return;
    }

    const [repository, digest] = reference.data.split('@');
    const entered = { repository, digest, platform };
    const differences = (Object.keys(fields) as Field[]).filter((field) => entered[field] !== target[field]);
    remember({ ...draft, feedback: { kind: 'compared', entered, differences } });
  }

  function update(field: Input, value: string) {
    const next = invalid && { ...invalid };

    if (next?.[field]) {
      next[field] =
        field === 'reference'
          ? !pinnedPublicImage.safeParse(value.trim()).success
          : !validPlatform(value.trim());
    }

    remember({ ...draft, [field]: value, feedback: next?.reference || next?.platform ? next : null });
  }

  return (
    <form aria-label="Сверка образа" autoComplete="off" noValidate onSubmit={verify}>
      <p className="scan-image-verification__hint">
        Укажите манифест для нужной платформы, а не индекс образов. По строке digest нельзя отличить их друг
        от друга. Сверка не обращается к реестру.
      </p>
      <div className="scan-image-verification__field">
        <label htmlFor={`${id}-reference`}>Ссылка на манифест указанной платформы</label>
        <input
          id={`${id}-reference`}
          ref={referenceInput}
          value={draft.reference}
          type="text"
          autoCapitalize="none"
          spellCheck={false}
          required
          aria-invalid={invalid?.reference || undefined}
          aria-describedby={`${id}-reference-${invalid?.reference ? 'error' : 'hint'}`}
          onChange={(event) => update('reference', event.currentTarget.value)}
        />
        <p hidden={invalid?.reference} id={`${id}-reference-hint`} className="scan-image-verification__hint">
          Формат Docker Hub: <code>registry-1.docker.io/namespace/image@sha256:…</code> (64 hex-символа после
          двоеточия). Одного тега недостаточно.
        </p>
        {invalid?.reference ? (
          <p role="alert" id={`${id}-reference-error`}>
            Вставьте полную ссылку с SHA-256 манифеста, а не ссылку с тегом.
          </p>
        ) : null}
      </div>
      <div className="scan-image-verification__field scan-image-verification__platform">
        <label htmlFor={`${id}-platform`}>Платформа</label>
        <input
          id={`${id}-platform`}
          ref={platformInput}
          value={draft.platform}
          type="text"
          autoCapitalize="none"
          spellCheck={false}
          required
          aria-invalid={invalid?.platform || undefined}
          aria-describedby={`${id}-platform-${invalid?.platform ? 'error' : 'hint'}`}
          onChange={(event) => update('platform', event.currentTarget.value)}
        />
        <p hidden={invalid?.platform} id={`${id}-platform-hint`} className="scan-image-verification__hint">
          Например, <code>linux/amd64</code> или <code>linux/arm/v7</code>.
        </p>
        {invalid?.platform ? (
          <p role="alert" id={`${id}-platform-error`}>
            {platformError(draft.platform.trim())}
          </p>
        ) : null}
      </div>
      <Button type="submit" variant="secondary">
        Сверить
      </Button>
      <InlineStatus className="scan-image-verification__status">
        {comparison?.differences.length ? (
          <strong>Различаются: {comparison.differences.map((field) => fields[field]).join(', ')}.</strong>
        ) : comparison ? (
          <>
            <strong>Совпали сохранённые идентификаторы.</strong> Сверены репозиторий, полный digest и
            платформа. Удалённый образ не проверялся.
          </>
        ) : null}
      </InlineStatus>
      {comparison?.differences.length ? (
        <ul className="scan-image-verification__differences" aria-label="Отличия от отчёта">
          {comparison.differences.map((field) => (
            <li key={field}>
              <strong>{fields[field]}</strong>
              <dl>
                <dt>В отчёте</dt>
                <dd>
                  <code>{target[field]}</code>
                </dd>
                <dt>Введено</dt>
                <dd>
                  <code>{comparison.entered[field]}</code>
                </dd>
              </dl>
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}

export function ScanImageVerification({ status }: { status: ScanStatus }) {
  const target = savedTarget(status);
  const routed = useInRouterContext();
  const identity = JSON.stringify([scanSession().generation, status.scanId, target?.image, target?.platform]);

  return (
    <details className="scan-image-verification">
      <summary>Сверить образ</summary>
      {target ? (
        routed ? (
          <RoutedVerificationForm key={identity} identity={identity} target={target} />
        ) : (
          <VerificationForm key={identity} target={target} />
        )
      ) : (
        <p>
          <strong>Недостаточно данных.</strong> В отчёте нет полной подтверждённой цели: нужны репозиторий,
          digest манифеста и платформа.
        </p>
      )}
    </details>
  );
}
