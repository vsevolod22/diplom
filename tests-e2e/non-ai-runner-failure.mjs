// Finite runner diagnostics only: never emit messages, paths, URLs, payloads or raw stacks.
const STAGES = new Set(['unhandled', 'ipc-diagnose', 'ipc-finish', 'deadline-close', 'inspector-close']);
const CLASSES = new Set([
  'Error',
  'TypeError',
  'ReferenceError',
  'SyntaxError',
  'AssertionError',
  'TimeoutError',
]);
const CODES = new Set([
  'ERR_ASSERTION',
  'ERR_STREAM_WRITE_AFTER_END',
  'ERR_SOCKET_CLOSED',
  'ERR_INSPECTOR_NOT_ACTIVE',
  'ECONNRESET',
  'EPIPE',
]);
const nativeStackGetter = Object.getOwnPropertyDescriptor(new Error(), 'stack')?.get;
const FILES = [
  'non-ai-batch-acceptance.mjs',
  'non-ai-batch-continuation.mjs',
  'non-ai-batch-attach.mjs',
  'non-ai-runner-failure.mjs',
];
export function classifyRunnerFailure(error, stage) {
  const result = {
    stage: STAGES.has(stage) ? stage : 'unclassified',
    errorClass: 'UNCLASSIFIED',
    code: 'UNCLASSIFIED',
    source: 'UNCLASSIFIED',
  };
  // Do not invoke arbitrary getters; allow only V8's known native lazy-stack getter.
  const read = (key) => {
    if (!error || typeof error !== 'object') {
      return undefined;
    }

    try {
      const descriptor = Object.getOwnPropertyDescriptor(error, key);

      if (key === 'stack' && nativeStackGetter && descriptor?.get === nativeStackGetter) {
        return nativeStackGetter.call(error);
      }

      return descriptor?.value;
    } catch {
      return undefined;
    }
  };
  const name = read('name');
  const constructor = (() => {
    try {
      const value = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(error), 'constructor')?.value;

      return typeof value === 'function' ? Object.getOwnPropertyDescriptor(value, 'name')?.value : undefined;
    } catch {
      return undefined;
    }
  })();

  if (CLASSES.has(name)) {
    result.errorClass = name;
  } else if (CLASSES.has(constructor)) {
    result.errorClass = constructor;
  }

  const code = read('code');

  if (CODES.has(code)) {
    result.code = code;
  }

  const stack = read('stack');

  if (typeof stack === 'string') {
    for (const frame of stack.slice(0, 16384).split('\n').slice(1, 33)) {
      for (const file of FILES) {
        const escaped = file.replaceAll('.', '\\.');
        const match = new RegExp(`(?:/|\\\\)${escaped}:(\\d{1,6}):(\\d{1,6})(?:\\)|$)`).exec(frame);

        if (match) {
          return { ...result, source: file, line: Number(match[1]), column: Number(match[2]) };
        }
      }
    }
  }

  return result;
}
export function observeRunnerTask(task, stage, record) {
  return Promise.resolve(task).then(
    () => undefined,
    (error) => {
      record(classifyRunnerFailure(error, stage));
    },
  );
}
