import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const requireApi = createRequire(new URL('../server/api/package.json', import.meta.url));
const { tsImport } = requireApi('tsx/esm/api');

// Resolve relative imports and application aliases with the project's own TypeScript configuration.
export function frontend(path) {
  return tsImport(new URL(`../src/${path}`, import.meta.url).href, {
    parentURL: import.meta.url,
    tsconfig: fileURLToPath(new URL('../tsconfig.json', import.meta.url)),
  });
}

// Server rendering exercises the actual component and its dependencies, except stylesheet side effects.
export async function frontendForRender(path) {
  const source = new URL('../src/', import.meta.url).href;
  const styles = registerHooks({
    load(url, context, next) {
      if (url.startsWith(source) && new URL(url).pathname.endsWith('.css')) {
        return { format: 'module', source: '', shortCircuit: true };
      }

      return next(url, context);
    },
  });
  try {
    return await frontend(path);
  } finally {
    styles.deregister();
  }
}
