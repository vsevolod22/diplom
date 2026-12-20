// Short independent representation-only gate. No coordinator, engine or live state.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import ts from 'typescript';
import { ROOT } from './deploy-compensate-af1327-keeper-fixture.mjs';
import {
  CURRENT_ROLES,
  STRICT_ROLES,
  sha,
  role,
  installHistoricalEndpointMetadata,
  changeFourCurrentRuntimeEndpoints,
} from './deploy-compensate-af1327-runtime-endpoint-fixture.mjs';
import { deploymentAuthority } from './deploy-authority.mjs';
import { PROJECT, LABEL } from './public-image-stand.mjs';
import { EXACT_FORWARD_AF1327 as INCIDENT } from './deploy-forward-af1327.mjs';
import {
  qualifyAf1327CurrentRuntimeAuthority,
  AF1327_CURRENT_RUNTIME_ROLES,
} from './deploy-compensate-af1327-export-continuation.mjs';

const routePath = join(ROOT, 'scripts/deploy-compensate-af1327-export-continuation.mjs');
const acceptedPath = join(
  ROOT,
  'test-results/completion20261111-compensation-af1327-runtime-endpoint-tests/final-frozen-continuation.mjs',
);
const currentSource = fs.readFileSync(routePath, 'utf8'),
  acceptedSource = fs.readFileSync(acceptedPath, 'utf8');
assert.equal(sha(acceptedSource), '7a73b301a1c02cccaa10ef3f79ef6fa597d38b96c070a8dc9084cffd3a008081');
const roles = [...CURRENT_ROLES, ...STRICT_ROLES],
  fields = ['Dns', 'DnsOptions', 'DnsSearch'];
const directions = [
  ['null-to-empty', null, []],
  ['empty-to-null', [], null],
];

function sourcePart(source, name, kind) {
  const tree = ts.createSourceFile(
      'actual-production.mjs',
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.JS,
    ),
    found = [];
  const visit = (node) => {
    if (kind === 'function' && ts.isFunctionDeclaration(node) && node.name?.text === name) {
      found.push(node.getText(tree));
    }

    if (
      kind === 'variable' &&
      ts.isVariableDeclaration(node) &&
      node.name.getText(tree) === name &&
      (name !== 'backup' || ts.isArrowFunction(node.initializer))
    ) {
      found.push(node.initializer.getText(tree));
    }

    if (kind === 'method' && ts.isMethodDeclaration(node) && node.name.getText(tree) === name) {
      found.push(node.getText(tree));
    }

    if (kind === 'repeat-guard' && ts.isIfStatement(node) && node.expression.getText(tree) === 'peers') {
      found.push(node.thenStatement.getText(tree));
    }

    ts.forEachChild(node, visit);
  };
  visit(tree);
  assert.equal(found.length, 1, kind + ' ' + name + ' has exactly one actual declaration');

  return found[0];
}

// Reuse ONLY the frozen accepted test's non-registering data constructor, not its tests.
// Function() uses this realm's Object prototype, required by the real authority serializer.
const endpointTest = fs.readFileSync(
  join(ROOT, 'scripts/deploy-compensate-af1327-runtime-endpoints.test.mjs'),
  'utf8',
);
assert.equal(sha(endpointTest), 'ff7ecf0e85f3a2176af2b2d93da3c4052a9771c158b054f327bf30cdd76d3f73');
const rawDigests = Function('sha', 'return ' + sourcePart(endpointTest, 'rawDigests', 'variable') + ';')(sha);
const dependencies = {
  CURRENT_ROLES,
  STRICT_ROLES,
  sha,
  role,
  installHistoricalEndpointMetadata,
  changeFourCurrentRuntimeEndpoints,
  deploymentAuthority,
  PROJECT,
  LABEL,
  INCIDENT,
  structuredClone,
  rawDigests,
};
const typedEndpointFixture = Function(
  ...Object.keys(dependencies),
  'return (' + sourcePart(endpointTest, 'typedEndpointFixture', 'function') + ');',
)(...Object.values(dependencies));

function fixture({ changedRuntime = true } = {}) {
  const value = typedEndpointFixture();

  if (!changedRuntime) {
    value.f.containers = Object.values(structuredClone(value.changed.historical));
    value.f.networks = structuredClone(value.changed.networksBefore);
    value.options.containers = value.f.containers;
  }

  for (const c of value.f.containers) {
    for (const field of fields) {
      c.HostConfig[field] = [];
    }
  }
  for (const c of value.options.historical.containers) {
    for (const field of fields) {
      c.HostConfig[field] = [];
    }
  }
  project(value);

  return value;
}

function project(value) {
  value.options.current = deploymentAuthority({
    containers: value.f.containers,
    networks: value.f.networks,
    volumes: [],
  });
}

