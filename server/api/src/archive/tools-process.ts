import { spawn } from 'node:child_process';
import { lstat, mkdtemp, realpath, rm } from 'node:fs/promises';
import { isAbsolute, join, normalize, sep } from 'node:path';
import type { ToolInput } from './contract.js';

export type ToolId = 'trivy' | 'grype' | 'syft' | 'hadolint' | 'dockle' | 'clamav' | 'cosign' | 'conftest';
export type Execution = { code: number; stdout: string; stderr: string };
type Options = { env?: Record<string, string>; stdin?: string };

export class ToolError extends Error {
  constructor(
    message: string,
    readonly state: 'failed' | 'unavailable' = 'failed',
  ) {
    super(message);
  }
}

export function unavailable(summary: string): never {
  throw new ToolError(summary, 'unavailable');
}

// Paths in operator configuration never come from the upload or the scanner's output.
export function configuredPath(key: string, fallback: string): string {
  const path = process.env[key] ?? fallback;

  if (!isAbsolute(path) || normalize(path) !== path || /\p{Cc}/u.test(path) || path === '/') {
    unavailable('Путь в настройках проверки недопустим.');
  }

  return path;
}

export async function localFile(path: string, limit = Number.MAX_SAFE_INTEGER): Promise<boolean> {
  const file = await lstat(path).catch(() => undefined);

  return !!file?.isFile() && file.size > 0 && file.size <= limit;
}

export async function upload(input: ToolInput, path: string, limit: number): Promise<string> {
  const root = await realpath(input.directory);
  const resolved = await realpath(path).catch(() => '');

  if (!isAbsolute(path) || !resolved.startsWith(root + sep) || !(await localFile(path, limit))) {
    throw new ToolError('Входной файл недоступен или превышает ограничение.');
  }

  return resolved;
}

export async function trusted(input: ToolInput, path: string): Promise<string> {
  const root = await realpath(input.directory);
  const resolved = await realpath(path).catch(() => unavailable('Локальный компонент проверки недоступен.'));

  if (resolved === root || resolved.startsWith(root + sep)) {
    unavailable('Компонент проверки находится в каталоге загрузки.');
  }

  return resolved;
}

export async function execute(
  input: ToolInput,
  id: ToolId,
  args: string[],
  options: Options = {},
): Promise<Execution> {
  const binDir = configuredPath('ARCHIVE_BIN_DIR', '/usr/local/bin');
  const path = configuredPath(
    `ARCHIVE_${id.toUpperCase()}_BIN`,
    join(binDir, id === 'clamav' ? 'clamscan' : id),
  );
  const executable = await trusted(input, path);
  const cwd = await mkdtemp(join(input.directory, '.tool-'));
  try {
    return await launch(input.signal, executable, args, cwd, options);
  } finally {
    await rm(cwd, { force: true, recursive: true });
  }
}

function launch(signal: AbortSignal, executable: string, args: string[], cwd: string, options: Options) {
  const timeout = Number(process.env.ARCHIVE_TOOL_TIMEOUT_MS ?? 45_000);

  if (!Number.isInteger(timeout) || timeout < 100 || timeout > 120_000) {
    unavailable('Некорректное ограничение времени проверки.');
  }

  return new Promise<Execution>((resolve, reject) => {
    if (signal.aborted) {
      throw new ToolError('Проверка остановлена.');
    }

    const child = spawn(executable, args, {
      cwd,
      shell: false,
      detached: true,
      stdio: 'pipe',
      env: {
        HOME: cwd,
        TMPDIR: cwd,
        XDG_CONFIG_HOME: cwd,
        XDG_CACHE_HOME: cwd,
        PATH: '/nonexistent',
        LANG: 'C',
        GOMAXPROCS: '2',
        ...options.env,
      },
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let outputBytes = 0;
    let errorBytes = 0;
    let failure: ToolError | undefined;
    const stop = (message: string) => {
      if (failure) {
        return;
      }

      failure = new ToolError(message);

      if (child.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      }

      child.stdin.destroy();
      child.stdout.destroy();
      child.stderr.destroy();
    };
    const abort = () => stop('Проверка остановлена.');
    const timer = setTimeout(() => stop('Время проверки истекло.'), timeout);
    signal.addEventListener('abort', abort, { once: true });
    child.once('error', () => {
      failure ??= new ToolError('Не удалось запустить локальный инструмент.', 'unavailable');
    });
    child.stdout.on('data', (chunk: Buffer) => {
      outputBytes += chunk.length;

      if (outputBytes > 8 * 1024 * 1024) {
        return stop('Отчёт превышает ограничение размера.');
      }

      stdout.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      errorBytes += chunk.length;

      if (errorBytes > 64 * 1024) {
        return stop('Превышено ограничение диагностического вывода.');
      }

      stderr.push(chunk);
    });
    for (const stream of [child.stdin, child.stdout, child.stderr]) {
      stream.once('error', () => stop('Ошибка обмена с инструментом.'));
    }
    child.once('close', (code) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);

      if (failure || code === null) {
        return reject(failure ?? new ToolError('Проверка прервана.'));
      }

      try {
        const output = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(stdout));
        resolve({ code, stdout: output, stderr: Buffer.concat(stderr).toString() });
      } catch {
        reject(new ToolError('Некорректная кодировка отчёта.'));
      }
    });
    child.stdin.end(options.stdin);
  });
}
