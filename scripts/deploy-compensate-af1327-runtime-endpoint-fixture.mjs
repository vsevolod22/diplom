// New offline fixture only. Historical topology is seeded BEFORE genuine incident creation.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { ROOT, MIB } from './deploy-compensate-af1327-keeper-fixture.mjs';

export const CURRENT_ROLES = ['worker', 'egress', 'llm-egress', 'openai-egress'];
export const STRICT_ROLES = ['api', 'web', 'auth-volume-init', 'scan-volume-init'];
export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const role = (c) => c.Config.Labels['com.docker.compose.service'];
const names = [...CURRENT_ROLES, ...STRICT_ROLES];
function once(source, before, after) {
  assert.equal(source.split(before).length, 2, 'frozen fixture boundary ' + before.slice(0, 100));

  return source.replace(before, after);
}

export function installHistoricalEndpointMetadata(f) {
  assert.equal(Array.isArray(f.containers), true);
  assert.equal(Array.isArray(f.networks), true);
  const sorted = [...f.networks].sort((a, b) => a.Name.localeCompare(b.Name));
  for (const [index, network] of sorted.entries()) {
    Object.assign(network, {
      Scope: 'local',
      Attachable: false,
      Ingress: false,
      EnableIPv6: false,
      IPAM: {
        Driver: 'default',
        Options: null,
        Config: [{ Subnet: '172.25.' + (40 + index) + '.0/24', Gateway: '172.25.' + (40 + index) + '.1' }],
      },
    });
  }
  const seed = (c) => {
    if (!names.includes(role(c))) {
      return;
    }

    const sandbox = sha('historical sandbox/' + c.Id);
    c.NetworkSettings.SandboxID ??= sandbox;
    c.NetworkSettings.SandboxKey ??= '/var/run/docker/netns/' + sandbox.slice(0, 12);
    for (const [name, endpoint] of Object.entries(c.NetworkSettings.Networks)) {
      const network = sorted.find((n) => n.Name === name);

      if (!network) {
        continue;
      }

      if (endpoint.EndpointID && endpoint.Gateway) {
        continue;
      }

      const index = sorted.indexOf(network),
        host = 10 + names.indexOf(role(c)),
        ip = '172.25.' + (40 + index) + '.' + host;
      Object.assign(endpoint, {
        IPAMConfig: null,
        Links: null,
        Aliases: endpoint.Aliases ?? null,
        DriverOpts: null,
        GwPriority: 0,
        NetworkID: network.Id,
        EndpointID: sha(c.Id + '/' + name),
        MacAddress:
          '02:42:19:' + String(40 + index).padStart(2, '0') + ':00:' + host.toString(16).padStart(2, '0'),
        Gateway: network.IPAM.Config[0].Gateway,
        IPAddress: ip,
        IPPrefixLen: 24,
        IPv6Gateway: '',
        GlobalIPv6Address: '',
        GlobalIPv6PrefixLen: 0,
        DNSNames: [c.Name.slice(1), c.Id.slice(0, 12)],
      });
    }
  };
  // Preserve existing endpoint bytes across lifecycle observations. No current endpoint
  // is regenerated/relearned; network-inspect rows derive from those exact raw fields.
  f.attachments = () => {
    for (const c of f.containers) {
      seed(c);
    }
    for (const network of f.networks) {
      network.Containers = {};
      for (const c of f.containers.filter(
        (c) => c.State.Running && Object.hasOwn(c.NetworkSettings.Networks, network.Name),
      )) {
        const e = c.NetworkSettings.Networks[network.Name];
        network.Containers[c.Id] = {
          Name: c.Name.slice(1),
          EndpointID: e.EndpointID,
          MacAddress: e.MacAddress,
          IPv4Address: e.IPAddress + '/' + e.IPPrefixLen,
          IPv6Address: '',
        };
      }
    }
  };
  f.attachments();

  return f;
}

export function patchEndpointFixtureMetadata(source) {
  source =
    'import {installHistoricalEndpointMetadata} from ' + JSON.stringify(import.meta.url) + ';\n' + source;

  return once(
    source,
    "    f.attachments();write(join(f.stand,'compose.images.json')",
    "    installHistoricalEndpointMetadata(f);f.attachments();write(join(f.stand,'compose.images.json')",
  );
}

