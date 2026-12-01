import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../');
const editablePath = path.resolve(repoRoot, 'src/shared/ui/Editable/Editable.tsx');
const storePath = path.resolve(repoRoot, 'src/shared/ui/Editable/model/store.ts');
const interactionsPath = path.resolve(repoRoot, 'src/shared/ui/Editable/model/modules/editable-interactions.ts');

describe('TASK-118 shared ui internal decomposition', () => {
  test('Editable wires shared store/module helpers instead of local inline store declarations', () => {
    const source = fs.readFileSync(editablePath, 'utf8');

    expect(source).toContain("from './model/store'");
    expect(source).toContain("from './model/modules/editable-interactions'");
    expect(source).toContain('shouldSubmitEditableOnBlur');
    expect(source).toContain('shouldRenderEditableControl');

    expect(source).not.toContain('interface StoreState {');
    expect(source).not.toContain('function createStore(');
  });

  test('store and interaction modules expose reusable helpers for Editable internals', () => {
    const storeSource = fs.readFileSync(storePath, 'utf8');
    const interactionsSource = fs.readFileSync(interactionsPath, 'utf8');

    expect(storeSource).toContain('export function createStore(');
    expect(storeSource).toContain('export function useStore<T>(');

    expect(interactionsSource).toContain('export function shouldHandleEditableTrigger(');
    expect(interactionsSource).toContain('export function shouldSubmitEditableOnBlur(');
    expect(interactionsSource).toContain('export function getEditableInputKeyAction(');
  });
});
