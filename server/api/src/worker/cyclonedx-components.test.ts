import assert from 'node:assert/strict';
import test from 'node:test';
import { NGINX_SUPPORTED_CANDIDATE, archiveProfileVersion } from '../oci/bounded-image-archive.js';
import { parseImageSbom } from './cyclonedx-components.js';
import { validateArchiveReport } from './archive-result-contract.js';
import { publicBinding, publicBom, publicImage, publicReport } from './public-image-test-fixtures.js';

const image = 'registry-1.docker.io/library/alpine@sha256:' + 'a'.repeat(64);
const report = () => ({
  bomFormat: 'CycloneDX',
  specVersion: '1.6',
  metadata: { component: { type: 'container', name: image, purl: 'untrusted-raw-uri' } },
  components: [
    { type: 'operating-system', name: 'alpine', version: '3.21.3' },
    {
      type: 'library',
      name: 'alpine-baselayout',
      version: '3.6.8-r1',
      purl: 'pkg:apk/alpine/alpine-baselayout@3.6.8-r1?arch=x86_64&distro=3.21.3',
      properties: [{ name: 'raw-secret', value: 'CANARY_SECRET' }],
    },
    {
      type: 'library',
      name: '@org/module',
      version: '1.2.3',
      purl: 'pkg:npm/%40org/module@1.2.3',
      description: 'CANARY_SECRET',
    },
  ],
});

test('bounded CycloneDX parsing retains only package identities from the pinned image', () => {
  const parsed = parseImageSbom(report(), image, 'linux/amd64');
  assert.deepEqual(parsed, {
    image,
    platform: 'linux/amd64',
    os: { name: 'alpine', version: '3.21.3' },
    components: [
      { ecosystem: 'apk', name: 'alpine-baselayout', version: '3.6.8-r1' },
      { ecosystem: 'npm', name: '@org/module', version: '1.2.3' },
    ],
  });
  assert.ok(!JSON.stringify(parsed).includes('CANARY_SECRET'));
  assert.ok(!JSON.stringify(parsed).includes('untrusted-raw-uri'));
});

test('rejects forged image, incomplete output and unbounded package lists', () => {
  assert.throws(() => parseImageSbom(report(), image.replace('a', 'b'), 'linux/amd64'));
  assert.throws(() => parseImageSbom(report(), image, 'linux/arm64'));
  assert.throws(() => parseImageSbom({ ...report(), components: [] }, image, 'linux/amd64'));
  assert.throws(() =>
    parseImageSbom(
      { ...report(), components: Array(1001).fill(report().components[1]) },
      image,
      'linux/amd64',
    ),
  );
  assert.throws(() =>
    parseImageSbom(
      { ...report(), metadata: { component: { type: 'container', name: 'evil/image' } } },
      image,
      'linux/amd64',
    ),
  );
  assert.throws(() =>
    parseImageSbom({ ...report(), components: [report().components[0]] }, image, 'linux/amd64'),
  );
});

