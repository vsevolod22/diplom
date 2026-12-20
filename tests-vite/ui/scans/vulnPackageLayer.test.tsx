import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { VulnAdvisoryCard } from '@/features/scans/report/advisory';
import { parseScanDependencies } from '@/shared/api/scans/scanDependencies';
import type { VulnFinding } from '@/shared/api/scans/scanTransport';
import { parseImageSbom } from '../../../server/api/src/worker/cyclonedx-components';
import {
  publicBinding,
  publicBom,
  publicImage,
  publicRaw,
} from '../../../server/api/src/worker/public-image-test-fixtures';
import { parseVulnFindings } from '../../../server/api/src/worker/vuln-findings';

const unavailable = 'Не сохранён в этом отчёте.';
const historicalFinding: VulnFinding = {
  findingId: 'historical-finding',
  cveId: 'CVE-2026-1234',
  ecosystem: 'apk',
  packageName: 'busybox',
  installedVersion: '1.2',
  severity: 'LOW',
  fixedVersion: null,
};

function openFindingDetails() {
  return screen.getByRole('button', { name: 'Подробности находки' });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('discloses the missing layer on a historical finding without requesting data', async () => {
  const user = userEvent.setup();
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected request'));
  render(
    <ul>
      <VulnAdvisoryCard finding={historicalFinding} />
    </ul>,
  );

  expect(screen.queryByText(unavailable)).not.toBeInTheDocument();
  await user.click(openFindingDetails());
  const dialog = screen.getByRole('dialog', { name: /Подробности находки/ });
  expect(within(dialog).getByText('Слой пакета', { selector: 'h4' })).toBeVisible();
  expect(within(dialog).getByText(unavailable)).toBeVisible();
  await user.click(within(dialog).getByRole('button', { name: 'Закрыть подробности' }));
  expect(screen.queryByText(unavailable)).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});

it('does not infer the layer from a bound archive and a confirmed SBOM dependency path', async () => {
  const user = userEvent.setup();
  const raw = publicRaw();
  raw.Results = [
    {
      Class: 'os-pkgs',
      Type: 'debian',
      Target: 'debian inventory',
      Packages: [{ Name: 'libc6', Version: '2.36-9' }],
      Vulnerabilities: [
        {
          VulnerabilityID: 'CVE-2026-1234',
          PkgName: 'libc6',
          InstalledVersion: '2.36-9',
          Severity: 'HIGH',
        },
      ],
    },
  ];
  const [{ findingId, cveId, ecosystem, packageName, installedVersion, severity, fixedVersion }] =
    parseVulnFindings(raw, publicImage, 'linux/amd64', publicBinding);
  const finding: VulnFinding = {
    findingId,
    cveId,
    ecosystem,
    packageName,
    installedVersion,
    severity,
    fixedVersion,
  };
  const bom = publicBom();
  const sbom = parseImageSbom(
    {
      ...bom,
      metadata: { component: { ...bom.metadata.component, 'bom-ref': 'image' } },
      components: [{ ...(bom.components[0] as object), 'bom-ref': 'libc6' }, bom.components[1]],
      dependencies: [{ ref: 'image', dependsOn: ['libc6'] }],
    },
    publicImage,
    'linux/amd64',
    publicBinding,
  );
  expect(sbom.dependencyGraph).toEqual({ version: 1, edges: [[-1, 0]] });
  const scanId = 'synthetic-package-layer';
  const graph = parseScanDependencies(
    {
      outcome: 'available',
      scanId,
      image: sbom.image,
      platform: sbom.platform,
      os: sbom.os,
      components: sbom.components,
      dependencyGraph: sbom.dependencyGraph,
    },
    scanId,
  );
  const read = vi.fn().mockResolvedValue(graph);
  const client = new QueryClient();
  const view = render(
    <QueryClientProvider client={client}>
      <ul>
        <VulnAdvisoryCard
          finding={finding}
          dependencySource={{
            status: {
              scanId,
              state: 'completed',
              imageReference: publicImage,
              platform: sbom.platform,
              digest: publicBinding.receipt.digest,
            },
            read,
            queryKey: ['package-layer-test', scanId],
            isCurrent: () => true,
          }}
        />
      </ul>
    </QueryClientProvider>,
  );
  try {
    await user.click(openFindingDetails());
    const dialog = screen.getByRole('dialog', { name: /Подробности находки/ });
    expect(within(dialog).getByText(unavailable)).toBeVisible();
    expect(read).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Закрыть подробности' }));

    await user.click(screen.getByRole('button', { name: /^Путь зависимости:/ }));
    expect(await screen.findByRole('list', { name: 'Подтверждённый путь зависимостей' })).toBeVisible();
    await user.click(openFindingDetails());
    const reopened = screen.getByRole('dialog', { name: /Подробности находки/ });
    expect(within(reopened).getByText(unavailable)).toBeVisible();
    for (const id of [...publicBinding.receipt.layerDigests, ...publicBinding.receipt.diffIds]) {
      expect(reopened).not.toHaveTextContent(id);
    }
  } finally {
    view.unmount();
    client.clear();
  }
});