export function changeFourCurrentRuntimeEndpoints(f) {
  const containers = typeof f.containers === 'function' ? f.containers() : f.containers;
  const historical = Object.fromEntries(containers.map((c) => [role(c), structuredClone(c)])),
    networksBefore = structuredClone(f.networks);
  for (const [index, name] of CURRENT_ROLES.entries()) {
    const c = containers.find((c) => role(c) === name);
    assert.ok(c);
    c.State.StartedAt = new Date(Date.parse(c.State.StartedAt) + 60000).toISOString();
    c.State.Pid = 21000 + index;
    const sandbox = sha('current sandbox/' + c.Id);
    c.NetworkSettings.SandboxID = sandbox;
    c.NetworkSettings.SandboxKey = '/var/run/docker/netns/' + sandbox.slice(0, 12);
    for (const [network, e] of Object.entries(c.NetworkSettings.Networks)) {
      assert.ok(
        f.networks.some((n) => n.Name === network),
        'only an existing owned network',
      );
      e.EndpointID = sha('current/' + c.Id + '/' + network);
      e.MacAddress =
        '02:42:fa:' +
        String(10 + index).padStart(2, '0') +
        ':00:' +
        String(20 + Object.keys(c.NetworkSettings.Networks).indexOf(network)).padStart(2, '0');

      if (['worker', 'egress'].includes(name) && network.endsWith('_scan_internal')) {
        e.IPAddress = e.IPAddress.split('.').slice(0, 3).join('.') + '.' + (110 + index);
      }
    }
  }
  (f.refreshAttachments ?? f.attachments)();
  const current = Object.fromEntries(containers.map((c) => [role(c), structuredClone(c)]));
  for (const name of STRICT_ROLES) {
    assert.deepEqual(
      current[name],
      historical[name],
      name + ' remains completely unchanged before first check',
    );
  }
  for (const name of CURRENT_ROLES) {
    const old = historical[name],
      now = current[name];
    assert.notEqual(now.State.StartedAt, old.State.StartedAt);
    assert.notEqual(now.State.Pid, old.State.Pid);
    assert.notEqual(now.NetworkSettings.SandboxID, old.NetworkSettings.SandboxID);
    assert.notEqual(now.NetworkSettings.SandboxKey, old.NetworkSettings.SandboxKey);
    const { State: _oldState, NetworkSettings: _oldNetwork, ...oldControls } = old,
      { State: _newState, NetworkSettings: _newNetwork, ...newControls } = now;
    assert.deepEqual(newControls, oldControls);
    const {
        SandboxID: _oldId,
        SandboxKey: _oldKey,
        Networks: _oldEndpoints,
        ...oldSettings
      } = old.NetworkSettings,
      {
        SandboxID: _newId,
        SandboxKey: _newKey,
        Networks: _newEndpoints,
        ...newSettings
      } = now.NetworkSettings;
    assert.deepEqual(newSettings, oldSettings);
    assert.deepEqual(Object.keys(now.NetworkSettings.Networks), Object.keys(old.NetworkSettings.Networks));
    for (const [network, e] of Object.entries(now.NetworkSettings.Networks)) {
      const h = old.NetworkSettings.Networks[network];
      assert.equal(e.NetworkID, h.NetworkID);
      assert.notEqual(e.EndpointID, h.EndpointID);
      assert.notEqual(e.MacAddress, h.MacAddress);
      const { EndpointID: _a, MacAddress: _b, IPAddress: _c, ...oldRest } = h,
        { EndpointID: _d, MacAddress: _e, IPAddress: _f, ...newRest } = e;
      assert.deepEqual(newRest, oldRest);

      if (['worker', 'egress'].includes(name) && network.endsWith('_scan_internal')) {
        assert.notEqual(e.IPAddress, h.IPAddress);
      } else {
        assert.equal(e.IPAddress, h.IPAddress);
      }

      const row = f.networks.find((n) => n.Name === network).Containers[now.Id];
      assert.equal(row.EndpointID, e.EndpointID);
      assert.equal(row.MacAddress, e.MacAddress);
      assert.equal(row.IPv4Address, e.IPAddress + '/' + e.IPPrefixLen);
    }
  }
  for (const n of f.networks) {
    const old = networksBefore.find((row) => row.Name === n.Name),
      { Containers: _a, ...oldTopology } = old,
      { Containers: _b, ...currentTopology } = n;
    assert.deepEqual(currentTopology, oldTopology, 'network ID/name/subnet/policy is never rebound');
  }

  return { historical, current, networksBefore, networksCurrent: structuredClone(f.networks) };
}

