#!/bin/bash
set -euo pipefail

REPO='git@github.com:vsevolod22/diplom.git'
BRANCH='feat/dip-task-30-21st-components'
PROJECT='dip-public-images'
ORIGIN='http://127.0.0.1:8081'
PNPM_VERSION='10.10.0'
NPM_REGISTRY='https://registry.npmjs.org/'

usage() {
  cat <<'HELP'
Usage: bash setup-diplom-mac.sh [--check | --apply [--prepare-only]] [--dest PATH]
       bash setup-diplom-mac.sh --help

Run on the NEW Mac from a native Apple Silicon terminal (Intel not qualified).
Install Homebrew first from https://brew.sh/; this script does not install it or
run a piped installer. Copy only this reviewed script to the SSD, not your old
checkout, volumes, .env, private state, credentials, or SSH keys.

Default / --check: read-only local preflight; no installs, GitHub or Docker calls.
Both apply modes require an interactive terminal and install missing Homebrew gh,
node@24 and, if absent, the official docker-desktop cask. Complete any Desktop first-run prompts.
Neither mode installs a global pnpm or generates contracts.

GitHub: approve the gh browser/device login and setup of a NEW SSH key yourself
if not logged in. An existing gh login is not switched. Git clone uses SSH only.
At a first-use SSH host prompt compare the displayed fingerprint with the official
GitHub list below; answer yes only on a match. If it differs, stop.
https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints
Clone uses standard OpenSSH identity files or the local agent, not custom SSH config.

Default target: ~/Developer/diplom. For --dest, use a new path in an existing
parent directory on APFS. The SSD can carry the script even if it is not APFS.
An existing path is never reused, reset or
removed; there is no automatic resume or cleanup after a partial setup.

--apply: clones and builds in Docker; no host dependency install. Starts the
clean dip-public-images baseline image scanner at http://127.0.0.1:8081 with AI
and CVE off. Register new accounts at /register. No restore or migration.

--apply --prepare-only: checks Docker, clones and runs pnpm install --frozen-lockfile
on the host, using pnpm 10.10.0 from bundled Corepack or exact npm exec from the
official npm registry. Does not call the launcher or create .local-public-images.
For CVE, prepare and verify a new qualified activation (.local-stand/cve.json)
in the checkout BEFORE the first 8081 up. A profile initialized with cve:null
will not pick up a release on a later up. Do not edit the profile or delete state.
See docs/public-image-isolated-stand-20261018.md for the activation contract.
After qualification, follow the controlled first-start steps in
  docs/deployment/move-to-another-computer.md (B0, CVE)
in the cloned checkout. Do not start before the CVE activation is verified.
HELP
}

log() { printf '%s\n' "$*"; }
die() {
  printf 'Setup refused: %s\n' "$*" >&2
  exit 1
}
exists() { [[ -e $1 || -L $1 ]]; }

