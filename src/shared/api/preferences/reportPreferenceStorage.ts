import { encodeDeviceGrants, encodeStandalone } from './reportPreferenceCodec';
import type { ReportPreferencesInput } from './reportPreferenceContract';

const STORAGE_PREFIX = 'report-preferences:v1:';
const DEVICE_GRANT_PREFIX = 'report-preferences:device-grants:v1:';

export function storageKey(subject: string) {
  return `${STORAGE_PREFIX}${encodeURIComponent(subject)}`;
}

export function deviceGrantKey(subject: string) {
  return `${DEVICE_GRANT_PREFIX}${encodeURIComponent(subject)}`;
}

export function readStoredPreferences(key: string | null) {
  if (key) {
    try {
      return { raw: window.localStorage.getItem(key), readable: true };
    } catch {
      // Shared settings come from the server; unavailable device storage never supplies grants.
    }
  }

  return { raw: null, readable: false };
}

export function persistStandalone(subject: string, preferences: ReportPreferencesInput) {
  const key = storageKey(subject);
  const raw = encodeStandalone(preferences);
  window.localStorage.setItem(key, raw);

  if (window.localStorage.getItem(key) !== raw) {
    throw new Error('Preferences not persisted');
  }
}

export function persistDeviceGrants(subject: string, preferences: ReportPreferencesInput) {
  const key = deviceGrantKey(subject);
  const raw = encodeDeviceGrants(preferences);
  const storage = window.localStorage;

  if (storage.getItem(key) === raw) {
    return;
  }

  if (raw === null) {
    storage.removeItem(key);
  } else {
    storage.setItem(key, raw);
  }

  if (storage.getItem(key) !== raw) {
    throw new Error('Device grants not persisted');
  }
}