function pair(value, name) {
  return {
    historical: value.options.historical.containers.find((c) => c.role === name),
    current: value.f.containers.find((c) => role(c) === name),
  };
}

function setPair(value, name, field, before, after) {
  const p = pair(value, name);
  p.historical.HostConfig[field] = structuredClone(before);
  p.current.HostConfig[field] = structuredClone(after);
}

const refusal = (error) =>
  /^EXPORT_CONTINUATION_RUNTIME_/.test(error.message) || error.message === 'DEPLOY_AUTHORITY_INVALID';
function qualify(value) {
  project(value);

  return qualifyAf1327CurrentRuntimeAuthority(value.options);
}

// Execute the EXACT production repeat-observation block with its real control/process
// expressions and need() function. No initial historical projector enters this closure.
const repeatedBlock = sourcePart(currentSource, 'peers', 'repeat-guard');
const repeatedGuard = Function(
  'equal',
  'AF1327_CURRENT_RUNTIME_ROLES',
  'const errors=new WeakMap();\n' +
    sourcePart(currentSource, 'need', 'function') +
    '\nconst control=' +
    sourcePart(currentSource, 'control', 'variable') +
    ';\nconst processState=' +
    sourcePart(currentSource, 'processState', 'variable') +
    ';\nreturn function(c,peers,name,ackCurrentRuntimeAuthority,starting=null)' +
    repeatedBlock +
    ';',
)(isDeepStrictEqual, AF1327_CURRENT_RUNTIME_ROLES);

test('reuse accepted41 execute physical helpers endpoint validators and exact raw repeat-control guard unchanged', (t) => {
  const parts = [];
  for (const [kind, names] of [
    [
      'function',
      [
        'readAf1327PhysicalStores',
        'captureAf1327PhysicalBaseline',
        'runAf1327ReadBatch',
        'validateAf1327RuntimeNetworkBindings',
        'qualifyAf1327RuntimeEndpoints',
        'runtimeNetworkControls',
        'runtimeNetworkRowControls',
      ],
    ],
    [
      'variable',
      [
        'AF1327_PHYSICAL_PROOF_PROGRAM',
        'AF1327_PHYSICAL_STORE_BYTES',
        'backup',
        'captures',
        'control',
        'processState',
      ],
    ],
    ['method', ['execute']],
    ['repeat-guard', ['peers']],
  ]) {
    for (const name of names) {
      const actual = sourcePart(currentSource, name, kind);
      assert.equal(
        actual,
        sourcePart(acceptedSource, name, kind),
        name + ' changed: accepted41/58 predicate reuse is invalid',
      );
      parts.push({ kind, name, sha256: sha(actual) });
    }
  }
  t.diagnostic(
    JSON.stringify({
      kind: 'representation-only-reuse',
      acceptedSourceSha256: sha(acceptedSource),
      currentSourceSha256: sha(currentSource),
      parts,
      actualCoordinatorRerun: false,
      repeatGuardExecution:
        'verbatim production AST block, real need/control/process expressions; unit data only',
    }),
  );
});

test('all eight roles accept both null-empty directions on each DNS field only with exact transition provenance', async (t) => {
  for (const name of roles) {
    for (const field of fields) {
      for (const [direction, before, after] of directions) {
        await t.test(name + ' ' + field + ' ' + direction, () => {
          const value = fixture();
          setPair(value, name, field, before, after);
          project(value);
          const untouched = structuredClone(value.options),
            authority = qualifyAf1327CurrentRuntimeAuthority(value.options);
          assert.deepEqual(authority.neutralRepresentationTransitions, [
            {
              role: name,
              field: 'HostConfig.' + field,
              oldShape: before === null ? 'null' : 'empty-array',
              newShape: after === null ? 'null' : 'empty-array',
            },
          ]);
          assert.equal(authority.mode, 'new-current-runtime');
          assert.equal(authority.version, 2);
          assert.equal(authority.historicalRuntimeContinuity, 'unverified');
          assert.deepEqual(
            value.options,
            untouched,
            'historical and current raw objects never normalized in place',
          );
          assert.deepEqual(
            value.options.current.containers.find((c) => c.role === name).HostConfig[field],
            after,
            'actual current authority keeps raw representation',
          );
          assert.equal(authority.endpointMappings.containers.length, 4);
          assert.equal(authority.endpointMappings.networks.length, 7);
        });
      }
    }
  }
});

