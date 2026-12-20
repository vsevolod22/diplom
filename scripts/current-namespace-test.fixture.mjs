// Test-only private metadata and image observations. No Docker/HTTP/native runtime.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fixture } from './public-refresh-cve-fixtures.mjs';
import { PROJECT } from './public-image-stand.mjs';
import {
  validateLlmSelection,
  publicLlmRetentionTag,
  PUBLIC_LLM_RETENTION_ROLES,
  capturePublicLlmRetentions,
} from './public-llm-stand.mjs';
import { captureDeploymentCatalog } from './public-llm-deployment-catalog.mjs';
import { evidenceIndex, legacyReferenceOrigins } from './deploy-history-leaf.mjs';
import { IMAGE_RETIREMENTS, IMAGE_RETIREMENT_ACK, retirementReference } from './deploy-image-retirements.mjs';
import { syntheticOpenAiDeployment, syntheticModuleApiDeployment } from './moduleapi-source.fixture.mjs';

export const sha = (value) => createHash('sha256').update(value).digest('hex');
export const nonce = (n) => n.toString(16).padStart(32, '0');
export const write = (path, value) =>
  fs.writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value), { mode: 0o600 });
export function namespaceMetadata(t, { version = 7, legacy = true, adapter = true } = {}) {
  const f = fixture(t),
    selection = validateLlmSelection(
      version === 6 ? syntheticOpenAiDeployment() : syntheticModuleApiDeployment(),
    );
  const images = new Map(),
    calls = [];
  const image = (role, tag, identity) => {
    const value = structuredClone(
      f.images[role === 'llm-egress' || role === 'openai-egress' ? 'egress' : role],
    );
    value.Id = 'sha256:' + sha(identity);
    value.RepoTags = [tag];

    if (role === 'llm-egress') {
      value.Config.Cmd = ['python', '-I', 'openrouter.py'];
    }

    if (role === 'openai-egress') {
      value.Config.Cmd = ['python', '-I', 'moduleapi.py', '--serve'];
    }

    images.set(value.Id, value);

    return value;
  };
  let legacyPath = null;

  if (legacy) {
    const audit = 'deploy-' + nonce(1),
      parent = join(f.stand, 'llm-deployments');
    fs.mkdirSync(parent, { mode: 0o700 });
    legacyPath = join(parent, audit);
    fs.mkdirSync(legacyPath, { mode: 0o700 });
    const metadata = {},
      rows = {};
    for (const role of PUBLIC_LLM_RETENTION_ROLES) {
      const tag = publicLlmRetentionTag(audit, role),
        full = image(role, tag, 'legacy-' + role);
      metadata[role] = { Id: full.Id, Os: full.Os, Config: full.Config };
      rows[role] = { image: metadata[role], tag };
    }
    const checkpoint = JSON.stringify({
      version: 1,
      phase: 'validated-before-build',
      sourceBasis: 'validated-before-build',
      imageMetadata: metadata,
      pins: {
        services: Object.fromEntries(Object.entries(metadata).map(([role, im]) => [role, { image: im.Id }])),
      },
    });
    write(join(legacyPath, 'build-checkpoint.json'), checkpoint);
    const receipt = { version: 1, project: PROJECT, audit, checkpointSha256: sha(checkpoint), images: rows };
    for (const name of ['image-retention-intent.json', 'image-retention.json']) {
      write(join(legacyPath, name), receipt);
    }
    write(join(legacyPath, 'complete.json'), { version: 1, project: PROJECT, preserved: true });
  }

  const root = join(f.stand, 'deploy-adapter-v1');
  const completion = (
    id,
    {
      version: recordVersion = 2,
      outcome = 'published',
      references,
      borrowedReferences,
      referenceCustody,
    } = {},
  ) => {
    fs.mkdirSync(root, { mode: 0o700, recursive: true });
    const dir = join(root, id);
    fs.mkdirSync(dir, { mode: 0o700 });
    fs.mkdirSync(join(dir, 'operation.lock'), { mode: 0o700 });
    write(join(dir, 'operation.lock/deploy-adapter-owner.json'), {
      version: 2,
      nonce: id,
      kind: 'preserving-deployment',
    });
    write(join(dir, 'proof.json'), { version: 1, unchanged: true });

    if (recordVersion >= 3 && referenceCustody !== null) {
      write(join(dir, 'reference-custody.json'), referenceCustody);
    }

    const record = {
      version: recordVersion,
      project: PROJECT,
      nonce: id,
      outcome,
      references,
      ...(recordVersion >= 3 ? { borrowedReferences, referenceCustody } : {}),
      evidence: evidenceIndex(dir),
    };
    write(join(dir, 'complete.json'), record);

    return { dir, record, nonce: id, sha256: sha(JSON.stringify(record)) };
  };
  let adapterCompletion = null;

  if (adapter) {
    const id = nonce(2),
      tag = 'dip-deploy-api:candidate-' + id,
      full = image('api', tag, 'adapter-api');
    adapterCompletion = completion(id, { references: [{ name: 'api', tag, image: full.Id }] });
  }

  const legacyReferences = legacyReferenceOrigins(
    captureDeploymentCatalog(f.root),
    capturePublicLlmRetentions(f.root),
  );
  const localTags = ['api', 'worker', 'web', 'egress', 'llm-egress', 'openai-egress'].map(
    (role) => `${PROJECT}-${role}:local`,
  );
  const h = {
    f,
    selection,
    images,
    image,
    calls,
    legacyPath,
    legacyReferences,
    adapterCompletion,
    completion,
    localTags,
    before: null,
    response: null,
  };
  h.census = () =>
    [...localTags, ...[...images.values()].flatMap((im) => im.RepoTags), 'another-project:local'].join('\n');
  h.run = async (args) => {
    assert.equal(args[0], 'image');
    assert.equal(args[1], 'inspect');
    assert.equal(args.length, 3);
    calls.push([...args]);
    h.before?.(args);
    const found = images.get(args[2]) ?? [...images.values()].find((im) => im.RepoTags.includes(args[2]));
    assert(found, 'only an existing receipt-authorized image may be inspected');
    const rows = [structuredClone(found)],
      changed = h.response?.(args, rows);

    return JSON.stringify(changed ?? rows);
  };
  h.retire = (refs) => {
    const parent = join(f.stand, IMAGE_RETIREMENTS);
    fs.mkdirSync(parent, { mode: 0o700, recursive: true });
    const path = join(parent, nonce(3) + '.json');
    write(path, {
      version: 1,
      project: PROJECT,
      nonce: nonce(3),
      acknowledgement: IMAGE_RETIREMENT_ACK,
      createdAt: 1,
      references: refs.map(retirementReference),
    });

    return path;
  };

  return h;
}
