import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');

const fileUploadPath = path.resolve(repoRoot, 'src/shared/ui/FileUpload/FileUpload.tsx');
const fileUploadStorePath = path.resolve(repoRoot, 'src/shared/ui/FileUpload/model/store.ts');
const fileUploadFileModulePath = path.resolve(
  repoRoot,
  'src/shared/ui/FileUpload/model/modules/file-upload-file.ts',
);
const fileUploadTransferModulePath = path.resolve(
  repoRoot,
  'src/shared/ui/FileUpload/model/modules/file-upload-transfer.ts',
);

const editablePath = path.resolve(repoRoot, 'src/shared/ui/Editable/Editable.tsx');
const editableLifecyclePath = path.resolve(
  repoRoot,
  'src/shared/ui/Editable/model/modules/editable-lifecycle.ts',
);

describe('TASK-169 file-upload + editable stack internal decomposition', () => {
  test('FileUpload uses reusable model store/modules instead of inline god-blocks', () => {
    const source = fs.readFileSync(fileUploadPath, 'utf8');

    expect(source).toContain("from './model/store'");
    expect(source).toContain("from './model/modules/file-upload-file'");
    expect(source).toContain("from './model/modules/file-upload-transfer'");

    expect(source).not.toContain('interface StoreState {');
    expect(source).not.toContain('function createStore(');
    expect(source).not.toContain('function formatBytes(');
    expect(source).not.toContain('function getFileIcon(');
  });

  test('FileUpload model modules expose central reusable helpers', () => {
    const storeSource = fs.readFileSync(fileUploadStorePath, 'utf8');
    const fileModuleSource = fs.readFileSync(fileUploadFileModulePath, 'utf8');
    const transferModuleSource = fs.readFileSync(fileUploadTransferModulePath, 'utf8');

    expect(storeSource).toContain('export function createStore(');
    expect(storeSource).toContain('export function useStore<T>(');
    expect(fileModuleSource).toContain('export function parseAcceptedFileTypes(');
    expect(fileModuleSource).toContain('export function isFileTypeAccepted(');
    expect(fileModuleSource).toContain('export function getFileUploadIcon(');
    expect(transferModuleSource).toContain('export function assignFilesToInput(');
    expect(transferModuleSource).toContain('export function extractClipboardFiles(');
  });

  test('Editable delegates session lifecycle callbacks into dedicated module', () => {
    const editableSource = fs.readFileSync(editablePath, 'utf8');
    const lifecycleSource = fs.readFileSync(editableLifecyclePath, 'utf8');

    expect(editableSource).toContain("from './model/modules/editable-lifecycle'");
    expect(editableSource).toContain('beginEditableSession');
    expect(editableSource).toContain('cancelEditableSession');
    expect(editableSource).toContain('submitEditableSession');
    expect(lifecycleSource).toContain('export function beginEditableSession(');
    expect(lifecycleSource).toContain('export function cancelEditableSession(');
    expect(lifecycleSource).toContain('export function submitEditableSession(');
  });
});
