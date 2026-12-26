#!/usr/bin/env node
// Сборка и проверка документации Scalar для публичного API OCI / VISION.
//
// Использование:
//   node server/deploy/scalar/build.mjs --out <каталог> --scalar-package <распакованный @scalar/api-reference>
//
// Проверяет:
//   - каждое описание операции существует в реальном NestJS-контроллере PublicImageModule;
//   - все публичные контроллерные маршруты описаны, а приватные/недоступные явно исключены;
//   - каждая операция реально доступна через public-stand.nginx.conf (с учётом exact/regex/prefix
//     location, limit_except, if ($request_method ...), отключённых ingress-блоков и запрета query);
//   - две базовые операции и их схемы взяты из contracts/browser/openapi.json;
//   - OpenAPI-ссылки, Russian-описания, относительные URL и настройки Scalar (без CDN/шрифтов/ИИ/телеметрии);
//   - бандл @scalar/api-reference имеет ожидаемую версию 1.89.0 и лицензию.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildOpenApi } from './openapi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

function parseArgs(argv) {
  const args = { out: null, scalarPackage: process.env.SCALAR_PACKAGE_DIR ?? null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === '--out') {
      args.out = argv[++i];
    } else if (arg === '--scalar-package') {
      args.scalarPackage = argv[++i];
    } else if (arg === '--help' || arg === '-h') {
      console.log('node server/deploy/scalar/build.mjs --out <dir> --scalar-package <package-dir>');
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!args.out) {
    throw new Error('--out <dir> is required');
  }

  if (!args.scalarPackage) {
    throw new Error('--scalar-package <dir> (or SCALAR_PACKAGE_DIR) is required');
  }

  return args;
}

const fail = (message) => {
  throw new Error(message);
};

// ---------------------------------------------------------------------------
// 1. Разбор NestJS-контроллеров
// ---------------------------------------------------------------------------

const CONTROLLER_FILES = [
  'server/api/src/auth/auth.controller.ts',
  'server/api/src/auth/account-llm-usage.controller.ts',
  'server/api/src/scans/scans.controller.ts',
  'server/api/src/scans/browser-scans.controller.ts',
  'server/api/src/archive/archive.controller.ts',
  'server/api/src/scans/scan-history.controller.ts',
  'server/api/src/github/github-scans.controller.ts',
  'server/api/src/github/github-luna.controller.ts',
  'server/api/src/github/github-chat.controller.ts',
  'server/api/src/llm/llm.controller.ts',
  'server/api/src/llm/translation.controller.ts',
];

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

