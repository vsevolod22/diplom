import { createHash } from 'node:crypto';
import type { AuthorizedImageInput, Platform } from './contract.js';
import { has, isObject, parseBoundedJson, type JsonObject } from './bounded-json.js';
import { fail, POLICY } from './policy.js';

const MANIFEST_TYPES = new Set([
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
]);
const CONFIG_TYPES = new Set([
  'application/vnd.oci.image.config.v1+json',
  'application/vnd.docker.container.image.v1+json',
]);
const OS = new Set(['linux', 'windows', 'freebsd']);
const ARCHITECTURES = new Set([
  'amd64',
  '386',
  'arm',
  'arm64',
  'ppc64',
  'ppc64le',
  's390x',
  'riscv64',
  'mips',
  'mipsle',
  'mips64',
  'mips64le',
  'loong64',
]);
const VARIANTS = new Set(['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9']);
const sha256 = (bytes: Uint8Array) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const isDigest = (value: unknown): value is string =>
  typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value);

export interface VerifiedInput {
  readonly manifestDigest: string;
  readonly configDigest: string;
  readonly platform: Readonly<Platform>;
  readonly user?: string;
}

function canonicalPlatform(value: Platform): Readonly<Platform> {
  const { os, architecture, variant } = value;

  if (
    !OS.has(os) ||
    !ARCHITECTURES.has(architecture) ||
    (variant !== undefined && (!VARIANTS.has(variant) || !['arm', 'arm64', 'amd64'].includes(architecture)))
  ) {
    return fail('OCI_IDENTITY_REJECTED');
  }

  return Object.freeze({ os, architecture, ...(variant === undefined ? {} : { variant }) });
}

// OCI optional null is absent in this schema view; never rewrite the hashed bytes.
function optionalField(object: JsonObject, key: string) {
  return has(object, key) ? (object[key] ?? undefined) : undefined;
}

function boundedArray(value: unknown, limit: number): unknown[] {
  if (!Array.isArray(value)) {
    return fail('INVALID_CONFIG');
  }

  if (value.length > limit) {
    return fail('CONFIG_LIMIT_EXCEEDED');
  }

  return value;
}

function validateStrings(entries: readonly unknown[]): void {
  if (!entries.every((entry) => typeof entry === 'string')) {
    fail('INVALID_CONFIG');
  }
}

function validateLabels(labels: unknown): void {
  if (!isObject(labels)) {
    return fail('INVALID_CONFIG');
  }

  if (Object.keys(labels).length > POLICY.labels) {
    return fail('CONFIG_LIMIT_EXCEEDED');
  }

  validateStrings(Object.values(labels));
}

function optionalString(object: JsonObject, key: string): string | undefined {
  const value = optionalField(object, key);

  if (value !== undefined && typeof value !== 'string') {
    return fail('INVALID_CONFIG');
  }

  return value;
}

function validateRuntime(runtime: unknown): string | undefined {
  if (!isObject(runtime)) {
    return fail('INVALID_CONFIG');
  }

  const user = optionalString(runtime, 'User');

  if (user !== undefined && Buffer.byteLength(user, 'utf8') > POLICY.userBytes) {
    return fail('CONFIG_LIMIT_EXCEEDED');
  }

  const env = optionalField(runtime, 'Env');

  if (env !== undefined) {
    validateStrings(boundedArray(env, POLICY.env));
  }

  const labels = optionalField(runtime, 'Labels');

  if (labels !== undefined) {
    validateLabels(labels);
  }

  return user;
}

function validateHistory(history: unknown): void {
  for (const record of boundedArray(history, POLICY.history)) {
    if (!isObject(record)) {
      return fail('INVALID_CONFIG');
    }

    for (const field of ['created', 'created_by', 'author', 'comment']) {
      optionalString(record, field);
    }

    const emptyLayer = optionalField(record, 'empty_layer');

    if (emptyLayer !== undefined && typeof emptyLayer !== 'boolean') {
      return fail('INVALID_CONFIG');
    }
  }
}