export function initializer(source, name) {
  const ast = ts.createSourceFile(
      'disposable-source.mjs',
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.JS,
    ),
    hits = [];
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name) {
      hits.push(node.initializer);
    }

    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.equal(hits.length, 1);

  return { text: hits[0].getText(ast), start: hits[0].getStart(ast), end: hits[0].end };
}

export async function genuineRuntimeEndpointFixture(t) {
  const keeperURL = new URL('./deploy-compensate-af1327-keeper-fixture.mjs', import.meta.url),
    before = fs.readFileSync(keeperURL, 'utf8');
  assert.equal(
    sha(before),
    'f08141130f3242ff65b2e48d3a9043b89fa9ab7bcaefb042aec4f1dd0c83f365',
    'frozen keeper fixture is reused, never edited',
  );
  let code = before.replace(
    /from '(\.\/[^']+)'/g,
    (_, path) => 'from ' + JSON.stringify(new URL(path, keeperURL).href),
  );
  code = once(
    code,
    "\nimport ts from 'typescript';\n",
    '\nimport ts from ' + JSON.stringify(import.meta.resolve('typescript')) + ';\n',
  );
  code = once(
    code,
    "JSON.stringify(import.meta.resolve('typescript'))",
    'JSON.stringify(' + JSON.stringify(import.meta.resolve('typescript')) + ')',
  );
  code = once(
    code,
    'export const ROOT=dirname(dirname(fileURLToPath(import.meta.url)));',
    'export const ROOT=' + JSON.stringify(ROOT) + ';',
  );
  code = once(
    code,
    "const frozen=new URL('./deploy-compensate-af1327-fixture.mjs',import.meta.url);",
    'const frozen=new URL(' +
      JSON.stringify(new URL('./deploy-compensate-af1327-fixture.mjs', keeperURL).href) +
      ');',
  );
  code = once(
    code,
    'export function patchModuleApiKeeperFixture(code){',
    'export function patchModuleApiKeeperFixture(code){\n  code=patchEndpointFixtureMetadata(code);',
  );
  code = 'import {patchEndpointFixtureMetadata} from ' + JSON.stringify(import.meta.url) + ';\n' + code;
  const temporary = fs.mkdtempSync(join(tmpdir(), 'af1327-endpoint-keeper-fixture-'));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const keeperPath = join(temporary, 'fixture.mjs');
  fs.writeFileSync(keeperPath, code);
  const library = await import(pathToFileURL(keeperPath).href);
  const s = await library.expiredExportContinuationFixture(t, {
    ledgerPayloadBytes: 2 * MIB,
    expireExportAtAge: 0,
  });
  const routePath = join(s.root, 'scripts/deploy-compensate-af1327-export-continuation.mjs');
  let route = fs.readFileSync(routePath, 'utf8');
  const production = fs.readFileSync(
    join(ROOT, 'scripts/deploy-compensate-af1327-export-continuation.mjs'),
    'utf8',
  );
  for (const [name, text] of [
    ['EXPIRED_EXPORT_CORE_NAMES', initializer(production, 'EXPIRED_EXPORT_CORE_NAMES').text],
    ['AF1327_PHYSICAL_STORE_BYTES', 'Object.freeze(' + JSON.stringify(s.manifestSizes()) + ')'],
  ]) {
    const { start, end } = initializer(route, name),
      prior = route;
    route = prior.slice(0, start) + text + prior.slice(end);
    assert.equal(route.slice(0, start), prior.slice(0, start));
    assert.equal(route.slice(start + text.length), prior.slice(end));
  }
  fs.writeFileSync(routePath, route);
  const continuation = await import(pathToFileURL(routePath).href + '?independent-current-endpoints');
  s.kernel.physicalProgram = continuation.AF1327_PHYSICAL_PROOF_PROGRAM;
  const changed = changeFourCurrentRuntimeEndpoints(s.f);

  return { ...s, ...changed, continuation };
}