test('rejects package identity mismatches and untrusted names', () => {
  const base = report();
  const replace = (changes: Record<string, string>) => ({
    ...base,
    components: [base.components[0], { ...base.components[1], ...changes }],
  });
  assert.throws(() =>
    parseImageSbom(replace({ purl: 'pkg:apk/alpine/alpine-baselayout@3.6.8-r1' }), image, 'linux/amd64'),
  );
  assert.throws(() => parseImageSbom(replace({ name: 'different' }), image, 'linux/amd64'));
  assert.throws(() => parseImageSbom(replace({ version: '999' }), image, 'linux/amd64'));
  assert.throws(() => parseImageSbom(replace({ name: 'CANARY_SECRET' }), image, 'linux/amd64'));
  assert.throws(() =>
    parseImageSbom(replace({ purl: 'pkg:apk/other/alpine-baselayout@3.6.8-r1' }), image, 'linux/amd64'),
  );
  assert.throws(() =>
    parseImageSbom(
      replace({ purl: 'pkg:apk/alpine/alpine-baselayout@3.6.8-r1?arch=x' }),
      image,
      'linux/amd64',
    ),
  );
  assert.throws(() =>
    parseImageSbom(
      replace({ purl: 'pkg:apk/alpine/alpine-baselayout@3.6.8-r1?arch=x86_64&distro=3.22.0' }),
      image,
      'linux/amd64',
    ),
  );
  assert.throws(() =>
    parseImageSbom(
      replace({ purl: 'pkg:apk/alpine/alpine-baselayout@3.6.8-r1?arch=x86_64&distro=3.21.3&secret=raw' }),
      image,
      'linux/amd64',
    ),
  );
  assert.equal(
    parseImageSbom(
      replace({ purl: 'pkg:apk/alpine/alpine-baselayout@3.6.8-r1?arch=x86_64&distro=3.21.3' }),
      image,
      'linux/amd64',
    ).components[0].name,
    'alpine-baselayout',
  );
  assert.throws(() =>
    parseImageSbom(replace({ purl: 'pkg:apk/alpine/alpine-baselayout@%ZZ' }), image, 'linux/amd64'),
  );
});

test('rejects unrecognized ecosystems, unsafe names and conflicting OS identity', () => {
  const base = report();
  assert.throws(() =>
    parseImageSbom(
      {
        ...base,
        components: [
          ...base.components,
          { type: 'library', name: 'name', version: '1', purl: 'pkg:generic/name@1' },
        ],
      },
      image,
      'linux/amd64',
    ),
  );
  assert.throws(() =>
    parseImageSbom(
      {
        ...base,
        components: [
          ...base.components,
          { type: 'library', name: 'secret=value', version: '1', purl: 'pkg:apk/name@1' },
        ],
      },
      image,
      'linux/amd64',
    ),
  );
  assert.throws(() =>
    parseImageSbom(
      {
        ...base,
        components: [...base.components, { type: 'operating-system', name: 'alpine', version: '3.21.3' }],
      },
      image,
      'linux/amd64',
    ),
  );
});

const rootRef = '/private/CANARY-image';
const osRef = '/private/CANARY-os';
const pkgRef = '/private/CANARY-pkg';
const npmRef = '/private/CANARY-npm';
const parsePublic = (value: unknown) => parseImageSbom(value, publicImage, 'linux/amd64', publicBinding);

function referencedBom() {
  const base = publicBom();
  const [library, os] = base.components as Array<Record<string, unknown>>;

  return {
    ...base,
    metadata: { component: { ...base.metadata.component, 'bom-ref': rootRef } },
    components: [
      { ...library, 'bom-ref': pkgRef },
      { ...os, 'bom-ref': osRef },
      {
        type: 'library',
        group: '@org',
        name: 'module',
        version: '1.2.3',
        purl: 'pkg:npm/%40org/module@1.2.3',
        'bom-ref': npmRef,
        properties: [{ name: 'path', value: '/private/CANARY-property' }],
      },
    ],
  };
}

test('public graph keeps explicit directed edges and cycles, in exact normalized row order, without raw scanner data', () => {
  const base = referencedBom();
  const otherVersionRef = '/private/CANARY-npm-other-version';
  const bom = {
    ...base,
    components: [
      ...base.components,
      {
        ...base.components[2],
        'bom-ref': otherVersionRef,
        version: '2.0.0',
        purl: 'pkg:npm/%40org/module@2.0.0',
      },
    ],
  };
  const sbom = parsePublic({
    ...bom,
    dependencies: [
      { ref: npmRef, dependsOn: [pkgRef] },
      { ref: pkgRef, dependsOn: [npmRef] },
      { ref: rootRef, dependsOn: [otherVersionRef, osRef] },
      { ref: osRef, dependsOn: [pkgRef] },
    ],
  });
  assert.deepEqual(sbom, {
    ...parsePublic(bom),
    dependencyGraph: {
      version: 1,
      edges: [
        [-2, 0],
        [-1, -2],
        [-1, 2],
        [0, 1],
        [1, 0],
      ],
    },
  });
  assert.deepEqual(
    sbom.components.map((row) => [row.name, row.version]),
    [
      ['libc6', '2.36-9'],
      ['@org/module', '1.2.3'],
      ['@org/module', '2.0.0'],
    ],
  );
  for (const raw of ['CANARY', 'bom-ref', 'properties', 'dependsOn', 'pkg:deb/', publicBinding.archivePath]) {
    assert.equal(JSON.stringify(sbom).includes(raw), false);
  }
});

