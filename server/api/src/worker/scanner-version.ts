import { spawnSync } from 'node:child_process';

// Probe the exact binary used by the scanner without inheriting credentials
// or exposing its output. Each caller retains its own startup error.
export function hasPinnedScanner(): boolean {
  const version = spawnSync('/usr/local/bin/trivy', ['--version'], {
    timeout: 5000,
    maxBuffer: 4096,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: '/tmp' },
  });

  return version.status === 0 && /^Version: 0\.69\.3\r?$/m.test(version.stdout ?? '');
}
