import { defineConfig } from '@kubb/core';
import { pluginClient } from '@kubb/plugin-client';
import { pluginOas } from '@kubb/plugin-oas';
import { pluginTs } from '@kubb/plugin-ts';

export default defineConfig({
  name: 'diplom-browser',
  root: '.',
  input: { path: './contracts/browser/openapi.json' },
  output: {
    path: './src/shared/api/generated/browser',
    clean: true,
    format: false,
  },
  plugins: [
    pluginOas({ validate: true }),
    pluginTs({
      output: { path: 'types' },
      enumType: 'asConst',
      dateType: 'string',
      syntaxType: 'type',
      unknownType: 'unknown',
      emptySchemaType: 'unknown',
    }),
    pluginClient({
      output: { path: 'client' },
      clientType: 'function',
      operations: true,
      importPath: '@/shared/api/browser/request-client',
      paramsType: 'object',
      pathParamsType: 'object',
      dataReturnType: 'full',
    }),
  ],
});
