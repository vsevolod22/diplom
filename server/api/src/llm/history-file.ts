import {
  closeSync,
  constants,
  existsSync,
  fsyncSync,
  lstatSync,
  openSync,
  realpathSync,
  statfsSync,
  type Stats,
} from 'node:fs';
import { basename, dirname } from 'node:path';
import { HISTORY, historyUnavailable } from './history-contract.js';

type FileIdentity = Pick<Stats, 'ino' | 'dev'>;

function assertPrivateFile(stat: Stats): void {
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.nlink !== 1 ||
    stat.mode & 0o077 ||
    (process.getuid && stat.uid !== process.getuid())
  ) {
    return historyUnavailable();
  }
}

// Pin the original file before SQLite opens it. Recheck the path and its
// sidecars at every safety boundary, including both migration fsyncs.
export class HistoryFile {
  private readonly inode!: FileIdentity;

  constructor(
    readonly path: string,
    initialize: boolean,
  ) {
    if (basename(path) !== 'llm-history.sqlite' || realpathSync(dirname(path)) !== dirname(path)) {
      return historyUnavailable();
    }

    if (initialize) {
      if (existsSync(path)) {
        return historyUnavailable();
      }

      closeSync(openSync(path, 'wx', 0o600));
    }

    if (!existsSync(path)) {
      return historyUnavailable();
    }

    this.inode = lstatSync(path);
    this.assertSafe();
  }

  assertSafe(): void {
    const stat = lstatSync(this.path);
    assertPrivateFile(stat);

    if (stat.ino !== this.inode.ino || stat.dev !== this.inode.dev || stat.size > HISTORY.dbBytes) {
      return historyUnavailable();
    }

    let sidecars = 0;
    for (const suffix of ['-journal', '-wal', '-shm']) {
      const path = this.path + suffix;

      if (!existsSync(path)) {
        continue;
      }

      const sidecar = lstatSync(path);
      sidecars += sidecar.size;

      if (suffix !== '-journal') {
        return historyUnavailable();
      }

      assertPrivateFile(sidecar);
    }

    if (sidecars > HISTORY.sidecarBytes) {
      return historyUnavailable();
    }

    const fs = statfsSync(dirname(this.path), { bigint: true });

    if (fs.bavail * fs.bsize < BigInt(HISTORY.diskHeadroom)) {
      return historyUnavailable();
    }
  }

  sync(): void {
    for (const path of [this.path, dirname(this.path)]) {
      this.assertSafe();
      const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
    }
  }
}