mode=check
mode_given=0
prepare_only=0
custom_dest=0
dest=''
while (($#)); do
  case $1 in
    --help | -h)
      (($# == 1 && !mode_given && !prepare_only && !custom_dest)) || die 'Use --help by itself.'
      usage
      exit 0
      ;;
    check | --check | --apply)
      ((!mode_given)) || die 'Choose exactly one mode: --check or --apply.'
      mode=${1#--}
      mode_given=1
      shift
      ;;
    --prepare-only)
      ((!prepare_only)) || die 'Pass --prepare-only only once.'
      prepare_only=1
      shift
      ;;
    --dest)
      ((!custom_dest && $# >= 2)) && [[ -n $2 && $2 != -* ]] || die '--dest requires one non-empty path.'
      dest=$2
      custom_dest=1
      shift 2
      ;;
    *) die 'Unknown argument. See --help.' ;;
  esac
done
((!prepare_only)) || [[ $mode == apply ]] || die '--prepare-only requires --apply.'

[[ ${HOME:-} == /* && $HOME != / && -d $HOME ]] || die 'A valid local HOME is required.'
[[ $(uname -s) == Darwin && $(uname -m) == arm64 ]] || die 'Use native macOS on Apple Silicon; Intel/Rosetta are not qualified.'
if ((!custom_dest)); then dest=$HOME/Developer/diplom; fi
[[ $dest == /* ]] || dest=$(pwd -P)/$dest
while [[ $dest != / && $dest == */ ]]; do dest=${dest%/}; done
case "$dest/" in
  // | */./* | */../*) die 'Use a new destination path without . or .. components.' ;;
esac
[[ $dest != *[[:cntrl:]]* ]] || die 'Destination path contains control characters.'
parent=${dest%/*}
parent=${parent:-/}
require_new_dest() {
  if exists "$dest"; then
    die "Destination already exists: $dest. Not modified; no resume. Review a partial setup before doing anything else."
  fi
  if ((custom_dest)) && [[ ! -d $parent ]]; then
    die 'The --dest parent must already exist on APFS.'
  fi
}

require_apfs() {
  local ancestor=$parent device fs_type
  while [[ ! -d $ancestor && $ancestor != / ]]; do
    ancestor=${ancestor%/*}
    ancestor=${ancestor:-/}
  done
  device=$(LC_ALL=C df -P "$ancestor" | awk 'NR == 2 { print $1 }') && [[ $device == /dev/disk* ]] &&
    fs_type=$(LC_ALL=C diskutil info "$device" | awk -F ': *' '/^[[:space:]]*Type \(Bundle\):/ { print $2 }') &&
    [[ $fs_type == apfs ]] || die 'Checkout destination must be on a verifiable APFS volume. Use your internal disk; the SSD can carry only the script.'
}

reject_overrides() {
  local name
  for name in DOCKER_HOST DOCKER_CONTEXT DOCKER_CONFIG DOCKER_TLS DOCKER_TLS_VERIFY DOCKER_CERT_PATH \
    BUILDKIT_HOST BUILDX_BUILDER BUILDX_CONFIG GH_TOKEN GITHUB_TOKEN GH_CONFIG_DIR; do
    [[ -z ${!name-} ]] || die "Unset $name and rerun from a local terminal; overrides are not accepted."
  done
}

require_free_port() {
  local output rc=0
  output=$(LC_ALL=C lsof -nP -iTCP:8081 -sTCP:LISTEN 2>&1) || rc=$?
  if ((rc == 0)); then die 'TCP port 8081 is already in use. No listener will be stopped.'; fi
  [[ $rc == 1 && -z $output ]] || die 'Could not verify that TCP port 8081 is free (lsof failed).'
}

require_new_dest
reject_overrides
require_apfs
brew=$(command -v brew || true)
if [[ -z $brew && -x /opt/homebrew/bin/brew ]]; then brew=/opt/homebrew/bin/brew; fi
[[ -n $brew ]] || die 'Install Homebrew from https://brew.sh/ first and follow its shellenv instructions.'
command -v git >/dev/null || die 'Git is required (install the macOS Command Line Tools).'
require_free_port
log "Target: $dest"
log "Source: $REPO ($BRANCH)"
if ((prepare_only)); then
  log "Preparing checkout for $PROJECT at $ORIGIN; no stand will be started."
else
  log "Profile: $PROJECT at $ORIGIN; fresh accounts, baseline image scanner; AI and CVE off."
fi
if [[ $mode == check ]]; then
  log 'Read-only preflight passed. Docker namespace and health are checked in --apply, on the new Mac only.'
  exit 0
fi
[[ -t 0 && -t 1 ]] || die '--apply requires an interactive terminal for GitHub and SSH confirmations.'
if ((!prepare_only)); then
  log 'Baseline startup pins cve:null. If you need CVE on first launch, use --apply --prepare-only instead.'
fi

brew_run() { HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 "$brew" "$@"; }
for formula in gh node@24; do
  if ! installed=$(brew_run list --formula --versions "$formula") || [[ -z $installed ]]; then
    brew_run install "$formula" || die "Homebrew could not install $formula."
  fi
done
brew_prefix=$(brew_run --prefix) || die 'Could not determine Homebrew prefix.'
node_prefix=$(brew_run --prefix node@24) || die 'Could not determine node@24 prefix.'
desktop_app=/Applications/Docker.app
if ! exists "$desktop_app" && exists "$HOME/Applications/Docker.app"; then
  desktop_app=$HOME/Applications/Docker.app
fi
export PATH="$node_prefix/bin:$brew_prefix/bin:$desktop_app/Contents/Resources/bin:$PATH"
node=$node_prefix/bin/node
gh=$brew_prefix/bin/gh

# Use the new Mac's normal HOME but do not pass project, provider, proxy,
# Git, Node or Docker environment overrides to the configured tools.
clean_env() {
  env -i "HOME=$HOME" "PATH=$PATH" "TMPDIR=${TMPDIR:-/tmp}" "TERM=${TERM:-dumb}" LC_ALL=C "$@"
}
version=$(clean_env "$node" -p 'process.versions.node.split(".")[0] + "/" + process.arch') && [[ $version == 24/arm64 ]] ||
  die 'Homebrew node@24 must resolve to native Node.js 24/arm64.'
pinned_pnpm() {
  local -a runner
  if [[ -x $node_prefix/bin/corepack ]]; then
    runner=(COREPACK_DEFAULT_TO_LATEST=0 COREPACK_ENV_FILE=0 "COREPACK_NPM_REGISTRY=$NPM_REGISTRY"
      "$node_prefix/bin/corepack" "pnpm@$PNPM_VERSION")
  else
    runner=("$node_prefix/bin/npm" exec --yes "--registry=$NPM_REGISTRY" "--package=pnpm@$PNPM_VERSION" -- pnpm)
  fi
  clean_env "npm_config_registry=$NPM_REGISTRY" npm_config_userconfig=/dev/null npm_config_globalconfig=/dev/null \
    "${runner[@]}" "$@"
}

if exists "$desktop_app"; then
  log "Using existing Docker Desktop: $desktop_app"
elif ! brew_run list --cask docker-desktop >/dev/null; then
  brew_run install --cask docker-desktop || die 'Homebrew could not install the official docker-desktop cask.'
fi
log 'Starting Docker Desktop; complete its first-run prompts if shown.'
clean_env open -a "$desktop_app" || die 'Could not open Docker Desktop. If previously installed elsewhere, put the official app in /Applications or ~/Applications.'

socket=$HOME/.docker/run/docker.sock
endpoint=unix://$socket
builder=desktop-linux
# Bound each probe as well as the retry loop: a stale local socket need not reply.
docker_probe='try {
  require("node:child_process").execFileSync("docker", process.argv.slice(1), {
    stdio: "inherit", timeout: 3000, killSignal: "SIGKILL",
  });
} catch { process.exitCode = 1; }'
docker_cli() { clean_env "$node" -e "$docker_probe" -- "$@"; }
docker_local() { clean_env "DOCKER_HOST=$endpoint" "$node" -e "$docker_probe" -- "$@"; }
selected_desktop() {
  local selected host
  selected=$(docker_cli context show) && [[ $selected == desktop-linux ]] &&
    host=$(docker_cli context inspect desktop-linux --format '{{.Endpoints.docker.Host}}') && [[ $host == "$endpoint" ]] &&
    [[ ! -L $HOME/.docker && ! -L $HOME/.docker/run && ! -L $socket && -S $socket ]]
}
desktop_healthy() {
  local platform
  platform=$(docker_local version --format '{{.Server.Os}}/{{.Server.Arch}}') && [[ $platform == linux/arm64 ]]
}
wait_for_desktop() {
  local attempt deadline=$((SECONDS + 120))
  for ((attempt = 0; attempt < 40 && SECONDS < deadline; attempt++)); do
    if selected_desktop 2>/dev/null && desktop_healthy 2>/dev/null; then return; fi
    sleep 2
  done
  selected_desktop 2>/dev/null || die 'Docker Desktop not ready: select context desktop-linux with its standard local ~/.docker/run/docker.sock. No context was switched.'
  die 'Docker Desktop did not report a ready Linux/arm64 engine in time. Finish its prompts and check its status.'
}

require_local_build_tools() {
  local description compose_version
  compose_version=$(docker_local compose version --short) && [[ -n $compose_version ]] ||
    die 'Docker Compose plugin is unavailable on the verified local Docker client.'
  # Buildx 0.20 on Docker Desktop does not support inspect --format. Match the
  # header and the single context-backed node, ignoring version/platform details.
  description=$(docker_local buildx inspect "$builder") && awk -v expected="$builder" '
    /^Nodes:/ { nodes++; next }
    /^[[:space:]]*Name:/ && !nodes { headers++; if ($2 != expected || NF != 2) bad=1 }
    /^[[:space:]]*Driver:/ { drivers++; if (nodes || $2 != "docker" || NF != 2) bad=1 }
    /^Name:/ && nodes { names++; if ($2 != expected || NF != 2) bad=1 }
    /^[[:space:]]*Endpoint:/ { endpoints++; if (!nodes || $2 != expected || NF != 2) bad=1 }
    END { exit !(headers == 1 && drivers == 1 && nodes == 1 && names == 1 && endpoints == 1 && !bad) }
  ' <<<"$description" || die 'Buildx must report the local desktop-linux builder (docker driver, one desktop-linux node and endpoint). No builder was switched or bootstrapped.'
}

require_clean_namespace() {
  local kind names collision format
  for kind in container volume network image; do
    format=$'{{.Name}}\t{{.Label "com.docker.compose.project"}}'
    if [[ $kind == container ]]; then
      names=$(docker_local container ls --all --format "${format/.Name/.Names}") || die 'Could not list Docker containers.'
    elif [[ $kind == image ]]; then
      names=$(docker_local image ls --all --filter "label=org.diplom.public-image-project=$PROJECT" --format '{{.ID}}') ||
        die 'Could not verify Docker image ownership labels.'
      [[ -z $names ]] || die "Docker image namespace $PROJECT is not empty. No resources will be removed."
      names=$(docker_local image ls --all --format '{{.Repository}}') || die 'Could not list Docker images.'
    else
      names=$(docker_local "$kind" ls --format "$format") ||
        die "Could not list Docker resources ($kind)."
    fi
    collision=$(awk -v project="$PROJECT" '$1 == project || index($1, project "-") == 1 ||
      index($1, project "_") == 1 || $2 == project { print "yes"; exit }' <<<"$names")
    [[ -z $collision ]] || die "Docker $kind namespace $PROJECT is not empty. No resources will be removed."
  done
}

wait_for_desktop
require_local_build_tools
require_clean_namespace
require_free_port

# Run gh's own interactive flow only if gh explicitly reports no login. Neither
# a bad/expired credential nor an ambiguous status is permission to switch accounts.
if auth_status=$(cd / && clean_env "$gh" auth status --hostname github.com --active 2>&1); then
  log 'Keeping the active GitHub CLI login unchanged.'
else
  case $auth_status in
    'You are not logged into any GitHub hosts.'* | 'You are not logged into github.com.'*)
      log 'Approve GitHub login in your browser and choose a new SSH key on this Mac; do not import an old key.'
      (cd / && clean_env "$gh" auth login --hostname github.com --web --git-protocol ssh) ||
        die 'GitHub SSH login was not completed.'
      ;;
    *) die 'Could not verify the active GitHub login. Inspect gh auth status --hostname github.com and fix it yourself; no login was changed.' ;;
  esac
fi

require_new_dest
require_apfs
if ((!custom_dest)); then mkdir -p "$parent" || die 'Could not create ~/Developer.'; fi
# Reserve the new leaf atomically; git can clone into this empty directory.
mkdir "$dest" || die 'Could not reserve a new destination directory. Nothing will be overwritten.'
ssh_command='/usr/bin/ssh -F /dev/null -o StrictHostKeyChecking=ask -o UpdateHostKeys=no -o VerifyHostKeyDNS=no'
git_ssh_only() {
  clean_env GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_ALLOW_PROTOCOL=ssh \
    "GIT_SSH_COMMAND=$ssh_command" SSH_ASKPASS_REQUIRE=never "SSH_AUTH_SOCK=${SSH_AUTH_SOCK:-}" git "$@"
}
log 'If SSH asks about a new GitHub host key, compare with the official fingerprints before confirming:'
log 'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints'
git_ssh_only -C / clone --template= --depth 1 --single-branch --branch "$BRANCH" -- "$REPO" "$dest" ||
  die 'SSH clone failed. Verify the GitHub host fingerprint, gh auth status --hostname github.com and the SSH key/account access. Run gh auth login --hostname github.com --web --git-protocol ssh yourself if needed. No HTTPS fallback; destination left for inspection.'
branch=$(git_ssh_only -C "$dest" symbolic-ref --quiet --short HEAD) && [[ $branch == "$BRANCH" ]] &&
  origin=$(git_ssh_only -C "$dest" config --local --get remote.origin.url) && [[ $origin == "$REPO" ]] ||
  die 'Cloned checkout does not match the fixed branch and SSH origin.'
cd "$dest"
[[ -f scripts/public-image-stand.mjs && ! -L scripts/public-image-stand.mjs ]] || die 'The cloned branch is missing the standard launcher.'
require_no_profile_state() {
  local state
  for state in .local-public-images .local-stand; do
    if exists "$state"; then die "Unexpected $state in the checkout; refusing to adopt existing state."; fi
  done
}
require_no_profile_state
if ((prepare_only)); then
  version=$(pinned_pnpm --version) && [[ $version == "$PNPM_VERSION" ]] ||
    die "Could not run exact pnpm $PNPM_VERSION; checkout left for inspection."
  log "Installing host dependencies with pnpm $PNPM_VERSION and the frozen lockfile."
  pinned_pnpm install --frozen-lockfile || die 'Host dependency install failed; checkout left for inspection. The stand was not started.'
  require_no_profile_state
  log 'Checkout and host dependencies ready. Launcher not invoked; .local-public-images was not created.'
  log 'For CVE, prepare and verify the qualified .local-stand/cve.json activation BEFORE the first 8081 up.'
  log 'A profile initialized with cve:null will not adopt a release on a later up.'
  log 'Follow docs/deployment/move-to-another-computer.md (B0, CVE) for the controlled first start.'
  exit 0
fi

# Recheck after the interactive steps; bind every engine operation including the
# launcher itself to the verified endpoint, not to mutable context selection.
selected_desktop && desktop_healthy || die 'Docker Desktop context, socket or engine changed; not starting the stand.'
require_local_build_tools
require_clean_namespace
require_free_port
log 'Starting clean baseline: node scripts/public-image-stand.mjs up --build --isolated --desktop-builder'
clean_env "DOCKER_HOST=$endpoint" "$node" scripts/public-image-stand.mjs up --build --isolated --desktop-builder ||
  die 'Stand launch failed. Preserve the checkout, Docker resources and any HOLD evidence; do not retry setup blindly.'
status=$(clean_env "DOCKER_HOST=$endpoint" "$node" scripts/public-image-stand.mjs status) ||
  die 'Stand Docker status failed. No cleanup or restart was attempted.'
log "$status"
case $status in
  *HOLD:*) die 'The stand reported HOLD. No cleanup or restart was attempted.' ;;
  *'dip-public-images isolated qualification only; CVE disabled;'*) ;;
  *) die 'Docker status did not confirm the baseline profile.' ;;
esac

http_status() {
  clean_env curl -q --noproxy '*' --proxy '' --no-location --proto '=http' \
    --connect-timeout 2 --max-time 5 --silent --show-error --output /dev/null --write-out '%{http_code}' "$ORIGIN$1"
}
code=$(http_status /) && [[ $code == 200 ]] || die 'HTTP smoke expected 200 for /; no cleanup or restart was attempted.'
code=$(http_status /api/v1/auth/me) && [[ $code == 401 ]] ||
  die 'HTTP smoke expected 401 for anonymous /api/v1/auth/me; no cleanup or restart was attempted.'
log "Docker status and HTTP smoke passed (200 /, 401 /api/v1/auth/me). Register NEW accounts: $ORIGIN/register"
log 'Baseline image scanner only: AI and CVE off. A later up does not enable CVE on this cve:null profile. No data was restored.'
