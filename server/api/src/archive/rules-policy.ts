export type ArchivePolicy = Readonly<{
  requireNonRoot: boolean;
  requireHealthcheck: boolean;
  requireSupportedBase: boolean;
  forbidUnsafePermissions: boolean;
  forbidSecretIndicators: boolean;
  forbiddenPackages: readonly string[];
  maxLayerBytes: number;
  maxWastedBytes: number;
}>;

export const defaultPolicy: ArchivePolicy = Object.freeze({
  requireNonRoot: true,
  requireHealthcheck: true,
  requireSupportedBase: false,
  forbidUnsafePermissions: true,
  forbidSecretIndicators: true,
  forbiddenPackages: Object.freeze([]),
  maxLayerBytes: 100 * 1024 * 1024,
  maxWastedBytes: 0,
});

function invalidPolicy(): never {
  throw new TypeError('Некорректная политика проверки архива.');
}

function jsonField(object: object, key: PropertyKey): unknown {
  const field = Object.getOwnPropertyDescriptor(object, key);

  if (!field?.enumerable || !('value' in field)) {
    return invalidPolicy();
  }

  return field.value;
}

function parsePackages(value: unknown): readonly string[] {
  if (!Array.isArray(value) || value.length > 128 || Reflect.ownKeys(value).length !== value.length + 1) {
    return invalidPolicy();
  }

  const names = new Set<string>();
  for (let i = 0; i < value.length; i++) {
    const name = jsonField(value, i);

    if (
      typeof name !== 'string' ||
      name.length > 128 ||
      !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._+-]*$/i.test(name)
    ) {
      return invalidPolicy();
    }

    const normalized = name.toLowerCase();

    if (names.has(normalized)) {
      return invalidPolicy();
    }

    names.add(normalized);
  }

  return Object.freeze([...names]);
}

/** Accept a decoded server JSON object. Never echo configuration values on error. */
export function parsePolicy(value: unknown): ArchivePolicy {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return invalidPolicy();
  }

  const prototype = Object.getPrototypeOf(value);

  if (prototype !== Object.prototype && prototype !== null) {
    return invalidPolicy();
  }

  const policy = { ...defaultPolicy };
  for (const key of Reflect.ownKeys(value)) {
    const field = jsonField(value, key);
    switch (key) {
      case 'requireNonRoot':
      case 'requireHealthcheck':
      case 'requireSupportedBase':
      case 'forbidUnsafePermissions':
      case 'forbidSecretIndicators':
        if (typeof field !== 'boolean') {
          return invalidPolicy();
        }

        policy[key] = field;
        break;
      case 'maxLayerBytes':
      case 'maxWastedBytes':
        if (typeof field !== 'number' || !Number.isSafeInteger(field) || field < 0) {
          return invalidPolicy();
        }

        policy[key] = field;
        break;
      case 'forbiddenPackages':
        policy[key] = parsePackages(field);
        break;
      default:
        return invalidPolicy();
    }
  }

  return Object.freeze(policy);
}
