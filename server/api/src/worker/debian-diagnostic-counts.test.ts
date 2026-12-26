import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectDebianComponents, inspectDebianResults } from './debian-diagnostic-counts.js';

test('Debian component diagnostics distinguish an epoch from missing package data', () => {
  const result = inspectDebianComponents([
    { type: 'operating-system', name: 'debian', version: '12' },
    {
      type: 'library',
      name: 'example',
      version: '2:1.0',
      purl: 'pkg:deb/debian/example@1.0?arch=amd64&distro=debian-12&epoch=2',
    },
    { type: 'library', name: 'PRIVATE_PACKAGE', version: '1' },
    null,
  ]);
  assert.deepEqual(result, {
    components: 4,
    osComponents: 1,
    osSupported: true,
    issues: {
      PURL_VERSION_MISMATCH: 1,
      PURL_EPOCH_VERSION_MATCH: 1,
      QUALIFIER_COUNT: 1,
      QUALIFIER_ARCH: 1,
      QUALIFIER_DISTRO: 1,
      QUALIFIER_EPOCH: 1,
      EPOCH_NUMERIC: 1,
      PURL_MISSING: 1,
      COMPONENT_NOT_OBJECT: 1,
    },
  });
});

test('diagnostic counters retain distinct inventory matches without publishing raw scanner fields', () => {
  const finding = { PkgName: 'example', VulnerabilityID: 'CVE-2026-1234' };
  const result = inspectDebianResults(
    [
      {
        Class: 'os-pkgs',
        Type: 'debian',
        Packages: [{ Name: 'example', Version: '1.0', Epoch: 2, Release: '1' }],
        Vulnerabilities: [
          { ...finding, InstalledVersion: '1.0' },
          { ...finding, InstalledVersion: '2:1.0' },
          {
            ...finding,
            InstalledVersion: '2:1.0-1',
            VulnerabilityID: 'TEMP-1234567-A1B2C3',
            VendorSeverity: { PRIVATE_SOURCE: 9 },
            PkgPath: 'PRIVATE_PATH',
          },
        ],
      },
      { Class: 'unknown', Type: 'PRIVATE_TYPE', Packages: [{}] },
    ],
    'debian',
  );
  assert.deepEqual(result, {
    results: 2,
    packages: 1,
    vulnerabilities: 3,
    issues: {
      DEB_RESULT: 1,
      PACKAGE_EPOCH_INTEGER: 1,
      PACKAGE_RELEASE_STRING: 1,
      EXACT_INVENTORY_MISMATCH: 2,
      EPOCH_INVENTORY_MATCH: 1,
      CANONICAL_DEBIAN_INVENTORY_MATCH: 1,
      NON_CVE_ID: 1,
      DEBIAN_TEMP_ID: 1,
      PKG_PATH_PRESENT: 1,
      VENDOR_SOURCE_UNKNOWN: 1,
      VENDOR_LEVEL_INVALID: 1,
      RESULT_TYPE_UNSUPPORTED: 1,
    },
  });
});
