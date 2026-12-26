import type { OmittedFile, StageInspection, StageSkipReason } from './contract';
import { throwIfAborted } from './guards';
import {
  STAGE_LIMITS,
  comparePriority,
  stageInspector,
  stagePriority,
  type ArchiveFile,
  type RankedFile,
  type Stage,
} from './inputPolicy';
import { readTextLines } from './text';

type StageCandidate = RankedFile & { inspect: (lines: string[]) => boolean };

function relativeFileName(path: string) {
  if (path.length === 0 || path.length > 512 || /[\\\p{Cc}]/u.test(path)) {
    return undefined;
  }

  const segments = path.split('/');

  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return undefined;
  }

  return segments.at(-1);
}

function skip(stage: StageInspection, path: string, reason: StageSkipReason) {
  stage.coverage[reason] += 1;
  stage.skipped.push({ path, reason });
}

function stageCandidates(files: ArchiveFile[], check: Stage, stage: StageInspection, signal?: AbortSignal) {
  const policy = STAGE_LIMITS[check];
  const candidates: StageCandidate[] = [];
  let candidateBytes = 0;
  for (const [index, file] of files.entries()) {
    if (index % 128 === 0) {
      throwIfAborted(signal);
    }

    const name = relativeFileName(file.path);

    if (name === undefined) {
      skip(stage, file.path, 'invalidName');
      continue;
    }

    const inspect = stageInspector(check, name);

    if (inspect === undefined) {
      stage.coverage.outOfScope += 1;
      stage.outOfScopePaths.push(file.path);
      continue;
    }

    stage.coverage.inScope += 1;

    if (file.bytes.length > policy.fileBytes) {
      skip(stage, file.path, 'tooLarge');
      continue;
    }

    const priority = stagePriority(check, name, file.bytes.length);
    candidates.push({ path: file.path, bytes: file.bytes, inspect, priority });
    candidateBytes += file.bytes.length;
  }

  if (candidates.length > policy.files || candidateBytes > policy.totalBytes) {
    candidates.sort(comparePriority);
  }

  return candidates;
}

export function inspectStage(files: ArchiveFile[], check: Stage, signal?: AbortSignal): StageInspection {
  const policy = STAGE_LIMITS[check];
  const stage: StageInspection = {
    coverage: {
      inScope: 0,
      outOfScope: 0,
      invalidName: 0,
      tooLarge: 0,
      fileLimit: 0,
      totalBytesLimit: 0,
      unsupportedFormat: 0,
    },
    inspectedFiles: 0,
    inspected: [],
    skipped: [],
    outOfScopePaths: [],
    archiveOmitted: [],
  };
  const candidates = stageCandidates(files, check, stage, signal);
  let attempts = 0;
  let bytesRemaining = policy.totalBytes;
  for (const [index, { path, bytes, inspect }] of candidates.entries()) {
    if (index % 64 === 0) {
      throwIfAborted(signal);
    }

    if (attempts === policy.files) {
      for (let rest = index; rest < candidates.length; rest++) {
        skip(stage, candidates[rest].path, 'fileLimit');
      }
      break;
    }

    if (bytes.length > bytesRemaining) {
      skip(stage, path, 'totalBytesLimit');
      continue;
    }

    // An unsupported format still costs one attempt and its bytes.
    attempts += 1;
    bytesRemaining -= bytes.length;
    const lines = readTextLines(bytes);

    if (lines === null || !inspect(lines)) {
      skip(stage, path, 'unsupportedFormat');
      continue;
    }

    stage.inspectedFiles += 1;
    stage.inspected.push(path);
  }

  return stage;
}

export function stageOmissions(omitted: OmittedFile[], check: Stage) {
  return omitted.filter(({ path, reason }) => {
    const name = path.split('/').at(-1)!;

    return (
      reason !== 'nonRegular' && reason !== 'excludedDirectory' && stageInspector(check, name) !== undefined
    );
  });
}