test('only explicit top-level dependencies produce edges; ref-only rows do not add edges', () => {
  const base = referencedBom();
  const edge = { ref: rootRef, dependsOn: [pkgRef] };
  const otherFields = {
    ...base,
    metadata: { ...base.metadata, dependencies: [edge] },
    components: [{ ...base.components[0], dependencies: [edge] }, ...base.components.slice(1)],
  };
  assert.deepEqual(parsePublic(otherFields), parsePublic(base));
  assert.equal(parsePublic({ ...base, dependencies: [] }).dependencyGraph, undefined);
  assert.equal(
    parsePublic({ ...base, dependencies: [{ ref: rootRef, dependsOn: [] }, { ref: pkgRef }] })
      .dependencyGraph,
    undefined,
  );
  assert.deepEqual(parsePublic({ ...otherFields, dependencies: [edge, { ref: pkgRef }] }).dependencyGraph, {
    version: 1,
    edges: [[-1, 0]],
  });
});

test('malformed, duplicate, unresolved, self and incoming-root edges omit the entire graph, not the SBOM', () => {
  const base = referencedBom();
  const validRow = { ref: rootRef, dependsOn: [pkgRef] };
  const noGraph = parsePublic(base);
  for (const invalidRow of [
    null,
    {},
    { ref: 0 },
    { ref: rootRef },
    { ref: 'missing' },
    { ref: osRef, dependsOn: ['missing'] },
    { ref: osRef, dependsOn: [null] },
    { ref: osRef, dependsOn: ['pkg:deb/debian/libc6@2.36-9'] },
    { ref: osRef, dependsOn: npmRef },
    { ref: osRef, dependsOn: [rootRef] },
    { ref: pkgRef, dependsOn: [pkgRef] },
    { ref: osRef, dependsOn: [pkgRef, pkgRef] },
    { ref: osRef, dependsOn: Array(1) },
  ]) {
    assert.deepEqual(parsePublic({ ...base, dependencies: [validRow, invalidRow] }), noGraph);
  }
  const sparseDependencies: { ref: string; dependsOn?: string[] }[] = [validRow];
  sparseDependencies[2] = { ref: pkgRef };
  for (const dependencies of [null, {}, sparseDependencies]) {
    assert.deepEqual(parsePublic({ ...base, dependencies }), noGraph);
  }
  assert.deepEqual(
    parsePublic({
      ...base,
      dependencies: [validRow],
      components: [
        ...base.components,
        { ...base.components[0], 'bom-ref': '/duplicate/normalized-identity' },
      ],
    }),
    noGraph,
  );
  assert.deepEqual(
    parsePublic({
      ...base,
      dependencies: [validRow],
      metadata: {
        component: {
          ...base.metadata.component,
          components: [{ type: 'application', 'bom-ref': pkgRef }],
        },
      },
    }),
    noGraph,
  );
  for (const ref of [rootRef, osRef, pkgRef, null, '']) {
    assert.deepEqual(
      parsePublic({
        ...base,
        dependencies: [validRow],
        components: [...base.components.slice(0, 2), { ...base.components[2], 'bom-ref': ref }],
      }),
      noGraph,
    );
  }
});

