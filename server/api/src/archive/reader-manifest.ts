import { createHash } from 'node:crypto';
import { isObject, parseBoundedJson, type Json, type JsonObject } from '../image-config/bounded-json.js';
import { check, memberPath, type Member } from './reader-tar.js';

const digest = /^sha256:[a-f0-9]{64}$/;
const blob = /^blobs\/sha256\/([a-f0-9]{64})$/;
const maxLayers = 128;
const indexTypes = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
];
const manifestTypes = [
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
];
const configTypes = [
  'application/vnd.oci.image.config.v1+json',
  'application/vnd.docker.container.image.v1+json',
];
const layerTypes = [
  'application/vnd.oci.image.layer.v1.tar',
  'application/vnd.oci.image.layer.v1.tar+gzip',
  'application/vnd.docker.image.rootfs.diff.tar',
  'application/vnd.docker.image.rootfs.diff.tar.gzip',
];

type Selection = { config: string; layers: string[]; gzip?: boolean[]; platform?: JsonObject };
type ReadJson = (name: string) => Promise<Json>;

// Docker's Go decoder also accepts fields case-insensitively. A second spelling
// of e.g. User must not override the value seen by the local rules.
function canonicalFields(object: JsonObject, names: string[]) {
  const expected = new Map(names.map((name) => [name.toLowerCase(), name]));
  for (const key of Object.keys(object)) {
    const spelling = expected.get(key.toLowerCase());
    check(!spelling || key === spelling);
  }
}

function dockerSelection(value: Json): Selection {
  check(Array.isArray(value) && value.length === 1 && isObject(value[0]));
  canonicalFields(value[0], ['Config', 'Layers', 'RepoTags']);
  const { Config, Layers, RepoTags } = value[0];
  check(typeof Config === 'string' && Array.isArray(Layers) && Layers.length <= maxLayers);
  check(RepoTags == null || (Array.isArray(RepoTags) && RepoTags.every((tag) => typeof tag === 'string')));
  const config = memberPath(Config);
  check(blob.test(config) || /^[a-f0-9]{64}\.json$/.test(config));
  const layers = Layers.map((name) => {
    check(typeof name === 'string');
    const path = memberPath(name);
    check(blob.test(path) || /^[^/]+\/layer\.tar$/.test(path));

    return path;
  });

  return { config, layers };
}

function descriptor(value: Json, types: string[]) {
  check(isObject(value) && typeof value.mediaType === 'string' && types.includes(value.mediaType));
  canonicalFields(value, ['mediaType', 'digest', 'size', 'urls', 'data', 'platform', 'annotations']);
  check(typeof value.digest === 'string' && digest.test(value.digest));
  check(typeof value.size === 'number' && Number.isSafeInteger(value.size) && value.size > 0);
  check(value.data == null && value.urls == null);

  return { path: `blobs/sha256/${value.digest.slice(7)}`, size: value.size, mediaType: value.mediaType };
}

async function ociSelection(files: Map<string, Member>, json: ReadJson): Promise<Selection> {
  const layout = await json('oci-layout');
  check(isObject(layout) && layout.imageLayoutVersion === '1.0.0');
  let index = await json('index.json');
  function required(value: Json, types: string[]) {
    const d = descriptor(value, types);
    check(files.get(d.path)?.size === d.size);

    return d;
  }

  // Docker Desktop exports the original multi-platform index, but only stores
  // the selected platform and its attestations. Never select by host platform.
  for (let depth = 0; depth <= 1; depth++) {
    check(isObject(index) && index.schemaVersion === 2 && Array.isArray(index.manifests));
    canonicalFields(index, ['schemaVersion', 'mediaType', 'manifests']);
    check(
      index.mediaType == null ||
        (typeof index.mediaType === 'string' && indexTypes.includes(index.mediaType)),
    );
    check(index.manifests.length <= 256);
    let selected: JsonObject | undefined;
    for (const candidate of index.manifests) {
      check(isObject(candidate));
      const d = descriptor(candidate, [...indexTypes, ...manifestTypes]);

      if (depth && !files.has(d.path)) {
        continue;
      }

      check(files.get(d.path)?.size === d.size);

      if (
        isObject(candidate.annotations) &&
        candidate.annotations['vnd.docker.reference.type'] === 'attestation-manifest'
      ) {
        const attestation = await json(d.path);
        check(isObject(attestation) && attestation.schemaVersion === 2 && Array.isArray(attestation.layers));
        check(
          attestation.layers.length &&
            attestation.layers.every(
              (layer) => isObject(layer) && layer.mediaType === 'application/vnd.in-toto+json',
            ),
        );
        continue;
      }

      check(!selected);
      selected = candidate;
    }
    check(selected);
    const d = required(selected, [...indexTypes, ...manifestTypes]);
    const manifest = await json(d.path);
    check(isObject(manifest) && manifest.schemaVersion === 2);
    canonicalFields(manifest, ['schemaVersion', 'mediaType', 'config', 'layers', 'manifests']);
    check(manifest.mediaType == null || manifest.mediaType === d.mediaType);

    if (indexTypes.includes(d.mediaType)) {
      check(!('layers' in manifest) && !('config' in manifest));
      index = manifest;
      continue;
    }

    check(!('manifests' in manifest));
    check(Array.isArray(manifest.layers) && manifest.layers.length <= maxLayers);
    const layers = manifest.layers.map((item) => required(item, layerTypes));
    const platform = selected.platform;
    check(platform == null || isObject(platform));

    return {
      config: required(manifest.config, configTypes).path,
      layers: layers.map((layer) => layer.path),
      gzip: layers.map((layer) => layer.mediaType.endsWith('gzip')),
      platform: platform ?? undefined,
    };
  }
  throw new Error('Unsupported nested image index');
}

