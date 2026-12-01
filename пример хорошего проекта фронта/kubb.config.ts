
import { defineConfig } from '@kubb/core';
import { pluginOas } from '@kubb/plugin-oas';
import { pluginTs } from '@kubb/plugin-ts';
import { pluginClient } from '@kubb/plugin-client';
import { pluginReactQuery } from '@kubb/plugin-react-query';
import { pluginZod } from '@kubb/plugin-zod';
import { loadEnv } from 'vite';

const KUBB_REQUEST_CLIENT_IMPORT_PATH = '@/shared/api/request-client';

const mode = process.env.NODE_ENV || 'development'
const env = loadEnv(mode, process.cwd())

export default defineConfig({
  name: 'autobrief-kubb',
  root: '.',
  input: {
    path: env.VITE_OPEN_API_SCHEMA_PATH,
  },
  output: {
    path: './src/shared/api/kubb',
    clean: true,
  },
  plugins: [
    pluginOas({
      validate: true,
    }),
    pluginTs({
      output: { path: 'types', barrelType: 'named' },
      enumType: 'asConst',
      enumSuffix: 'Enum',
      syntaxType: 'type',
      dateType: 'string',
      unknownType: 'unknown',
      emptySchemaType: 'unknown',
    }),
    pluginClient({
      output: {
        path: 'client',
        barrelType: 'named',
      },
      clientType: 'function',
      importPath: KUBB_REQUEST_CLIENT_IMPORT_PATH,
      dataReturnType: 'full',
      paramsType: 'object',
      pathParamsType: 'object',
      operations: true,
    }),
    pluginReactQuery({
      output: { path: 'hooks' },
      client: {
        importPath: KUBB_REQUEST_CLIENT_IMPORT_PATH,
        dataReturnType: 'full',
      },
      query: {
        methods: ['get'],
        importPath: '@tanstack/react-query',
      },
      mutation: {
        methods: ['post', 'put', 'patch', 'delete'],
        importPath: '@tanstack/react-query',
      },
      suspense: false,
      infinite: false,
      paramsType: 'object',
      pathParamsType: 'object',
    }),
    pluginZod({
      output: { path: 'zod' },
    }),
  ],
});
