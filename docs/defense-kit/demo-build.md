# Браузерное демо: проверенная копия исходников

Проверено 30 ноября 2026 года на macOS 26.6.2 arm64: Node.js `v23.11.0`, pnpm `10.10.0`, TypeScript `5.9.3`, Vite `7.2.2`, Playwright `1.59.1`, Chromium `147.0.7727.15`.

## Что зафиксировано

Git-базис: `e8f7ecfe6b400aec354b341684ff55e8135b084b` (`test(ops): retain recovery sources and browser verification harnesses`). Это **не чистый checkout этого коммита**. Имена отслеживаемых файлов взяты из индекса Git, содержимое — из рабочего дерева на момент проверки. У 30 отслеживаемых файлов из набора содержимое отличается от `HEAD`; ещё 48 файлов не отслеживаются. Checkout только по SHA коммита не восстановит эту копию: нужны рабочие байты, совпадающие с [манифестом SHA-256](demo-source.sha256). Манифест проверяет идентичность, но не восстанавливает недостающие файлы.

| Источник списка | Файлов |
| --- | ---: |
| `git ls-files --cached -- src public tests-vite server/api server/runtime` | 784 |
| `git ls-files --others --exclude-standard -- src/pages/scans tests-vite`, только `.ts`, `.tsx`, `.css` | 48 |
| Явный список корневых файлов и трёх файлов Playwright/Vite ниже | 12 |
| **Всего обычных файлов** | **844** |

Явный список: `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `index.html`, `admin.html`, `tsconfig.json`, `vite.config.ts`, `vite.admin.config.ts`, `vitest.config.ts`, `tests-e2e/scan-comparison.mock.config.ts`, `tests-e2e/scan-comparison.mock.spec.ts`, `tests-e2e/report-task-39.vite.config.ts`.

В манифесте нет симлинков, приватных локальных файлов, `.env`, архивов, SQLite/БД, `node_modules`, `dist` и `test-results`. Оба дерева зависимостей добавлялись **только** в temp после копирования исходников; их внутренние ссылки разрешались внутри temp-копии. Хеш самого `demo-source.sha256`: `089c26888438c0eee17eb805ff9b82c1d3e9b3aab475e59de06847606ff587a2`.

## Как повторить без сети

Из корня рабочего дерева с нужными исходниками, на macOS, с уже установленными `node_modules`, `server/api/node_modules` и Chromium в локальном кеше Playwright. Используйте совместимые с lockfile деревья, не запускайте установку или загрузку браузера. В предыдущей попытке `pnpm install --offline --frozen-lockfile` не хватило tarball для `@base-ui-components/react` (`ERR_PNPM_NO_OFFLINE_TARBALL`); этот прогон не зависел от pnpm store.

Запустите блок в отдельной оболочке. Если Chromium лежит не в стандартном кеше, заранее задайте `PLAYWRIGHT_BROWSERS_PATH` абсолютным путём к существующему кешу.

```sh
set -eu
repo=$(pwd -P)
manifest="$repo/docs/defense-kit/demo-source.sha256"
node_bin=$(dirname "$(command -v node)")
pnpm_bin=$(dirname "$(command -v pnpm)")
browsers=${PLAYWRIGHT_BROWSERS_PATH:-"$HOME/Library/Caches/ms-playwright"}
test -d "$repo/node_modules"
test -d "$repo/server/api/node_modules"
test -d "$browsers"

tmp=$(mktemp -d /private/tmp/diplom-demo-source.XXXXXXXX)
work="$tmp/work"
mkdir -p "$work" "$tmp/home" "$tmp/tmp"

# Манифест — точный разрешённый список. Не копируйте checkout целиком.
node --input-type=module - "$repo" "$manifest" "$work" <<'NODE'
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [repo, manifest, work] = process.argv.slice(2);
const lines = readFileSync(manifest, 'utf8').split('\n');
if (lines.pop() !== '' || lines.length !== 844) throw new Error('Expected 844 checksums');
const seen = new Set();
const excluded = /(?:^|\/)(?:\.env[^/]*|\.local[^/]*|\.npmrc|private|credentials|archives?|node_modules|dist|test-results)(?:\/|$)|\.(?:env|zip|tgz|gz|tar|7z|sqlite[0-9]*|db|pem|key|p12)$/i;
for (const line of lines) {
  const match = /^([a-f0-9]{64})  ([^\r\n\\]+)$/.exec(line);
  if (!match) throw new Error(`Invalid manifest line: ${line}`);
  const [, checksum, relative] = match;
  if (seen.has(relative) || excluded.test(relative) || relative.split('/').some(p => !p || p === '.' || p === '..')) {
    throw new Error(`Invalid source path: ${relative}`);
  }
  seen.add(relative);
  const source = join(repo, relative);
  if (!lstatSync(source).isFile() || realpathSync(source) !== source) throw new Error(`Not a regular source: ${relative}`);
  const bytes = readFileSync(source);
  if (bytes.includes(0) || createHash('sha256').update(bytes).digest('hex') !== checksum) throw new Error(`Source differs: ${relative}`);
  const target = join(work, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes, { flag: 'wx' });
}
NODE

(cd "$work" && /usr/bin/shasum -a 256 -c --quiet "$manifest")
/bin/cp -cRP "$repo/node_modules" "$work/node_modules"
/bin/cp -cRP "$repo/server/api/node_modules" "$work/server/api/node_modules"

run() {
  /usr/bin/env -i HOME="$tmp/home" TMPDIR="$tmp/tmp" \
    PATH="$node_bin:$pnpm_bin:/usr/bin:/bin:/usr/sbin:/sbin" \
    LC_ALL=C CI=1 NO_COLOR=1 npm_config_offline=true \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 PLAYWRIGHT_BROWSERS_PATH="$browsers" \
    pnpm --dir "$work" "$@"
}
run build > "$tmp/build.log" 2>&1 || { cat "$tmp/build.log"; exit 1; }
run test:e2e:comparison > "$tmp/comparison.log" 2>&1 || { cat "$tmp/comparison.log"; exit 1; }
(cd "$work" && /usr/bin/shasum -a 256 -c --quiet "$manifest")
(cd "$repo" && /usr/bin/shasum -a 256 -c --quiet "$manifest")
printf 'Проверено 844 источника; логи: %s\n' "$tmp"
```

Playwright сам запускает Vite на свободном порту `127.0.0.1:4179` со строгой привязкой к нему. Конфигурация теста не использует `.env` или прокси; запросы API подменяются фикстурами, внешние запросы блокируются. Логи пишутся рядом с `work`, вне очищаемого Playwright `work/test-results`. После просмотра логов временный каталог со сборкой и копиями зависимостей можно удалить целиком; файлы приёмки остаются здесь.

## Результат прогона

| Проверка | Результат |
| --- | --- |
| Инвентарь и SHA-256 | 844 уникальных пути; все хеши совпали в temp и checkout до и после проверок |
| `pnpm build` | Exit 0, `dist/index.html` и `dist/admin.html` созданы в temp; 15,76 с. Vite предупредил о размере чанков, сборка не упала |
| `pnpm test:e2e:comparison` | Exit 0, **8/8**, один worker; Playwright: 26,5 с |

Проверено воспроизведение браузерного сценария на синтетических снимках, включая A/B, переоценку базы и историю пакета. Это не проверка backend, живого сканирования, работы провайдеров или выкладки.
