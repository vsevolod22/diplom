import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { openAiConfigurationError } from './openai-policy.js';

// Separate planned OpenAI secret mount; never fall back to the OpenRouter mount.
export const OPENAI_KEY_FILE = '/run/openai-secrets/public_openai_key';

// No module-load/readiness I/O, env key, configurable path or cached credential.
// Future composition calls this only after authorization, consent and admission.
export function readOpenAiKeyFile(): string {
  let fd: number | undefined;
  const buffer = Buffer.alloc(514);
  try {
    fd = openSync(OPENAI_KEY_FILE, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const before = fstatSync(fd),
      uid = process.getuid?.();

    if (
      !before.isFile() ||
      before.nlink !== 1 ||
      before.size < 17 ||
      before.size > 513 ||
      ![0o400, 0o600].includes(before.mode & 0o777) ||
      uid === undefined ||
      before.uid !== uid
    ) {
      throw openAiConfigurationError();
    }

    let length = 0;
    for (;;) {
      const n = readSync(fd, buffer, length, buffer.length - length, null);

      if (!n) {
        break;
      }

      length += n;

      if (length === buffer.length) {
        throw openAiConfigurationError();
      }
    }
    const after = fstatSync(fd);

    if (
      length !== before.size ||
      after.dev !== before.dev ||
      after.ino !== before.ino ||
      after.size !== before.size ||
      after.mode !== before.mode ||
      after.uid !== before.uid ||
      after.nlink !== before.nlink ||
      after.mtimeMs !== before.mtimeMs ||
      after.ctimeMs !== before.ctimeMs
    ) {
      throw openAiConfigurationError();
    }

    const text = buffer.subarray(0, length).toString('latin1');

    if (!/^[A-Za-z0-9_-]{16,512}\n$/.test(text)) {
      throw openAiConfigurationError();
    }

    return text.slice(0, -1);
  } catch {
    throw openAiConfigurationError();
  } finally {
    buffer.fill(0);

    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        /* Do not expose filesystem diagnostics. */
      }
    }
  }
}