function configInfo(config: Json, selection: Selection) {
  check(isObject(config) && config.os === 'linux');
  canonicalFields(config, ['os', 'architecture', 'variant', 'rootfs', 'config']);
  const { architecture, variant, rootfs } = config;
  check(
    typeof architecture === 'string' &&
      /^(amd64|386|arm64|arm|ppc64(?:le)?|s390x|riscv64|mips(?:64)?(?:le)?|loong64)$/.test(architecture),
  );
  check(variant == null || (typeof variant === 'string' && /^v\d{1,2}(?:\.\d{1,2})?$/.test(variant)));

  if (selection.platform) {
    const platform = selection.platform;
    check(platform.os === config.os && platform.architecture === architecture);
    check(platform.variant == null || variant == null || platform.variant === variant);
  }

  check(isObject(rootfs) && rootfs.type === 'layers' && Array.isArray(rootfs.diff_ids));
  canonicalFields(rootfs, ['type', 'diff_ids']);
  check(rootfs.diff_ids.length === selection.layers.length);
  const diffIds = rootfs.diff_ids.map((value) => {
    check(typeof value === 'string' && digest.test(value));

    return value;
  });
  const runtime = config.config ?? {};
  check(isObject(runtime));
  canonicalFields(runtime, ['User', 'Healthcheck', 'Env', 'Cmd', 'Entrypoint']);
  const user = runtime.User ?? '';
  check(typeof user === 'string' && Buffer.byteLength(user) <= 256 && !/\p{Cc}/u.test(user));
  for (const field of ['Env', 'Cmd', 'Entrypoint']) {
    const list = runtime[field];
    check(list == null || (Array.isArray(list) && list.every((item) => typeof item === 'string')));
  }
  const health = runtime.Healthcheck;
  check(health == null || isObject(health));

  if (health) {
    canonicalFields(health, ['Test']);
  }

  const test = health?.Test;
  check(test == null || (Array.isArray(test) && test.every((item) => typeof item === 'string')));
  const healthcheck =
    !!test &&
    test.length > 1 &&
    (test[0] === 'CMD' || test[0] === 'CMD-SHELL') &&
    typeof test[1] === 'string' &&
    !!test[1].trim();
  check(!test?.length || healthcheck || (test.length === 1 && test[0] === 'NONE'));

  return { user, healthcheck, platform: `linux/${architecture}`, diffIds };
}

export async function readManifest(files: Map<string, Member>, read: (member: Member) => Promise<Buffer>) {
  let metadata = 4 * 1024 ** 2;
  async function json(name: string) {
    const file = files.get(name);
    check(file && file.size <= 1_000_000);
    metadata -= file.size;
    check(metadata >= 0);
    const bytes = await read(file);
    const expected = blob.exec(name)?.[1] ?? /^([a-f0-9]{64})\.json$/.exec(name)?.[1];

    if (expected) {
      check(createHash('sha256').update(bytes).digest('hex') === expected);
    }

    return parseBoundedJson(bytes);
  }

  const docker = files.has('manifest.json') ? dockerSelection(await json('manifest.json')) : undefined;
  const oci =
    files.has('index.json') || files.has('oci-layout') ? await ociSelection(files, json) : undefined;

  if (docker && oci) {
    check(docker.config === oci.config && docker.layers.length === oci.layers.length);
    check(docker.layers.every((path, i) => path === oci.layers[i]));
  }

  const selection = oci ?? docker;
  check(selection);
  const info = configInfo(await json(selection.config), selection);
  const layers = selection.layers.map((path, i) => {
    const file = files.get(path);
    check(file && file.size >= 18);

    return { file, gzip: selection.gzip?.[i], hash: blob.exec(path)?.[1], diffId: info.diffIds[i] };
  });

  return {
    imageId: `sha256:${blob.exec(selection.config)?.[1] ?? selection.config.slice(0, 64)}`,
    platform: info.platform,
    user: info.user,
    healthcheck: info.healthcheck,
    layers,
  };
}