function joinRoute(prefix, route) {
  const parts = [prefix, route].filter((part) => part !== undefined && part !== null && part !== '');
  let joined = '/' + parts.join('/');
  joined = joined.replace(/\/+/g, '/');

  if (joined.length > 1 && joined.endsWith('/')) {
    joined = joined.slice(0, -1);
  }

  return joined.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

function parseControllers() {
  const routes = [];
  for (const relative of CONTROLLER_FILES) {
    const file = path.join(repoRoot, relative);
    const source = fs.readFileSync(file, 'utf8');
    const constants = new Map();
    for (const match of source.matchAll(
      /const\s+([A-Za-z_$][\w$]*)\s*=\s*(['"])((?:\\.|(?!\2)[\s\S])*?)\2\s*;/g,
    )) {
      constants.set(match[1], match[3].replace(/\\(['"\\])/g, '$1'));
    }
    const controllerMatch = /@Controller\(\s*(['"])((?:\\.|(?!\1)[\s\S])*?)\1\s*\)/.exec(source);

    if (!controllerMatch) {
      fail(`${relative}: @Controller(...) не найден`);
    }

    const prefix = controllerMatch[2].replace(/\\(['"\\])/g, '$1');

    let foundInFile = 0;
    for (const match of source.matchAll(/@(Get|Post|Put|Patch|Delete|Head|Options)\(\s*([^)]*?)\s*\)/g)) {
      const method = match[1].toLowerCase();
      let raw = match[2].trim();
      let route;

      if (raw === '') {
        route = '';
      } else if (/^(['"]).*\1$/s.test(raw)) {
        route = raw.slice(1, -1).replace(/\\(['"\\])/g, '$1');
      } else if (/^[A-Za-z_$][\w$]*$/.test(raw)) {
        if (!constants.has(raw)) {
          fail(`${relative}: не удалось разрешить константу маршрута ${raw}`);
        }

        route = constants.get(raw);
      } else {
        fail(`${relative}: неподдерживаемый аргумент декоратора @${match[1]}(${raw})`);
      }

      routes.push({
        method,
        path: joinRoute(prefix, route),
        source: relative,
      });
      foundInFile++;
    }

    if (!foundInFile) {
      fail(`${relative}: не найдено ни одного HTTP-маршрута`);
    }
  }

  return routes;
}

function specOperations(spec) {
  const ops = [];
  for (const [routePath, item] of Object.entries(spec.paths)) {
    for (const method of HTTP_METHODS) {
      if (item[method]) {
        ops.push({ method, path: routePath, operation: item[method] });
      }
    }
  }

  return ops;
}

const routeKey = ({ method, path }) => `${method} ${path}`;
const routeLabel = ({ method, path }) => `${method.toUpperCase()} ${path}`;

function validateOperation({ operation, ...route }) {
  const label = routeLabel(route);

  if (!/\p{Script=Cyrillic}/u.test(operation.summary ?? '')) {
    fail(`Нет русского summary у ${label}`);
  }

  if (!/\p{Script=Cyrillic}/u.test(operation.description ?? '')) {
    fail(`Нет русского description у ${label}`);
  }

  if (!operation.operationId) {
    fail(`Нет operationId у ${label}`);
  }

  if (!operation.tags?.length) {
    fail(`Нет tags у ${label}`);
  }

  const has2xx = Object.keys(operation.responses ?? {}).some((status) => /^2\d\d$/.test(status));

  if (!has2xx) {
    fail(`Нет 2xx-ответа у ${label}`);
  }
}

function validateControllers(docs) {
  const controllerRoutes = parseControllers();
  const controllerKeys = new Set(controllerRoutes.map(routeKey));
  const documentedKeys = new Set(docs.map(routeKey));

  const forbidden = [];
  const excludedKeys = new Set();
  for (const route of controllerRoutes) {
    const key = routeKey(route);

    if (route.path.startsWith('/api/v1/scans')) {
      excludedKeys.add(key); // приватный JWT-контроллер, закрыт nginx
      continue;
    }

    if (
      route.method === 'post' &&
      /^\/api\/v1\/browser\/scans\/\{scanId\}\/vuln\/\{findingId\}\/review$/.test(route.path)
    ) {
      excludedKeys.add(key); // POST review не опубликован через nginx (generic prefix GET-only)
      continue;
    }

    if (!documentedKeys.has(key)) {
      forbidden.push(route);
    }
  }

  if (forbidden.length) {
    fail(
      'Не описаны реальные контроллерные маршруты: ' +
        forbidden.map((route) => `${routeLabel(route)} (${route.source})`).join(', '),
    );
  }

  for (const op of docs) {
    if (!controllerKeys.has(routeKey(op))) {
      fail(`Операция ${routeLabel(op)} отсутствует в NestJS-контроллерах PublicImageModule`);
    }

    if (op.path.startsWith('/api/v1/scans') || op.path.startsWith('/api/v1/browser/runtime')) {
      fail(`Запрещённый приватный/недоступный маршрут попал в документацию: ${routeLabel(op)}`);
    }

    if (op.method === 'post' && /\/vuln\/\{findingId\}\/review$/.test(op.path)) {
      fail('POST review не должен быть в публичной документации');
    }

    validateOperation(op);
  }

  const ids = docs.map((op) => op.operation.operationId);

  if (new Set(ids).size !== ids.length) {
    fail('operationId не уникальны');
  }

  return {
    controllerRoutes,
    documented: docs.length,
    excluded: excludedKeys.size,
  };
}

function validateBaseContract(spec, baseContract) {
  const baseListPath = '/api/v1/browser/scans';
  const baseResetPath = '/api/v1/auth/password-reset/status';
  for (const key of ['BrowserScanListPage', 'BrowserScanListRow', 'PasswordResetStatus']) {
    if (!baseContract.components.schemas[key]) {
      fail(`В contracts/browser/openapi.json нет схемы ${key}`);
    }

    if (
      JSON.stringify(spec.components.schemas[key]) !== JSON.stringify(baseContract.components.schemas[key])
    ) {
      fail(`Схема ${key} должна совпадать с contracts/browser/openapi.json`);
    }
  }
  for (const [routePath, baseOp] of [
    [baseListPath, baseContract.paths[baseListPath].get],
    [baseResetPath, baseContract.paths[baseResetPath].get],
  ]) {
    const op = spec.paths[routePath]?.get;

    if (!op) {
      fail(`Отсутствует базовая операция GET ${routePath}`);
    }

    if (op.operationId !== baseOp.operationId) {
      fail(`operationId базовой операции ${routePath} изменён`);
    }

    if (JSON.stringify(op.responses) !== JSON.stringify(baseOp.responses)) {
      fail(`responses базовой операции ${routePath} должны совпадать с contracts/browser/openapi.json`);
    }

    if (JSON.stringify(op.parameters) !== JSON.stringify(baseOp.parameters)) {
      fail(`parameters базовой операции ${routePath} должны совпадать с contracts/browser/openapi.json`);
    }
  }
}

// ---------------------------------------------------------------------------
// 2. Разбор и симуляция public-stand.nginx.conf
// ---------------------------------------------------------------------------

function stripNginxComments(source) {
  return source
    .split('\n')
    .map((line) => {
      let quote = null;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];

        if (quote) {
          if (char === '\\') {
            i++;
          } else if (char === quote) {
            quote = null;
          }
        } else if (char === '"' || char === "'") {
          quote = char;
        } else if (char === '#') {
          return line.slice(0, i);
        }
      }

      return line;
    })
    .join('\n');
}

function findMatchingBrace(source, openIndex) {
  let depth = 0;
  let quote = null;
  for (let i = openIndex; i < source.length; i++) {
    const char = source[i];

    if (quote) {
      if (char === '\\') {
        i++;
      } else if (char === quote) {
        quote = null;
      }

      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }

    if (char === '{') {
      depth++;
    } else if (char === '}') {
      depth--;

      if (depth === 0) {
        return i;
      }
    }
  }
  fail('nginx: не найдена закрывающая скобка блока location');
}

function parseNginxLocations(source) {
  const text = stripNginxComments(source);
  const locations = [];
  const regex = /\blocation\s+(?:(=|\^~|~\*|~)\s+)?("(?:[^"\\]|\\.)*"|[^\s{]+)\s*\{/g;
  for (const match of text.matchAll(regex)) {
    const modifier = match[1] ?? null;
    const rawValue = match[2];
    const descriptor = (modifier ? `${modifier} ` : '') + rawValue;
    const openBrace = match.index + match[0].length - 1;
    const closeBrace = findMatchingBrace(text, openBrace);
    const body = text.slice(openBrace + 1, closeBrace);

    let type;
    let value = rawValue;

    if (modifier === '=') {
      type = 'exact';
    } else if (modifier === '^~') {
      type = 'prefixNoRegex';
    } else if (modifier === '~*') {
      type = 'regexInsensitive';
    } else if (modifier === '~') {
      type = 'regex';
    } else {
      type = 'prefix';
    }

    if ((type === 'regex' || type === 'regexInsensitive') && value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1).replace(/\\(["\\])/g, '$1');
    }

    const hasProxy = /\bproxy_pass\s+http:\/\/\$api_upstream\s*;/.test(body);
    const disabled = /if\s*\(\s*\$runtime_ingress_enabled\s*=\s*0\s*\)\s*\{\s*return\s+404\s*;\s*\}/.test(
      body,
    );
    const direct404 = !hasProxy && /\breturn\s+404\s*;/.test(body);
    const argsRejected =
      /\$args\s*!=\s*""/.test(body) ||
      /\$is_args\s*!=\s*""/.test(body) ||
      /\$request_uri\s*!=\s*\$uri\s*\)/.test(body);

    let allowedMethods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
    const limitExcept = /limit_except\s+([A-Za-z\s]+?)\s*\{/.exec(body);

    if (limitExcept) {
      const methods = new Set(
        limitExcept[1]
          .trim()
          .split(/\s+/)
          .map((method) => method.toUpperCase()),
      );

      if (methods.has('GET')) {
        methods.add('HEAD');
      }

      allowedMethods = methods;
    }

    for (const methodMatch of body.matchAll(
      /if\s*\(\s*\$request_method\s*!=\s*([A-Za-z]+)\s*\)\s*\{\s*return\s+\d+\s*;\s*\}/g,
    )) {
      const required = methodMatch[1].toUpperCase();
      allowedMethods = new Set([...allowedMethods].filter((method) => method === required));
    }
    for (const methodMatch of body.matchAll(/\$request_method\s*!~\s*\^\(([^)]+)\)\$/g)) {
      const allowed = new Set(methodMatch[1].split('|').map((method) => method.toUpperCase()));
      allowedMethods = new Set([...allowedMethods].filter((method) => allowed.has(method)));
    }

    if (/\$request_method\s*!~\s*\^\(([^)]*GET[^)]*)\)\$/.test(body) && !allowedMethods.has('GET')) {
      fail('nginx: не удалось разобрать ограничение method regex');
    }

    locations.push({
      descriptor,
      type,
      value,
      regex:
        type === 'regex' ? new RegExp(value) : type === 'regexInsensitive' ? new RegExp(value, 'i') : null,
      hasProxy,
      disabled,
      direct404,
      argsRejected,
      allowedMethods,
    });
  }

  if (!locations.length) {
    fail('nginx: не найдено ни одного location');
  }

  return locations;
}

function matchNginxLocation(locations, uriPath) {
  const exact = locations.find((location) => location.type === 'exact' && location.value === uriPath);

  if (exact) {
    return exact;
  }

  let longestPrefix = null;
  for (const location of locations) {
    if (location.type !== 'prefix' && location.type !== 'prefixNoRegex') {
      continue;
    }

    if (uriPath.startsWith(location.value)) {
      if (!longestPrefix || location.value.length > longestPrefix.value.length) {
        longestPrefix = location;
      }
    }
  }

  if (longestPrefix?.type === 'prefixNoRegex') {
    return longestPrefix;
  }

  for (const location of locations) {
    if (!location.regex) {
      continue;
    }

    if (location.regex.test(uriPath)) {
      return location;
    }
  }

  return longestPrefix;
}

function samplePath(specPath) {
  return specPath
    .replace(/\{scanId\}/g, '00000000-0000-4000-8000-000000000000')
    .replace(/\{findingId\}/g, (_, offset, full) => {
      if (full.includes('/luna/')) {
        return 'advisory-1';
      }

      return 'vuln-' + 'a'.repeat(64);
    });
}

function validateNginx(ops) {
  const nginxFile = path.join(repoRoot, 'server/deploy/public-stand.nginx.conf');
  const locations = parseNginxLocations(fs.readFileSync(nginxFile, 'utf8'));

  for (const op of ops) {
    const uriPath = samplePath(op.path);
    const location = matchNginxLocation(locations, uriPath);
    const label = routeLabel(op);

    if (!location) {
      fail(`nginx: нет location для ${label}`);
    }

    if (location.disabled) {
      fail(`nginx: location ${location.descriptor} отключён для ${label}`);
    }

    if (location.direct404 || !location.hasProxy) {
      fail(`nginx: ${label} попадает в непроксируемый location ${location.descriptor}`);
    }

    if (!location.allowedMethods.has(op.method.toUpperCase())) {
      fail(`nginx: метод ${op.method.toUpperCase()} запрещён в location ${location.descriptor} для ${label}`);
    }

    const queryParams = (op.operation.parameters ?? []).filter((param) => param.in === 'query');

    if (queryParams.length && location.argsRejected) {
      fail(`nginx: location ${location.descriptor} отклоняет query-строку для ${label}`);
    }
  }

  // Проверяем, что приватные/недоступные маршруты действительно закрыты ingress.
  const forbiddenSamples = [
    { method: 'GET', path: '/api/v1/scans' },
    { method: 'POST', path: '/api/v1/scans' },
    { method: 'GET', path: '/api/v1/browser/runtime/capabilities' },
    {
      method: 'POST',
      path:
        '/api/v1/browser/scans/00000000-0000-4000-8000-000000000000/vuln/vuln-' + 'a'.repeat(64) + '/review',
    },
  ];
  for (const sample of forbiddenSamples) {
    const location = matchNginxLocation(locations, sample.path);
    const accessible =
      location &&
      !location.disabled &&
      !location.direct404 &&
      location.hasProxy &&
      location.allowedMethods.has(sample.method);

    if (accessible) {
      fail(
        `nginx: запрещённый маршрут ${sample.method} ${sample.path} оказался доступен через ${location.descriptor}`,
      );
    }
  }

  return { locations: locations.length };
}

// ---------------------------------------------------------------------------
// 3. Валидация OpenAPI и относительных ссылок
// ---------------------------------------------------------------------------

function walk(value, visit, pointer = '#') {
  if (Array.isArray(value)) {
    value.forEach((item, index) => walk(item, visit, `${pointer}/${index}`));
  } else if (value && typeof value === 'object') {
    visit(value, pointer);
    for (const [key, child] of Object.entries(value)) {
      walk(child, visit, `${pointer}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`);
    }
  }
}

function resolvePointer(doc, pointer) {
  if (!pointer.startsWith('#/')) {
    return undefined;
  }

  let current = doc;
  for (const raw of pointer.slice(2).split('/')) {
    const key = decodeURIComponent(raw).replace(/~1/g, '/').replace(/~0/g, '~');

    if (!current || typeof current !== 'object' || !Object.hasOwn(current, key)) {
      return undefined;
    }

    current = current[key];
  }

  return current;
}

function validateOpenApi(spec, ops) {
  if (spec.openapi !== '3.0.3') {
    fail('openapi должен быть 3.0.3');
  }

  if (!spec.info?.title || !spec.info?.version || !spec.info?.description) {
    fail('info неполный');
  }

  if (!/\p{Script=Cyrillic}/u.test(spec.info.description)) {
    fail('info.description должен быть на русском');
  }

  const servers = spec.servers ?? [];
  for (const server of servers) {
    if (/^[a-z]+:\/\//i.test(server.url)) {
      fail(`servers.url должен быть относительным, получено ${server.url}`);
    }
  }
  const refs = [];
  walk(spec, (node, pointer) => {
    if (typeof node.$ref === 'string') {
      refs.push({ ref: node.$ref, pointer });
    }

    if (Array.isArray(node.type)) {
      fail(`OpenAPI 3.0 не допускает массив type в ${pointer}`);
    }
  });
  for (const { ref, pointer } of refs) {
    if (!ref.startsWith('#/')) {
      fail(`Внешняя ссылка ${ref} в ${pointer}`);
    }

    if (resolvePointer(spec, ref) === undefined) {
      fail(`Битая ссылка ${ref} в ${pointer}`);
    }
  }
  const tags = new Set((spec.tags ?? []).map((tag) => tag.name));
  for (const op of ops) {
    if (!op.operation.tags?.every((tag) => tags.has(tag))) {
      fail(`Неизвестный tag у ${op.path}`);
    }

    for (const param of op.operation.parameters ?? []) {
      if (param.$ref) {
        continue;
      }

      if (!param.name || !param.in || !param.schema) {
        fail(`Некорректный параметр у ${op.method} ${op.path}`);
      }

      if (param.in === 'path' && !param.required) {
        fail(`Path-параметр ${param.name} должен быть required`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 4. HTML и статические файлы
// ---------------------------------------------------------------------------

function renderIndexHtml(spec) {
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <meta name="referrer" content="no-referrer">
  <title>${spec.info.title}</title>
  <style>
    html, body { margin: 0; min-height: 100%; background: #ffffff; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
    #app { min-height: 100vh; }
  </style>
</head>
<body>
  <div id="app"></div>
  <script src="./standalone.js"></script>
  <script>
    window.Scalar.createApiReference('#app', {
      url: './openapi.json',
      layout: 'modern',
      theme: 'default',
      telemetry: false,
      withDefaultFonts: false,
      hideTestRequestButton: true,
      hideClientButton: true,
      showDeveloperTools: 'never',
      hideOpenInAiLinks: true,
      documentDownloadType: 'none',
      agent: { disabled: true },
      mcp: { disabled: true },
      persistAuth: false,
      darkMode: false,
      defaultOpenFirstTag: true,
      customCss: [
        ':root {',
        '  --scalar-font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;',
        '  --scalar-font-code: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;',
        '}',
        '.scalar-app { font-family: var(--scalar-font); }'
      ].join('\\n')
    });
  </script>
</body>
</html>
`;
}

function validateIndexHtml(html) {
  const checks = [
    ['относительный standalone.js', /src="\.\/standalone\.js"/],
    ['относительный openapi.json', /url:\s*'\.\/openapi\.json'/],
    ['hideTestRequestButton: true', /hideTestRequestButton:\s*true/],
    ['hideClientButton: true', /hideClientButton:\s*true/],
    ['telemetry: false', /telemetry:\s*false/],
    ['withDefaultFonts: false', /withDefaultFonts:\s*false/],
    ['ИИ-агент отключён', /agent:\s*\{\s*disabled:\s*true\s*\}/],
    ['MCP отключён', /mcp:\s*\{\s*disabled:\s*true\s*\}/],
  ];
  for (const [label, pattern] of checks) {
    if (!pattern.test(html)) {
      fail(`index.html: не выполнено требование ${label}`);
    }
  }

  if (/https?:\/\//i.test(html)) {
    fail('index.html не должен содержать абсолютные внешние URL');
  }

  if (/telemetry:\s*true/.test(html)) {
    fail('index.html: телеметрия включена');
  }
}

function prepareScalarAssets(scalarPackageDir, outDir) {
  const pkgFile = path.join(scalarPackageDir, 'package.json');
  const bundle = path.join(scalarPackageDir, 'dist/browser/standalone.js');
  const license = path.join(scalarPackageDir, 'LICENSE');
  for (const file of [pkgFile, bundle, license]) {
    if (!fs.existsSync(file)) {
      fail(`В пакете Scalar отсутствует ${file}`);
    }
  }
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));

  if (pkg.name !== '@scalar/api-reference') {
    fail(`Ожидался пакет @scalar/api-reference, получен ${pkg.name}`);
  }

  if (pkg.version !== '1.89.0') {
    fail(`Ожидалась версия @scalar/api-reference 1.89.0, получена ${pkg.version}`);
  }

  const bundleText = fs.readFileSync(bundle, 'utf8');
  const bundleHash = crypto.createHash('sha256').update(bundleText).digest('hex');

  if (bundleHash !== '022dce79c4b43771ac3cc1e2e258c6c6267eab683aaa00369e9a358aa7ba1ecd') {
    fail('Контрольная сумма standalone.js не соответствует @scalar/api-reference 1.89.0');
  }

  if (!bundleText.includes('createApiReference')) {
    fail('standalone.js не содержит createApiReference');
  }

  if (/fonts\.googleapis|fonts\.gstatic/i.test(bundleText)) {
    fail('standalone.js содержит внешние шрифты');
  }

  fs.copyFileSync(bundle, path.join(outDir, 'standalone.js'));
  fs.copyFileSync(license, path.join(outDir, 'LICENSE'));

  return {
    version: pkg.version,
    standaloneBytes: fs.statSync(path.join(outDir, 'standalone.js')).size,
    standaloneSha256: bundleHash,
    license: fs.readFileSync(path.join(outDir, 'LICENSE'), 'utf8').split('\n')[0].trim(),
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const baseContractFile = path.join(repoRoot, 'contracts/browser/openapi.json');
  const baseContract = JSON.parse(fs.readFileSync(baseContractFile, 'utf8'));

  const spec = buildOpenApi(baseContract);
  const ops = specOperations(spec);
  const controllerStats = validateControllers(ops);
  validateBaseContract(spec, baseContract);
  validateOpenApi(spec, ops);
  const nginxStats = validateNginx(ops);

  const outDir = path.resolve(args.out);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'openapi.json'), JSON.stringify(spec, null, 2) + '\n');

  const html = renderIndexHtml(spec);
  validateIndexHtml(html);
  fs.writeFileSync(path.join(outDir, 'index.html'), html);

  const assetStats = prepareScalarAssets(path.resolve(args.scalarPackage), outDir);

  const perTag = {};
  for (const op of ops) {
    for (const tag of op.operation.tags) {
      perTag[tag] = (perTag[tag] ?? 0) + 1;
    }
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        outDir,
        operations: ops.length,
        paths: Object.keys(spec.paths).length,
        schemas: Object.keys(spec.components.schemas).length,
        tags: perTag,
        controllerRoutesChecked: controllerStats.controllerRoutes.length,
        excludedControllerRoutes: controllerStats.excluded,
        nginxLocations: nginxStats.locations,
        scalar: assetStats,
        files: fs.readdirSync(outDir).sort(),
      },
      null,
      2,
    ),
  );
}

main();
