import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScanReportOverview } from '@/pages/scans/detail/ScanReportOverview/ScanReportOverview';
import { parseCurrentStatus, type ScanStatus } from '@/shared/api/scans/scanTransport';

const repository = 'registry-1.docker.io/library/alpine';
const otherRepository = 'registry-1.docker.io/synthetic/another-image';
const digest = `sha256:${'a'.repeat(64)}`;
const otherDigest = `sha256:${'a'.repeat(63)}b`;
const platform = 'linux/amd64';
const imageReference = `${repository}@${digest}`;
const savedWireStatus = {
  scanId: 'synthetic-image-verification',
  state: 'completed',
  imageReference,
  digest,
  platform,
  result: null,
};
const saved = parseCurrentStatus(savedWireStatus);

function overview(status: ScanStatus = saved) {
  return <ScanReportOverview status={status} onShowFindings={() => {}} onShowCoverage={() => {}} />;
}

function disclosure() {
  return screen.getByText('Сверить образ', { selector: 'summary' });
}

function inputs() {
  const form = within(screen.getByRole('form', { name: 'Сверка образа' }));

  return {
    referenceField: form.getByRole('textbox', { name: 'Ссылка на манифест указанной платформы' }),
    platformField: form.getByRole('textbox', { name: 'Платформа' }),
    submit: form.getByRole('button', { name: 'Сверить' }),
    feedback: form.getByRole('status'),
  };
}

async function compare(reference: string, enteredPlatform: string) {
  const user = userEvent.setup();
  render(overview());
  await user.click(disclosure());
  const { referenceField, platformField, submit, feedback } = inputs();
  await user.type(referenceField, reference);
  await user.type(platformField, enteredPlatform);
  await user.click(submit);

  return { user, referenceField, platformField, feedback };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('local image verification in a saved report', () => {
  it('uses keyboard controls and matches stored identifiers without navigating, persisting, or requesting anything', async () => {
    const user = userEvent.setup();
    const fetch = vi.fn();
    const store = vi.spyOn(Storage.prototype, 'setItem');
    const url = window.location.href;
    vi.stubGlobal('fetch', fetch);
    const view = render(overview());

    await user.click(disclosure());
    const { referenceField, platformField, feedback } = inputs();
    expect(screen.getByText(/По строке digest нельзя отличить/)).toBeVisible();
    expect(referenceField).toHaveAccessibleDescription(/Формат Docker Hub/);
    await user.click(referenceField);
    await user.paste(` ${imageReference} `);
    await user.tab();
    expect(platformField).toHaveFocus();
    await user.paste(platform);
    await user.keyboard('{Enter}');

    expect(platformField).toHaveFocus();
    expect(feedback).toHaveTextContent('Совпали сохранённые идентификаторы.');
    expect(feedback).toHaveTextContent('Удалённый образ не проверялся.');
    expect(fetch).not.toHaveBeenCalled();
    expect(store).not.toHaveBeenCalled();
    expect(window.location.href).toBe(url);

    view.rerender(overview({ ...saved, scanId: 'another-synthetic-report' }));
    expect(inputs().referenceField).toHaveValue('');
    expect(inputs().platformField).toHaveValue('');
    expect(inputs().feedback).toBeEmptyDOMElement();
  });

  it.each([
    ['digest', `${repository}@${otherDigest}`, platform, digest, otherDigest],
    ['репозиторий', `${otherRepository}@${digest}`, platform, repository, otherRepository],
    ['платформа', imageReference, 'linux/arm/v7', platform, 'linux/arm/v7'],
  ])(
    'shows both complete values when %s differs',
    async (field, reference, enteredPlatform, oldValue, newValue) => {
      const { user, platformField, feedback } = await compare(reference, enteredPlatform);
      expect(feedback).toHaveTextContent(`Различаются: ${field}.`);
      const differences = screen.getByRole('list', { name: 'Отличия от отчёта' });
      expect(within(differences).getAllByRole('listitem')).toHaveLength(1);
      expect(within(differences).getByText(oldValue, { exact: true })).toBeVisible();
      expect(within(differences).getByText(newValue, { exact: true })).toBeVisible();
      await user.type(platformField, 'x');
      expect(feedback).toBeEmptyDOMElement();
      expect(differences).not.toBeInTheDocument();
    },
  );

  it('treats a tag as insufficient evidence, labels the error, and lets the user correct it', async () => {
    const tag = `${repository}:stable`;
    const { user, referenceField, platformField, feedback } = await compare(tag, platform);
    expect(feedback).toBeEmptyDOMElement();
    expect(screen.getByRole('alert')).toHaveTextContent('SHA-256');
    expect(referenceField).toHaveFocus();
    expect(referenceField).toHaveValue(tag);
    expect(referenceField).toBeInvalid();
    expect(referenceField).toHaveAccessibleDescription(/полную ссылку с SHA-256 манифеста/);
    expect(platformField).not.toBeInvalid();
    await user.clear(referenceField);
    await user.paste(imageReference);
    expect(referenceField).not.toBeInvalid();
    expect(feedback).toBeEmptyDOMElement();
  });

  it('does not compare an invalid platform or a reference outside the report reference format', async () => {
    const { referenceField, platformField, feedback } = await compare(
      `registry.example/synthetic/image@${digest}`,
      'amd64',
    );
    expect(feedback).toBeEmptyDOMElement();
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(referenceField).toBeInvalid();
    expect(platformField).toBeInvalid();
    expect(platformField).toHaveAccessibleDescription(/Укажите ОС и архитектуру/);
  });

  it.each([
    ['legacy report without platform', parseCurrentStatus({ ...savedWireStatus, platform: undefined })],
    ['inconsistent reference and digest', { ...saved, digest: otherDigest }],
    ['tag instead of a pinned report reference', { ...saved, imageReference: `${repository}:stable` }],
    [
      'explicitly rejected report identity',
      {
        ...saved,
        perCheck: {
          config: { check: 'config', coverage: 'image', outcome: 'failed', reason: 'OCI_IDENTITY_REJECTED' },
          vuln: null,
        },
      } satisfies ScanStatus,
    ],
  ] as const)('cannot report a match for a %s', async (_, status) => {
    render(overview(status));
    await userEvent.setup().click(disclosure());
    expect(screen.getByText('Недостаточно данных.', { exact: true })).toBeVisible();
    expect(screen.queryByRole('form', { name: 'Сверка образа' })).not.toBeInTheDocument();
  });

  it('does not offer verification while a scan is running', () => {
    render(overview({ ...saved, state: 'running' }));
    expect(screen.queryByText('Сверить образ', { selector: 'summary' })).not.toBeInTheDocument();
  });
});
