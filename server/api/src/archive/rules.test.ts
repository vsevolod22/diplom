import assert from 'node:assert/strict';
import test from 'node:test';
import type { ArchiveImage, ImageEntry } from './contract.js';
import { defaultPolicy, inspectImage, parsePolicy } from './rules.js';

function file(path: string, mode = 0o644): ImageEntry {
  return { path, mode, size: 12, type: 'file', layer: 0 };
}

function image(overrides: Partial<ArchiveImage> = {}): ArchiveImage {
  return {
    imageId: 'example',
    platform: 'linux/amd64',
    user: '1000:0',
    healthcheck: true,
    layers: [{ size: 512, files: 1, wastedBytes: 0 }],
    entries: [file('bin/app', 0o755)],
    os: { id: 'debian', version: '12' },
    packages: [{ name: 'libc6', version: '2.36', type: 'deb' }],
    ...overrides,
  };
}

test('exactly eight deterministic local checks with no input mutation', () => {
  const source = image();
  const original = structuredClone(source);
  const results = inspectImage(source);
  assert.deepEqual(
    results.map(({ id }) => id),
    ['user', 'packages', 'permissions', 'base', 'secrets', 'healthcheck', 'layers', 'policy'],
  );
  for (const result of results) {
    assert.equal(result.state, 'passed');
    assert.deepEqual(result.findings, []);
    assert.match(result.summary, /[а-яё]/i);
  }
  assert.deepEqual(results, inspectImage(source, parsePolicy({})));
  assert.deepEqual(source, original);
});

test('USER uses numeric image-config semantics and distinguishes literal root from an unresolved name', () => {
  for (const user of ['', '0', '000:1000', 'root', 'root:wheel', '0:app']) {
    const checks = inspectImage(image({ user }));
    assert.equal(checks[0].state, 'findings', user);
    assert.equal(checks[7].state, 'findings', user);
  }
  for (const user of ['app', 'rooted', ' 0', '0:1:2', '4294967296', '123:4294967296', '1000:group']) {
    const checks = inspectImage(image({ user }));
    assert.equal(checks[0].state, 'partial', user);
    assert.equal(checks[7].state, 'partial', user);
  }
  assert.equal(inspectImage(image({ user: '4294967295:0' }))[0].state, 'passed');
});

test('package heuristics are advisory; exact operator bans count separately and take precedence', () => {
  const source = image({
    packages: ['gcc', 'libssl-dev', 'git', 'libc-devel', 'gitlab', '@Team/Tool'].map((name) => ({
      name,
      version: '1',
      type: 'test',
    })),
  });
  const advisory = inspectImage(source);
  assert.equal(advisory[1].state, 'findings');
  assert.match(advisory[1].findings[0].title, /4\./);
  assert.match(advisory[1].findings[0].detail!, /Эвристика/);
  assert.equal(advisory[7].state, 'passed');
  assert.equal(inspectImage(source, parsePolicy({ forbiddenPackages: ['gc'] }))[7].state, 'passed');

  const checks = inspectImage(source, parsePolicy({ forbiddenPackages: ['GIT', '@team/tool'] }));
  assert.match(checks[1].findings[0].title, /2\./);
  assert.match(checks[1].findings[1].title, /3\./);
  assert.equal(checks[7].state, 'findings');
});

test('permissions distinguish links, sticky directories and executable privilege bits', () => {
  const safe: ImageEntry[] = [
    { ...file('tmp', 0o1777), type: 'directory' },
    { ...file('var', 0o2775), type: 'directory' },
    { ...file('link', 0o777), type: 'link' },
    file('data', 0o664),
  ];
  assert.equal(inspectImage(image({ entries: safe }))[2].state, 'passed');
  const entries: ImageEntry[] = [
    ...safe,
    file('bin/a', 0o4755),
    file('bin/b', 0o2755),
    file('etc/c', 0o666),
    { ...file('cache', 0o777), type: 'directory' },
  ];
  const checks = inspectImage(image({ entries }));
  assert.equal(checks[2].findings.length, 2);
  assert.ok(checks[2].findings.every(({ title }) => title.includes('2.')));
  assert.equal(checks[7].state, 'findings');
});