function validateConfig(configBytes: Uint8Array, platform: Readonly<Platform>): string | undefined {
  const config = parseBoundedJson(configBytes);

  if (!isObject(config)) {
    return fail('INVALID_CONFIG');
  }

  if (
    config.os !== platform.os ||
    config.architecture !== platform.architecture ||
    (config.variant ?? undefined) !== platform.variant
  ) {
    return fail('OCI_IDENTITY_REJECTED');
  }

  const runtime = optionalField(config, 'config');
  const user = runtime === undefined ? undefined : validateRuntime(runtime);
  const history = optionalField(config, 'history');

  if (history !== undefined) {
    validateHistory(history);
  }

  return user;
}

function copyBoundedSources(input: AuthorizedImageInput) {
  const manifestSource = input.manifestBytes;
  const configSource = input.configBytes;

  if (
    !(manifestSource instanceof Uint8Array) ||
    !(configSource instanceof Uint8Array) ||
    manifestSource.buffer instanceof SharedArrayBuffer ||
    configSource.buffer instanceof SharedArrayBuffer
  ) {
    return fail('OCI_IDENTITY_REJECTED');
  }

  if (
    manifestSource.byteLength > POLICY.manifestBytes ||
    configSource.byteLength > POLICY.configBytes ||
    manifestSource.byteLength + configSource.byteLength > POLICY.totalBytes
  ) {
    return fail('CONFIG_LIMIT_EXCEEDED');
  }

  // Own copies before hashing/parsing. No await or callback between proof and rule input.
  return { manifestBytes: Buffer.from(manifestSource), configBytes: Buffer.from(configSource) };
}

function validateIdentity(identity: AuthorizedImageInput['identity']) {
  const manifestDigest = identity.manifestDigest;

  if (
    typeof identity.registry !== 'string' ||
    !identity.registry ||
    identity.registry.length > 253 ||
    typeof identity.repository !== 'string' ||
    !identity.repository ||
    identity.repository.length > 1024 ||
    !isDigest(manifestDigest)
  ) {
    return fail('OCI_IDENTITY_REJECTED');
  }

  const platform = canonicalPlatform(identity.platform);

  return { manifestDigest, platform };
}

function verifyManifest(manifestBytes: Uint8Array, manifestDigest: string, configBytes: Uint8Array): string {
  if (sha256(manifestBytes) !== manifestDigest) {
    return fail('OCI_IDENTITY_REJECTED');
  }

  const manifest = parseBoundedJson(manifestBytes);

  if (
    !isObject(manifest) ||
    manifest.schemaVersion !== 2 ||
    typeof manifest.mediaType !== 'string' ||
    !MANIFEST_TYPES.has(manifest.mediaType) ||
    !Array.isArray(manifest.layers) ||
    !isObject(manifest.config)
  ) {
    return fail('OCI_IDENTITY_REJECTED');
  }

  // Descriptor is extracted exclusively from the hashed child manifest.
  const descriptor = manifest.config;

  if (
    !isDigest(descriptor.digest) ||
    !Number.isSafeInteger(descriptor.size) ||
    typeof descriptor.size !== 'number' ||
    descriptor.size < 0 ||
    descriptor.size !== configBytes.byteLength ||
    typeof descriptor.mediaType !== 'string' ||
    !CONFIG_TYPES.has(descriptor.mediaType) ||
    sha256(configBytes) !== descriptor.digest
  ) {
    return fail('OCI_IDENTITY_REJECTED');
  }

  return descriptor.digest;
}

/** Internal to a module instance: receipts have no public brand or structural proof.
 * No bytes or parsed documents escape; only this verifier can read its receipts.
 */
export function createVerifier() {
  const receipts = new WeakMap<object, Readonly<VerifiedInput>>();

  return Object.freeze({
    verify(input: AuthorizedImageInput): object {
      const { manifestBytes, configBytes } = copyBoundedSources(input);
      const { manifestDigest, platform } = validateIdentity(input.identity);
      const configDigest = verifyManifest(manifestBytes, manifestDigest, configBytes);
      const user = validateConfig(configBytes, platform);
      const verified = Object.freeze({
        manifestDigest,
        configDigest,
        platform,
        ...(user === undefined ? {} : { user }),
      });
      const receipt = Object.freeze(Object.create(null) as object);
      receipts.set(receipt, verified);

      return receipt;
    },
    read(receipt: unknown): Readonly<VerifiedInput> {
      if (typeof receipt !== 'object' || receipt === null) {
        return fail('OCI_IDENTITY_REJECTED');
      }

      const verified = receipts.get(receipt);

      return verified ?? fail('OCI_IDENTITY_REJECTED');
    },
  });
}
