import { readFileSync, rmSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { parsePolicy } from './rules.js';
import { createArchiveWorker } from './worker.js';

const socket = process.env.ARCHIVE_SOCKET;

if (!socket || !isAbsolute(socket) || !socket.endsWith('/archive.sock')) {
  throw new Error('Invalid archive socket');
}

const path = process.env.ARCHIVE_POLICY_FILE;
const policy = path ? parsePolicy(JSON.parse(readFileSync(path, 'utf8'))) : undefined;
process.umask(0o077);
rmSync(socket, { force: true });
createArchiveWorker({ policy }).listen(socket);