test('public graph enforces edge and dependency-row caps without clipping or reordering the inventory', () => {
  const base = referencedBom();
  const packages = Array.from({ length: 999 }, (_, i) => ({
    type: 'library',
    name: `pkg${i}`,
    version: '1',
    purl: `pkg:npm/pkg${i}@1`,
    'bom-ref': `pkg-${i}`,
  }));
  const bom = { ...base, components: [base.components[1], ...packages] };
  const targets = packages
    .slice(3)
    .reverse()
    .map((row) => row['bom-ref']);
  const sources = [rootRef, osRef, 'pkg-0', 'pkg-1', 'pkg-2'];
  const dependencies = [
    ...sources.map((ref, index) => ({ ref, dependsOn: index < 4 ? targets : targets.slice(0, 112) })),
    ...targets.map((ref) => ({ ref })),
  ];
  assert.equal(dependencies.length, 1001);
  const capped = parsePublic({ ...bom, dependencies });
  assert.equal(capped.dependencyGraph?.edges.length, 4096);
  assert.deepEqual(
    capped.dependencyGraph?.edges.slice(0, 10),
    [3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((to) => [-2, to]),
  );
  assert.deepEqual(capped.components, parsePublic(bom).components);
  assert.deepEqual(
    parsePublic({ ...bom, dependencies: [...dependencies, { ref: 'overflow' }] }),
    parsePublic(bom),
  );
  const excessEdge = { ref: 'pkg-2', dependsOn: targets.slice(0, 113) };
  assert.deepEqual(
    parsePublic({
      ...bom,
      dependencies: [...dependencies.slice(0, 4), excessEdge, ...dependencies.slice(5)],
    }),
    parsePublic(bom),
  );
});

test('only recognized public bindings can retain a graph; legacy SBOM parsing is unchanged', () => {
  const base = report();
  const raw = {
    ...base,
    metadata: { component: { ...base.metadata.component, 'bom-ref': rootRef } },
    components: base.components.map((row, index) => ({
      ...row,
      'bom-ref': index === 0 ? osRef : `${pkgRef}-${index}`,
    })),
    dependencies: [
      { ref: rootRef, dependsOn: [osRef] },
      { ref: osRef, dependsOn: [`${pkgRef}-1`] },
    ],
  };
  assert.deepEqual(parseImageSbom(raw, image, 'linux/amd64'), parseImageSbom(base, image, 'linux/amd64'));
  const target = NGINX_SUPPORTED_CANDIDATE;
  const legacyReceipt = {
    ...publicBinding.receipt,
    ...target,
    profileVersion: archiveProfileVersion(target),
    resourcePolicyVersion: 'nginx-archive-resources-v1',
    checksVersion: 'trivy-0.69.3-archive-v1',
  };
  const legacyBinding = { ...publicBinding, receipt: legacyReceipt };
  const boundRaw = {
    ...raw,
    metadata: {
      component: {
        ...raw.metadata.component,
        name: legacyBinding.archivePath,
        properties: [
          { name: 'aquasecurity:trivy:ImageID', value: target.configDigest },
          ...legacyReceipt.diffIds.map((value) => ({ name: 'aquasecurity:trivy:DiffID', value })),
        ],
      },
    },
  };
  const legacySbom = parseImageSbom(
    boundRaw,
    `${target.registry}/${target.repository}@${target.digest}`,
    'linux/amd64',
    legacyBinding,
  );
  assert.equal(legacySbom.dependencyGraph, undefined);
  const archive = publicReport();
  delete archive.secret;
  const legacyReport = {
    ...archive,
    receipt: legacyReceipt,
    sbom: { outcome: 'checked' as const, sbom: legacySbom },
  };
  validateArchiveReport(legacyReport, ['sbom']);
  assert.throws(
    () =>
      validateArchiveReport(
        {
          ...legacyReport,
          sbom: {
            outcome: 'checked',
            sbom: {
              ...legacySbom,
              dependencyGraph: { version: 1, edges: [[-1, -2]] },
            },
          },
        },
        ['sbom'],
      ),
    /Invalid archive result/,
  );
  assert.throws(() =>
    parseImageSbom(referencedBom(), publicImage, 'linux/amd64', {
      ...publicBinding,
      receipt: { ...publicBinding.receipt, checksVersion: 'unrecognized' },
    }),
  );
});