test('OS lookup has explicit family boundaries, no tag, suffix or future-version guesses', () => {
  const policy = parsePolicy({ requireSupportedBase: true });
  for (const [id, version, expected] of [
    ['alpine', '3.9.4', 'findings'],
    ['alpine', '3.21.1', 'findings'],
    ['alpine', '3.22', 'passed'],
    ['Alpine', '3.99', 'partial'],
    ['alpine', '3.2x', 'partial'],
    ['debian', '11', 'findings'],
    ['debian', '12.8', 'passed'],
    ['debian', '12-slim', 'partial'],
    ['ubuntu', '20.04', 'findings'],
    ['ubuntu', '22.04', 'passed'],
    ['ubuntu', '22.10', 'findings'],
    ['ubuntu', '22.4', 'partial'],
    ['centos', '7', 'findings'],
    ['unknown', '1', 'partial'],
    ['debian', 'latest', 'partial'],
  ]) {
    const checks = inspectImage(image({ os: { id, version } }), policy);
    assert.equal(checks[3].state, expected, `${id}:${version}`);
    assert.equal(checks[7].state, expected);
    assert.doesNotMatch(checks[3].summary, /latest|тег/i);
  }
  const missing = inspectImage(image({ os: undefined, imageId: 'debian:11' }));
  assert.equal(missing[3].state, 'partial');
  assert.equal(missing[7].state, 'passed');
});

test('secret indicators are grouped without disclosing paths or values anywhere in the checks', () => {
  const marker = 'DO_NOT_ECHO';
  const entries = [
    ...['.env', '.env.prod', 'id_rsa', '.aws/credentials', '.npmrc', 'server.key', '.docker/config.json'].map(
      (name) => file(`${marker}/${name}`, 0o777),
    ),
    { ...file(`${marker}/.env`), privateKey: true },
    { ...file(`${marker}/other`), privateKey: true },
  ];
  const source = image({
    entries,
    user: marker,
    imageId: marker,
    platform: marker,
    os: { id: marker, version: marker },
    packages: [{ name: marker, version: marker, type: marker }],
  });
  const checks = inspectImage(source, parsePolicy({ forbiddenPackages: [marker] }));
  assert.equal(checks[4].findings.length, 2);
  assert.equal(checks[4].findings[0].severity, 'critical');
  assert.match(checks[4].findings[0].title, /2\./);
  assert.match(checks[4].findings[1].title, /7\./);
  assert.doesNotMatch(JSON.stringify(checks), /do_not_echo|server\.key|\.env|id_rsa|credentials|npmrc/i);
  assert.equal(checks[7].state, 'findings');
  assert.match(checks[7].summary, /Непроверенных требований: 1/);
});

test('secret filename heuristics ignore public material, templates and non-files', () => {
  const entries: ImageEntry[] = [
    file('id_rsa.pub'),
    file('.env.example'),
    file('cert.pem'),
    file('data.env'),
    { ...file('id_rsa'), type: 'directory' },
    { ...file('.env'), type: 'link' },
  ];
  assert.equal(inspectImage(image({ entries }))[4].state, 'passed');
});

test('layer limits are inclusive per layer and across all wasted bytes', () => {
  const source = image({
    layers: [
      { size: 20, files: 1, wastedBytes: 3 },
      { size: 20, files: 1, wastedBytes: 4 },
    ],
  });
  const checks = inspectImage(source, parsePolicy({ maxLayerBytes: 20, maxWastedBytes: 7 }));
  assert.equal(checks[6].state, 'passed');
  assert.match(checks[6].summary, /40 Б.*7 Б/);
  const over = inspectImage(source, parsePolicy({ maxLayerBytes: 19, maxWastedBytes: 6 }));
  assert.equal(over[6].findings.length, 2);
  assert.equal(over[7].state, 'findings');
});