test('actual packet reports only API-web six transitions while six other roles stay empty-array and all current bytes stay raw', () => {
  const value = fixture();
  for (const name of ['api', 'web']) {
    for (const field of fields) {
      setPair(value, name, field, null, []);
    }
  }
  project(value);
  const historical = structuredClone(value.options.historical),
    current = structuredClone(value.options.current),
    result = qualifyAf1327CurrentRuntimeAuthority(value.options);
  assert.deepEqual(
    result.neutralRepresentationTransitions,
    ['api', 'web'].flatMap((name) =>
      fields.map((field) => ({
        role: name,
        field: 'HostConfig.' + field,
        oldShape: 'null',
        newShape: 'empty-array',
      })),
    ),
  );
  assert.deepEqual(value.options.historical, historical);
  assert.deepEqual(value.options.current, current);
  assert.equal(result.epochs.length, 4);
  assert.equal(result.endpointMappings.networks.length, 7);
  for (const name of roles.filter((name) => !['api', 'web'].includes(name))) {
    for (const field of fields) {
      assert.deepEqual(pair(value, name).historical.HostConfig[field], []);
      assert.deepEqual(pair(value, name).current.HostConfig[field], []);
    }
  }
});

test('unchanged null and unchanged empty produce no transition on all eight roles', () => {
  for (const representation of [null, []]) {
    const value = fixture();
    for (const name of roles) {
      for (const field of fields) {
        setPair(value, name, field, representation, representation);
      }
    }
    const result = qualify(value);
    assert.deepEqual(result.neutralRepresentationTransitions, []);
  }
});

test('missing historical or current DNS field cannot impersonate null-empty on any role', async (t) => {
  for (const name of roles) {
    for (const field of fields) {
      for (const missing of ['historical', 'current']) {
        await t.test(name + ' ' + field + ' missing ' + missing, () => {
          const value = fixture();
          delete pair(value, name)[missing].HostConfig[field];
          assert.throws(() => qualify(value), {
            message: 'EXPORT_CONTINUATION_RUNTIME_DNS_REPRESENTATION_DRIFT',
          });
        });
      }
    }
  }
});

test('nonempty values remain refused by actual serializer plus qualifier in both directions on every role', async (t) => {
  for (const name of roles) {
    for (const field of fields) {
      for (const direction of ['nonempty-to-empty', 'empty-to-nonempty']) {
        await t.test(name + ' ' + field + ' ' + direction, () => {
          const value = fixture();
          setPair(
            value,
            name,
            field,
            direction.startsWith('nonempty') ? ['unapproved-nonneutral'] : [],
            direction.startsWith('empty') ? ['unapproved-nonneutral'] : [],
          );
          assert.throws(
            () => qualify(value),
            refusal,
            'neither historical nor current nonempty values are representation equivalence',
          );
        });
      }
    }
  }
});

test('unknown neutral controls cannot borrow DNS equivalence on any role', async (t) => {
  for (const name of roles) {
    for (const field of ['UnreviewedDnsSetting', 'ReadonlyPaths']) {
      for (const [direction, before, after] of directions) {
        await t.test(name + ' ' + field + ' ' + direction, () => {
          const value = fixture();
          setPair(value, name, field, before, after);
          assert.throws(() => qualify(value), refusal);
        });
      }
    }
  }
});

test('without acknowledgement neutral representation alone refuses with identical process and network state', async (t) => {
  for (const name of roles) {
    for (const field of fields) {
      for (const [direction, before, after] of directions) {
        for (const acknowledged of [undefined, false]) {
          await t.test(name + ' ' + field + ' ' + direction + ' ack=' + String(acknowledged), () => {
            const value = fixture({ changedRuntime: false });
            value.options.acknowledged = acknowledged;
            setPair(value, name, field, before, after);
            project(value);
            const old = structuredClone(value.options.historical),
              current = structuredClone(value.options.current);
            old.containers.find((c) => c.role === name).HostConfig[field] = structuredClone(after);
            assert.deepEqual(
              old,
              current,
              'only the DNS raw representation differs; no epoch/endpoint rejection analogue',
            );
            assert.throws(() => qualifyAf1327CurrentRuntimeAuthority(value.options), refusal);
          });
        }
      }
    }
  }
});

test('subsequent null-empty raw-control drift rejects exact production repeat guard for all roles fields and directions', async (t) => {
  for (const name of roles) {
    for (const field of fields) {
      for (const [direction, before, after] of directions) {
        await t.test(name + ' ' + field + ' ' + direction, () => {
          const value = fixture(),
            p = pair(value, name);
          p.current.HostConfig[field] = structuredClone(before);
          const adopted = structuredClone(p.current),
            peers = new Map([[name, adopted]]),
            unchanged = structuredClone(adopted);
          repeatedGuard(unchanged, peers, name, true);
          unchanged.HostConfig[field] = structuredClone(after);
          assert.throws(
            () => repeatedGuard(unchanged, peers, name, true),
            { message: 'COMPENSATION_CONTROL_DRIFT' },
            'initial historical equivalence must not normalize repeat observations',
          );
          assert.deepEqual(peers.get(name), adopted, 'pinned raw controls never relearn');
        });
      }
    }
  }
});