test('disabled policy requirements leave independent checks active', () => {
  const source = image({
    user: '',
    healthcheck: false,
    os: { id: 'ubuntu', version: '18.04' },
    entries: [file('.env', 0o666)],
  });
  const strict = inspectImage(source, parsePolicy({ requireSupportedBase: true }));
  assert.equal(strict[7].findings.length, 5);
  const relaxed = inspectImage(
    source,
    parsePolicy({
      requireNonRoot: false,
      requireHealthcheck: false,
      requireSupportedBase: false,
      forbidUnsafePermissions: false,
      forbidSecretIndicators: false,
    }),
  );
  assert.deepEqual(relaxed.slice(0, 7), strict.slice(0, 7));
  assert.equal(relaxed[5].state, 'findings');
  assert.equal(relaxed[7].state, 'passed');
});

test('missing evidence cannot pass an applicable rule', () => {
  const checks = inspectImage(image({ packages: [], entries: [], layers: [], os: undefined }));
  for (const index of [1, 2, 3, 4, 6, 7]) {
    assert.equal(checks[index].state, 'partial');
  }
  const policy = parsePolicy({ forbiddenPackages: ['git'] });
  assert.equal(inspectImage(image({ packages: [] }), policy)[7].state, 'partial');
});

test('large inputs produce bounded groups while counting the whole inventory', () => {
  const source = image({
    entries: Array(10000).fill(file('.env', 0o4777)),
    packages: Array(10000).fill({ name: 'gcc', type: 'deb', version: '1' }),
    layers: Array(10000).fill({ size: 1024, files: 1, wastedBytes: 1 }),
  });
  const checks = inspectImage(source, parsePolicy({ maxLayerBytes: 10 }));
  assert.ok(Buffer.byteLength(JSON.stringify(checks)) < 8192);
  for (const index of [1, 2, 4, 6]) {
    assert.match(checks[index].findings[0].title, /10000/);
  }
});

test('policy defaults and overrides are immutable, isolated and JSON round-trippable', () => {
  const names = ['C++', 'g++', '@org/pkg'];
  const policy = parsePolicy({ forbiddenPackages: names, maxWastedBytes: 42 });
  names.pop();
  assert.deepEqual(policy.forbiddenPackages, ['c++', 'g++', '@org/pkg']);
  assert.equal(policy.maxWastedBytes, 42);
  assert.deepEqual(parsePolicy(JSON.parse(JSON.stringify(policy))), policy);
  assert.deepEqual(parsePolicy({}), defaultPolicy);
  assert.deepEqual(defaultPolicy.forbiddenPackages, []);
  for (const value of [policy, policy.forbiddenPackages, defaultPolicy, defaultPolicy.forbiddenPackages]) {
    assert.ok(Object.isFrozen(value));
  }
});

test('policy parser rejects non-JSON, unknown keys, coercions, invalid bounds and ambiguous names', () => {
  for (const value of [
    undefined,
    null,
    false,
    1,
    'true',
    [],
    new Date(),
    Object.create({ requireNonRoot: false }),
    JSON.parse('{"__proto__":{}}'),
    { constructor: true },
    { requireHealthCheck: true },
    {
      get requireNonRoot() {
        throw new Error('must not run');
      },
    },
    { requireNonRoot: 'false' },
    { forbidSecretIndicators: 1 },
    { requireSupportedBase: undefined },
    { maxLayerBytes: -1 },
    { maxLayerBytes: 0.1 },
    { maxWastedBytes: '0' },
    { maxWastedBytes: null },
    { maxLayerBytes: Number.MAX_SAFE_INTEGER + 1 },
    { maxLayerBytes: Infinity },
    { maxWastedBytes: NaN },
    ...[
      'git',
      {},
      Array(1),
      [1],
      [null],
      ['git', 'GIT'],
      [''],
      [' git'],
      ['../x'],
      ['a/b'],
      ['*'],
      ['a'.repeat(129)],
      Array.from({ length: 129 }, (_, i) => `pkg${i}`),
    ].map((forbiddenPackages) => ({ forbiddenPackages })),
  ]) {
    assert.throws(() => parsePolicy(value), {
      name: 'TypeError',
      message: 'Некорректная политика проверки архива.',
    });
  }
});
